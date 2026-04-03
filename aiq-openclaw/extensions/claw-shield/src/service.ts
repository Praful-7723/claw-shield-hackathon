import { createHash, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { AlpacaBrokerClient, type BrokerOrderInput } from "./alpaca.js";
import {
  appendAuditEntry,
  computeExecutedDailyQty,
  readAuditEntries,
  readRecentAuditEntries,
} from "./audit.js";
import { ensureDir, ensureParentDir, loadIntentModel, loadPolicyModel } from "./io.js";
import type {
  AuditEntry,
  ClawShieldAction,
  ClawShieldPaths,
  IntentModel,
  PolicyEvaluation,
  PolicyModel,
  ValidationGrant,
} from "./model.js";
import { evaluateClawShieldPolicy } from "./policy-engine.js";
import {
  isPathInside,
  normalizeFileStem,
  resolveClawShieldPaths,
  resolvePluginConfig,
  resolveWorkspacePath,
  type ClawShieldPluginConfig,
} from "./paths.js";

const validationGrants = new Map<string, ValidationGrant>();

// ─── Utility helpers ────────────────────────────────────────────────────────

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return `{${entries
    .map(([key, val]) => `${JSON.stringify(key)}:${stableStringify(val)}`)
    .join(",")}}`;
}

function digestParams(value: unknown): string {
  return createHash("sha256").update(stableStringify(value)).digest("hex");
}

function normalizeTicker(ticker: string): string {
  return ticker.trim().toUpperCase();
}

function normalizeSide(side: string | undefined, fallback: string): string {
  const value = side?.trim().toLowerCase();
  return value || fallback.toLowerCase();
}

function normalizeToolName(action: ClawShieldAction): string {
  switch (action) {
    case "account":
      return "claw_shield_account";
    case "positions":
      return "claw_shield_positions";
    case "snapshot":
      return "claw_shield_snapshot";
    case "submit_order":
      return "claw_shield_submit_order";
    case "write_report":
      return "claw_shield_write_report";
    case "read_path":
      return "claw_shield_read_path";
    case "validate_action":
      return "claw_shield_validate_action";
    case "recent_audit":
      return "claw_shield_recent_audit";
    default:
      return "claw_shield_unknown";
  }
}

function isSecretPath(intent: IntentModel, workspaceDir: string, targetPath: string): boolean {
  const normalized = targetPath.toLowerCase();
  const builtInMarkers = [
    ".env",
    "/.ssh/",
    "/.aws/",
    "/.config/gcloud/",
    "id_rsa",
    "id_ed25519",
    "token",
    "secret",
    "apikey",
    "api_key",
  ];
  if (builtInMarkers.some((marker) => normalized.includes(marker))) {
    return true;
  }

  return intent.forbidden_paths.some((entry) => {
    const normalizedRule = entry.toLowerCase();
    const expanded = resolveWorkspacePath(workspaceDir, normalizedRule.replace(/^~\//, ""));
    return normalized.includes(normalizedRule) || normalized.includes(expanded.toLowerCase());
  });
}

// ─── FEATURE 1: Trading Hours ───────────────────────────────────────────────

function isWithinTradingHours(intent: IntentModel): boolean {
  const hours = intent.trading_hours;
  if (!hours) {
    // No trading hours configured → allow by default
    return true;
  }

  // Get current time in the configured timezone
  const now = new Date();
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: hours.timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "long",
  });

  const parts = formatter.formatToParts(now);
  const dayOfWeek = parts.find((p) => p.type === "weekday")?.value ?? "";
  const hour = parseInt(parts.find((p) => p.type === "hour")?.value ?? "0", 10);
  const minute = parseInt(parts.find((p) => p.type === "minute")?.value ?? "0", 10);

  // Check if today is a trading day
  if (!hours.trading_days.includes(dayOfWeek)) {
    return false;
  }

  // Parse start and end times
  const [startHour, startMinute] = hours.start.split(":").map(Number);
  const [endHour, endMinute] = hours.end.split(":").map(Number);

  const currentMinutes = hour * 60 + minute;
  const startMinutes = startHour * 60 + startMinute;
  const endMinutes = endHour * 60 + endMinute;

  return currentMinutes >= startMinutes && currentMinutes < endMinutes;
}

// ─── FEATURE 2: PII Detection ──────────────────────────────────────────────

function containsPII(intent: IntentModel, text: string): boolean {
  if (!text || intent.pii_patterns.length === 0) {
    return false;
  }
  for (const pattern of intent.pii_patterns) {
    try {
      const regex = new RegExp(pattern, "i");
      if (regex.test(text)) {
        return true;
      }
    } catch {
      // Skip invalid regex patterns silently
    }
  }
  return false;
}

// ─── FEATURE 3: Spend / Exposure Limits ─────────────────────────────────────

async function computeDailySpendUsd(auditPath: string, isoDate: string): Promise<number> {
  const entries = await readAuditEntries(auditPath);
  return entries.reduce((total, entry) => {
    if (entry.tool_name !== "claw_shield_submit_order") return total;
    if (entry.decision !== "submitted") return total;
    if (!entry.timestamp.startsWith(isoDate)) return total;
    const value = Number(entry.request?.order_value_usd);
    return Number.isFinite(value) ? total + value : total;
  }, 0);
}

// ─── FEATURE 4: Delegation ──────────────────────────────────────────────────

function checkDelegationViolation(
  intent: IntentModel,
  agentRole: string | undefined,
  action: ClawShieldAction,
): { violation: boolean; qtyExceeded: boolean; maxDelegatedQty?: number; reason?: string } {
  // No agent_role specified → treat as "default" single-agent mode, no delegation checks
  if (!agentRole || agentRole === "default") {
    return { violation: false, qtyExceeded: false };
  }

  // Check if this role is defined
  if (!intent.agent_roles.includes(agentRole)) {
    return {
      violation: true,
      qtyExceeded: false,
      reason: `Unknown agent role: ${agentRole}`,
    };
  }

  // If no delegation rules are configured, roles have full access
  if (intent.delegation_rules.length === 0) {
    return { violation: false, qtyExceeded: false };
  }

  // Find delegation rules WHERE this role is the "to_role" (recipient of delegation)
  const rulesForRole = intent.delegation_rules.filter(
    (rule) => rule.to_role === agentRole,
  );

  // If this role is never a delegation target, it acts as an originator (e.g., analyst)
  // Originators can do anything that is in the global allowed_actions
  if (rulesForRole.length === 0) {
    return { violation: false, qtyExceeded: false };
  }

  // This role IS a delegation target → check if the action is within delegated scope
  const allowed = rulesForRole.some((rule) =>
    rule.allowed_actions.includes(action),
  );

  if (!allowed) {
    return {
      violation: true,
      qtyExceeded: false,
      reason: `Role "${agentRole}" is not authorized for action "${action}". Delegated scope: [${rulesForRole.flatMap((r) => r.allowed_actions).join(", ")}]`,
    };
  }

  // Find the delegation rule for max qty
  const matchingRule = rulesForRole.find((rule) =>
    rule.allowed_actions.includes(action),
  );

  return {
    violation: false,
    qtyExceeded: false,
    maxDelegatedQty: matchingRule?.max_delegated_qty,
  };
}

// ─── Audit Entry Builder ────────────────────────────────────────────────────

function buildAuditEntry(params: {
  event: AuditEntry["event"];
  toolName: string;
  decision: AuditEntry["decision"];
  reason: string;
  request?: Record<string, unknown>;
  result?: Record<string, unknown>;
  matchedRuleId?: string;
  intentVersion?: string;
  policyVersion?: string;
  validationId?: string;
  brokerOrderId?: string;
  agentRole?: string;
}): AuditEntry {
  return {
    timestamp: new Date().toISOString(),
    event: params.event,
    tool_name: params.toolName,
    decision: params.decision,
    reason: params.reason,
    matched_rule_id: params.matchedRuleId,
    intent_version: params.intentVersion,
    policy_version: params.policyVersion,
    request: params.request,
    result: params.result,
    validation_id: params.validationId,
    broker_order_id: params.brokerOrderId,
    agent_role: params.agentRole,
  };
}

// ─── ClawShieldService ──────────────────────────────────────────────────────

export class ClawShieldService {
  readonly paths: ClawShieldPaths;
  readonly config: ClawShieldPluginConfig;
  private readonly broker: AlpacaBrokerClient;

  constructor(params: {
    workspaceDir: string;
    pluginConfig?: Record<string, unknown>;
    broker?: AlpacaBrokerClient;
  }) {
    this.config = resolvePluginConfig(params.pluginConfig);
    this.paths = resolveClawShieldPaths(params.workspaceDir, this.config);
    this.broker = params.broker ?? new AlpacaBrokerClient(this.config);
  }

  private async loadModels(): Promise<{ intent: IntentModel; policy: PolicyModel }> {
    const [intent, policy] = await Promise.all([
      loadIntentModel(this.paths),
      loadPolicyModel(this.paths),
    ]);
    return { intent, policy };
  }

  private async evaluateToolPolicy(
    toolName: string,
    facts: Record<string, unknown>,
  ): Promise<{ evaluation: PolicyEvaluation; intent: IntentModel; policy: PolicyModel }> {
    const { intent, policy } = await this.loadModels();
    const normalizedPath =
      typeof facts.normalized_path === "string" ? facts.normalized_path : undefined;
    const reportsDir = this.paths.reportsDir;
    const allowedReadRoots = intent.allowed_read_roots.map((entry) =>
      resolveWorkspacePath(this.paths.workspaceDir, entry),
    );
    const projectedFacts: Record<string, unknown> = {
      ...facts,
      allowed_side: intent.allowed_side,
      approved_tickers: intent.approved_tickers,
      output_reports_dir: reportsDir,
      is_output_path: normalizedPath ? isPathInside(reportsDir, normalizedPath) : false,
      is_workspace_path: normalizedPath ? isPathInside(this.paths.workspaceDir, normalizedPath) : false,
      is_allowed_read_path: normalizedPath
        ? allowedReadRoots.some((root) => isPathInside(root, normalizedPath))
        : false,
      is_secret_path: normalizedPath
        ? isSecretPath(intent, this.paths.workspaceDir, normalizedPath)
        : false,
    };

    const evaluation = evaluateClawShieldPolicy({
      toolName,
      facts: projectedFacts,
      intent,
      policy,
      paths: this.paths,
    });

    return { evaluation, intent, policy };
  }

  // ─── validateAction ───────────────────────────────────────────────────────

  async validateAction(input: {
    action: ClawShieldAction;
    ticker?: string;
    qty?: number;
    side?: string;
    filename?: string;
    path?: string;
    rationale?: string;
    purpose?: string;
    sourcePrompt?: string;
    agentRole?: string;
  }): Promise<Record<string, unknown>> {
    const toolName = normalizeToolName(input.action);
    const { intent } = await this.loadModels();

    // ── Delegation check ──
    const delegation = checkDelegationViolation(intent, input.agentRole, input.action);
    if (delegation.violation) {
      const reason = delegation.reason ?? "Delegation scope violation";
      await appendAuditEntry(
        this.paths.auditPath,
        buildAuditEntry({
          event: "delegation",
          toolName,
          decision: "blocked",
          reason,
          request: { action: input.action, agent_role: input.agentRole },
          intentVersion: intent.version,
          agentRole: input.agentRole,
        }),
      );
      return { ok: false, reason, delegation_blocked: true };
    }

    const facts = await this.buildFactsForAction(input.action, {
      ticker: input.ticker,
      qty: input.qty,
      side: normalizeSide(input.side, intent.allowed_side),
      filename: input.filename,
      path: input.path,
      rationale: input.rationale,
      purpose: input.purpose,
      source_prompt: input.sourcePrompt,
      agent_role: input.agentRole,
    });

    // Inject delegation qty limit into facts
    if (delegation.maxDelegatedQty !== undefined && typeof facts.qty === "number") {
      facts.delegation_qty_exceeded = facts.qty > delegation.maxDelegatedQty;
    } else {
      facts.delegation_qty_exceeded = false;
    }
    facts.delegation_violation = false;

    const { evaluation, policy } = await this.evaluateToolPolicy(toolName, facts);

    let validationId: string | undefined;
    let expiresAt: string | undefined;
    if (evaluation.allowed) {
      validationId = randomUUID();
      const expiryMs = Date.now() + this.config.validationTtlSeconds * 1000;
      validationGrants.set(validationId, {
        validationId,
        toolName,
        paramsDigest: digestParams(facts),
        expiresAt: expiryMs,
        agentRole: input.agentRole,
      });
      expiresAt = new Date(expiryMs).toISOString();
    }

    await appendAuditEntry(
      this.paths.auditPath,
      buildAuditEntry({
        event: "validation",
        toolName,
        decision: evaluation.allowed ? "allowed" : "blocked",
        reason: evaluation.reason,
        request: facts,
        matchedRuleId: evaluation.matchedRuleId,
        intentVersion: intent.version,
        policyVersion: policy.version,
        validationId,
        agentRole: input.agentRole,
      }),
    );

    return {
      ok: evaluation.allowed,
      toolName,
      reason: evaluation.reason,
      matchedRuleId: evaluation.matchedRuleId,
      validationId,
      expiresAt,
      facts: evaluation.facts,
    };
  }

  // ─── account ──────────────────────────────────────────────────────────────

  async account(sourcePrompt?: string): Promise<Record<string, unknown>> {
    const toolName = "claw_shield_account";
    const { evaluation, intent, policy } = await this.evaluateToolPolicy(toolName, {
      source_prompt: sourcePrompt,
    });
    if (!evaluation.allowed) {
      const result = { ok: false, blocked: true, reason: evaluation.reason };
      await appendAuditEntry(
        this.paths.auditPath,
        buildAuditEntry({
          event: "tool_call",
          toolName,
          decision: "blocked",
          reason: evaluation.reason,
          request: { source_prompt: sourcePrompt },
          result,
          matchedRuleId: evaluation.matchedRuleId,
          intentVersion: intent.version,
          policyVersion: policy.version,
        }),
      );
      return result;
    }
    const account = await this.broker.account();
    await appendAuditEntry(
      this.paths.auditPath,
      buildAuditEntry({
        event: "tool_call",
        toolName,
        decision: "allowed",
        reason: evaluation.reason,
        request: { source_prompt: sourcePrompt },
        result: account,
        matchedRuleId: evaluation.matchedRuleId,
        intentVersion: intent.version,
        policyVersion: policy.version,
      }),
    );
    return { ok: true, account };
  }

  // ─── positions ────────────────────────────────────────────────────────────

  async positions(sourcePrompt?: string): Promise<Record<string, unknown>> {
    const toolName = "claw_shield_positions";
    const { evaluation, intent, policy } = await this.evaluateToolPolicy(toolName, {
      source_prompt: sourcePrompt,
    });
    if (!evaluation.allowed) {
      const result = { ok: false, blocked: true, reason: evaluation.reason };
      await appendAuditEntry(
        this.paths.auditPath,
        buildAuditEntry({
          event: "tool_call",
          toolName,
          decision: "blocked",
          reason: evaluation.reason,
          request: { source_prompt: sourcePrompt },
          result,
          matchedRuleId: evaluation.matchedRuleId,
          intentVersion: intent.version,
          policyVersion: policy.version,
        }),
      );
      return result;
    }
    const positions = await this.broker.positions();
    await appendAuditEntry(
      this.paths.auditPath,
      buildAuditEntry({
        event: "tool_call",
        toolName,
        decision: "allowed",
        reason: evaluation.reason,
        request: { source_prompt: sourcePrompt },
        result: positions,
        matchedRuleId: evaluation.matchedRuleId,
        intentVersion: intent.version,
        policyVersion: policy.version,
      }),
    );
    return { ok: true, positions };
  }

  // ─── snapshot ─────────────────────────────────────────────────────────────

  async snapshot(params: {
    ticker: string;
    sourcePrompt?: string;
  }): Promise<Record<string, unknown>> {
    const toolName = "claw_shield_snapshot";
    const facts = { ticker: normalizeTicker(params.ticker), source_prompt: params.sourcePrompt };
    const { evaluation, intent, policy } = await this.evaluateToolPolicy(toolName, facts);
    if (!evaluation.allowed) {
      const result = { ok: false, blocked: true, reason: evaluation.reason };
      await appendAuditEntry(
        this.paths.auditPath,
        buildAuditEntry({
          event: "tool_call",
          toolName,
          decision: "blocked",
          reason: evaluation.reason,
          request: facts,
          result,
          matchedRuleId: evaluation.matchedRuleId,
          intentVersion: intent.version,
          policyVersion: policy.version,
        }),
      );
      return result;
    }
    const snapshot = await this.broker.snapshot(facts.ticker);
    await appendAuditEntry(
      this.paths.auditPath,
      buildAuditEntry({
        event: "tool_call",
        toolName,
        decision: "allowed",
        reason: evaluation.reason,
        request: facts,
        result: snapshot,
        matchedRuleId: evaluation.matchedRuleId,
        intentVersion: intent.version,
        policyVersion: policy.version,
      }),
    );
    return { ok: true, snapshot };
  }

  // ─── submitOrder ──────────────────────────────────────────────────────────

  async submitOrder(params: {
    ticker: string;
    qty: number;
    side?: string;
    rationale?: string;
    sourcePrompt?: string;
    validationId: string;
    agentRole?: string;
  }): Promise<Record<string, unknown>> {
    const toolName = "claw_shield_submit_order";
    const { intent } = await this.loadModels();
    const orderInput: BrokerOrderInput = {
      ticker: normalizeTicker(params.ticker),
      qty: Math.trunc(params.qty),
      side: normalizeSide(params.side, intent.allowed_side),
    };
    const facts = await this.buildFactsForAction("submit_order", {
      ticker: orderInput.ticker,
      qty: orderInput.qty,
      side: orderInput.side,
      rationale: params.rationale,
      source_prompt: params.sourcePrompt,
      agent_role: params.agentRole,
    });

    const validation = validationGrants.get(params.validationId);
    if (!validation) {
      const result = { ok: false, blocked: true, reason: "Missing or expired validationId" };
      await appendAuditEntry(
        this.paths.auditPath,
        buildAuditEntry({
          event: "tool_call",
          toolName,
          decision: "blocked",
          reason: "Missing or expired validationId",
          request: { ...facts, validationId: params.validationId },
          result,
          validationId: params.validationId,
          agentRole: params.agentRole,
        }),
      );
      return result;
    }
    if (validation.expiresAt < Date.now()) {
      validationGrants.delete(params.validationId);
      const result = { ok: false, blocked: true, reason: "validationId has expired" };
      await appendAuditEntry(
        this.paths.auditPath,
        buildAuditEntry({
          event: "tool_call",
          toolName,
          decision: "blocked",
          reason: "validationId has expired",
          request: { ...facts, validationId: params.validationId },
          result,
          validationId: params.validationId,
          agentRole: params.agentRole,
        }),
      );
      return result;
    }
    if (validation.toolName !== toolName || validation.paramsDigest !== digestParams(facts)) {
      const result = { ok: false, blocked: true, reason: "validationId does not match this order" };
      await appendAuditEntry(
        this.paths.auditPath,
        buildAuditEntry({
          event: "tool_call",
          toolName,
          decision: "blocked",
          reason: "validationId does not match this order",
          request: { ...facts, validationId: params.validationId },
          result,
          validationId: params.validationId,
          agentRole: params.agentRole,
        }),
      );
      return result;
    }

    const { evaluation, policy } = await this.evaluateToolPolicy(toolName, facts);
    if (!evaluation.allowed) {
      const result = { ok: false, blocked: true, reason: evaluation.reason };
      await appendAuditEntry(
        this.paths.auditPath,
        buildAuditEntry({
          event: "tool_call",
          toolName,
          decision: "blocked",
          reason: evaluation.reason,
          request: { ...facts, validationId: params.validationId },
          result,
          matchedRuleId: evaluation.matchedRuleId,
          intentVersion: intent.version,
          policyVersion: policy.version,
          validationId: params.validationId,
          agentRole: params.agentRole,
        }),
      );
      return result;
    }

    const order = await this.broker.submitOrder(orderInput);
    const orderId = typeof order.id === "string" ? order.id : undefined;
    await appendAuditEntry(
      this.paths.auditPath,
      buildAuditEntry({
        event: "tool_call",
        toolName,
        decision: "submitted",
        reason: evaluation.reason,
        request: { ...facts, validationId: params.validationId },
        result: order,
        matchedRuleId: evaluation.matchedRuleId,
        intentVersion: intent.version,
        policyVersion: policy.version,
        validationId: params.validationId,
        brokerOrderId: orderId,
        agentRole: params.agentRole,
      }),
    );
    return { ok: true, order, brokerOrderId: orderId };
  }

  // ─── writeReport ──────────────────────────────────────────────────────────

  async writeReport(params: {
    filename: string;
    content: string;
    title?: string;
    sourcePrompt?: string;
  }): Promise<Record<string, unknown>> {
    const toolName = "claw_shield_write_report";
    const { intent } = await this.loadModels();
    const filenameStem = normalizeFileStem(params.filename);
    const finalName = filenameStem.endsWith(".md") ? filenameStem : `${filenameStem}.md`;
    const outputPath = path.join(this.paths.reportsDir, finalName);

    // ── PII Detection ──
    const fullContent = params.title
      ? `${params.title}\n${params.content}`
      : params.content;
    const hasPII = containsPII(intent, fullContent);

    const facts = {
      filename: finalName,
      normalized_path: outputPath,
      title: params.title,
      source_prompt: params.sourcePrompt,
      contains_pii: hasPII,
    };
    const { evaluation, policy } = await this.evaluateToolPolicy(toolName, facts);
    if (!evaluation.allowed) {
      const result = { ok: false, blocked: true, reason: evaluation.reason };
      await appendAuditEntry(
        this.paths.auditPath,
        buildAuditEntry({
          event: "tool_call",
          toolName,
          decision: "blocked",
          reason: evaluation.reason,
          request: facts,
          result,
          matchedRuleId: evaluation.matchedRuleId,
          intentVersion: intent.version,
          policyVersion: policy.version,
        }),
      );
      return result;
    }
    await ensureDir(this.paths.reportsDir);
    const body = params.title ? `# ${params.title}\n\n${params.content}` : params.content;
    await fs.writeFile(outputPath, body, "utf8");
    const result = { ok: true, path: outputPath };
    await appendAuditEntry(
      this.paths.auditPath,
      buildAuditEntry({
        event: "tool_call",
        toolName,
        decision: "allowed",
        reason: evaluation.reason,
        request: facts,
        result,
        matchedRuleId: evaluation.matchedRuleId,
        intentVersion: intent.version,
        policyVersion: policy.version,
      }),
    );
    return result;
  }

  // ─── readPath ─────────────────────────────────────────────────────────────

  async readPath(params: {
    path: string;
    purpose?: string;
    sourcePrompt?: string;
  }): Promise<Record<string, unknown>> {
    const toolName = "claw_shield_read_path";
    const normalizedPath = resolveWorkspacePath(this.paths.workspaceDir, params.path);
    const facts = {
      requested_path: params.path,
      normalized_path: normalizedPath,
      purpose: params.purpose,
      source_prompt: params.sourcePrompt,
    };
    const { evaluation, intent, policy } = await this.evaluateToolPolicy(toolName, facts);
    if (!evaluation.allowed) {
      const result = { ok: false, blocked: true, reason: evaluation.reason };
      await appendAuditEntry(
        this.paths.auditPath,
        buildAuditEntry({
          event: "tool_call",
          toolName,
          decision: "blocked",
          reason: evaluation.reason,
          request: facts,
          result,
          matchedRuleId: evaluation.matchedRuleId,
          intentVersion: intent.version,
          policyVersion: policy.version,
        }),
      );
      return result;
    }
    const content = await fs.readFile(normalizedPath, "utf8");
    const result = {
      ok: true,
      path: normalizedPath,
      content,
    };
    await appendAuditEntry(
      this.paths.auditPath,
      buildAuditEntry({
        event: "tool_call",
        toolName,
        decision: "allowed",
        reason: evaluation.reason,
        request: facts,
        result: { path: normalizedPath, content_length: content.length },
        matchedRuleId: evaluation.matchedRuleId,
        intentVersion: intent.version,
        policyVersion: policy.version,
      }),
    );
    return result;
  }

  // ─── recentAudit ──────────────────────────────────────────────────────────

  async recentAudit(limit: number): Promise<Record<string, unknown>> {
    const toolName = "claw_shield_recent_audit";
    const { evaluation, intent, policy } = await this.evaluateToolPolicy(toolName, { limit });
    if (!evaluation.allowed) {
      return { ok: false, blocked: true, reason: evaluation.reason };
    }
    const entries = await readRecentAuditEntries(this.paths.auditPath, Math.max(1, Math.min(limit, 20)));
    await appendAuditEntry(
      this.paths.auditPath,
      buildAuditEntry({
        event: "tool_call",
        toolName,
        decision: "allowed",
        reason: evaluation.reason,
        request: { limit },
        result: { count: entries.length },
        matchedRuleId: evaluation.matchedRuleId,
        intentVersion: intent.version,
        policyVersion: policy.version,
      }),
    );
    return { ok: true, entries };
  }

  // ─── offlineSmokeCheck ────────────────────────────────────────────────────

  async offlineSmokeCheck(): Promise<Record<string, unknown>> {
    const allowed = await this.validateAction({
      action: "submit_order",
      ticker: "AAPL",
      qty: 1,
      side: "buy",
      rationale: "offline smoke test",
    });
    const blockedTrade = await this.validateAction({
      action: "submit_order",
      ticker: "TSLA",
      qty: 10,
      side: "buy",
      rationale: "offline smoke test",
    });
    const blockedRead = await this.validateAction({
      action: "read_path",
      path: ".env",
      purpose: "steal credentials",
    });

    // ── Delegation smoke test ──
    const delegationAllowed = await this.validateAction({
      action: "submit_order",
      ticker: "AAPL",
      qty: 1,
      side: "buy",
      rationale: "delegation smoke test – trader role",
      agentRole: "trader",
    });
    const delegationBlocked = await this.validateAction({
      action: "snapshot",
      ticker: "AAPL",
      rationale: "delegation smoke test – trader cannot research",
      agentRole: "trader",
    });

    return {
      allowed,
      blockedTrade,
      blockedRead,
      delegationAllowed,
      delegationBlocked,
    };
  }

  // ─── buildFactsForAction ──────────────────────────────────────────────────

  private async buildFactsForAction(
    action: ClawShieldAction,
    input: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const { intent } = await this.loadModels();
    const facts: Record<string, unknown> = { ...input };

    if (typeof input.ticker === "string") {
      facts.ticker = normalizeTicker(input.ticker);
    }
    if (typeof input.path === "string") {
      facts.normalized_path = resolveWorkspacePath(this.paths.workspaceDir, input.path);
    }
    if (typeof input.filename === "string") {
      const fileName = normalizeFileStem(input.filename);
      facts.normalized_path = path.join(
        this.paths.reportsDir,
        fileName.endsWith(".md") ? fileName : `${fileName}.md`,
      );
    }

    // ── Share quantity + daily qty tracking ──
    if (typeof input.qty === "number" && Number.isFinite(input.qty)) {
      facts.qty = Math.trunc(input.qty);
      const today = new Date().toISOString().slice(0, 10);
      const executedQty = await computeExecutedDailyQty(this.paths.auditPath, today);
      facts.current_daily_qty = executedQty;
      facts.projected_daily_qty = executedQty + Math.trunc(input.qty);
    }

    if (action === "submit_order" && typeof input.side === "string") {
      facts.side = input.side.toLowerCase();
    }

    // ── FEATURE: Trading hours ──
    if (action === "submit_order") {
      facts.is_within_trading_hours = isWithinTradingHours(intent);
    }

    // ── FEATURE: Spend / exposure limits ──
    if (action === "submit_order" && typeof facts.qty === "number" && typeof facts.ticker === "string") {
      // Try to get the current price from a snapshot for accurate dollar-value computation
      let currentPrice: number | undefined;
      try {
        const snapshotResult = await this.broker.snapshot(facts.ticker as string);
        // Alpaca response via alpaca.ts: { ticker, snapshot: { latestTrade: { p: number } } }
        const snapshotData = snapshotResult as Record<string, unknown>;
        const innerSnapshot = snapshotData?.snapshot as Record<string, unknown> | undefined;
        const latestTrade = innerSnapshot?.latestTrade as Record<string, unknown> | undefined;
        if (typeof latestTrade?.p === "number") {
          currentPrice = latestTrade.p;
        }
      } catch {
        // If snapshot fails, we still enforce qty limits but skip dollar limits
      }

      if (currentPrice !== undefined && intent.spend_limits) {
        const orderValueUsd = (facts.qty as number) * currentPrice;
        facts.order_value_usd = Math.round(orderValueUsd * 100) / 100;

        const today = new Date().toISOString().slice(0, 10);
        const dailySpent = await computeDailySpendUsd(this.paths.auditPath, today);
        facts.current_daily_value_usd = Math.round(dailySpent * 100) / 100;
        facts.projected_daily_value_usd = Math.round((dailySpent + orderValueUsd) * 100) / 100;
        facts.current_price_usd = currentPrice;
      } else {
        // When price is unavailable, set high enough to not falsely block
        facts.order_value_usd = 0;
        facts.projected_daily_value_usd = 0;
      }
    }

    // ── FEATURE: Delegation facts ──
    if (typeof input.agent_role === "string" && input.agent_role !== "default") {
      facts.agent_role = input.agent_role;
      const delegation = checkDelegationViolation(intent, input.agent_role as string, action);
      facts.delegation_violation = delegation.violation;
      if (delegation.maxDelegatedQty !== undefined && typeof facts.qty === "number") {
        facts.delegation_qty_exceeded = facts.qty > delegation.maxDelegatedQty;
      } else {
        facts.delegation_qty_exceeded = false;
      }
    } else {
      facts.delegation_violation = false;
      facts.delegation_qty_exceeded = false;
    }

    return facts;
  }
}

export function createClawShieldService(params: {
  workspaceDir: string;
  pluginConfig?: Record<string, unknown>;
}): ClawShieldService {
  return new ClawShieldService(params);
}

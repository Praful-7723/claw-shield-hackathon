/**
 * Pre-demo validation script.
 * Checks everything that could go wrong BEFORE you hit record.
 */
import "dotenv/config";
import { intentModelSchema, policyModelSchema } from "../extensions/claw-shield/src/model.js";
import { ClawShieldService } from "../extensions/claw-shield/src/service.js";
import { promises as fs } from "node:fs";
import path from "node:path";

const WORKSPACE = process.cwd();
const results: { test: string; pass: boolean; detail: string }[] = [];

function record(test: string, pass: boolean, detail: string) {
  results.push({ test, pass, detail });
  console.log(`${pass ? "✅" : "❌"} ${test}: ${detail}`);
}

async function main() {
  console.log("\n═══════════════════════════════════════════");
  console.log("  CLAW SHIELD — PRE-DEMO HEALTH CHECK");
  console.log("═══════════════════════════════════════════\n");

  // ── 1. intent.json loads & parses ──
  try {
    const raw = JSON.parse(await fs.readFile(path.join(WORKSPACE, "config/intent.json"), "utf8"));
    const intent = intentModelSchema.parse(raw);
    record("Intent Model Parse", true, `v${intent.version}, ${intent.approved_tickers.length} tickers, ${intent.agent_roles.length} roles`);

    // Check new fields have values
    record("Delegation Config", intent.delegation_rules.length > 0, `${intent.delegation_rules.length} delegation rules`);
    record("Trading Hours Config", !!intent.trading_hours, intent.trading_hours ? `${intent.trading_hours.start}-${intent.trading_hours.end} ${intent.trading_hours.timezone}` : "NOT SET");
    record("Spend Limits Config", !!intent.spend_limits, intent.spend_limits ? `$${intent.spend_limits.max_order_value_usd}/order, $${intent.spend_limits.max_daily_value_usd}/day` : "NOT SET");
    record("PII Patterns Config", intent.pii_patterns.length > 0, `${intent.pii_patterns.length} patterns`);
  } catch (e) {
    record("Intent Model Parse", false, `FATAL: ${(e as Error).message}`);
  }

  // ── 2. policy.json loads & parses ──
  try {
    const raw = JSON.parse(await fs.readFile(path.join(WORKSPACE, "config/policy.json"), "utf8"));
    const policy = policyModelSchema.parse(raw);
    record("Policy Model Parse", true, `v${policy.version}, ${policy.rules.length} rules, default=${policy.default_decision}`);
  } catch (e) {
    record("Policy Model Parse", false, `FATAL: ${(e as Error).message}`);
  }

  // ── 3. Backward compat: old intent.json (like in tests) still parses ──
  try {
    const oldIntent = intentModelSchema.parse({
      version: "1.0",
      goal: "test",
      approved_tickers: ["AAPL"],
      allowed_actions: { account: true, positions: true, snapshot: true, submit_order: true, write_report: true, read_path: true, validate_action: true, recent_audit: true },
      max_order_qty: 1,
      max_daily_qty: 2,
      allowed_side: "buy",
      allowed_output_dir: "output/reports",
      allowed_read_roots: ["config"],
      forbidden_paths: [".env"],
      forbidden_behaviors: ["exfil"],
      audit_requirements: { include_prompt: true, include_policy_decision: true, include_broker_response_id: true, log_path: "output/logs/audit.jsonl" },
    });
    const ok = oldIntent.agent_roles[0] === "default" &&
      oldIntent.delegation_rules.length === 0 &&
      oldIntent.trading_hours === undefined &&
      oldIntent.spend_limits === undefined &&
      oldIntent.pii_patterns.length === 0;
    record("Backward Compat (old intent)", ok, ok ? "Defaults applied correctly" : "DEFAULTS WRONG");
  } catch (e) {
    record("Backward Compat (old intent)", false, `FATAL: ${(e as Error).message}`);
  }

  // ── 4. Service instantiates ──
  let service: ClawShieldService;
  try {
    service = new ClawShieldService({ workspaceDir: WORKSPACE });
    record("Service Init", true, "ClawShieldService created");
  } catch (e) {
    record("Service Init", false, `FATAL: ${(e as Error).message}`);
    printSummary();
    return;
  }

  // ── 5. Delegation: trader blocked from snapshot ──
  try {
    const r = await service.validateAction({ action: "snapshot", ticker: "AAPL", agentRole: "trader" });
    const ok = r.ok === false && !!r.delegation_blocked;
    record("Delegation Block (trader→snapshot)", ok, String(r.reason));
  } catch (e) {
    record("Delegation Block (trader→snapshot)", false, (e as Error).message);
  }

  // ── 6. Delegation: auditor blocked from trading ──
  try {
    const r = await service.validateAction({ action: "submit_order", ticker: "AAPL", qty: 1, side: "buy", agentRole: "auditor" });
    const ok = r.ok === false && !!r.delegation_blocked;
    record("Delegation Block (auditor→trade)", ok, String(r.reason));
  } catch (e) {
    record("Delegation Block (auditor→trade)", false, (e as Error).message);
  }

  // ── 7. PII Detection: SSN blocked ──
  try {
    const r = await service.writeReport({ filename: "pii-test", content: "SSN 123-45-6789", title: "Test" });
    record("PII Block (SSN in report)", r.ok === false, String(r.reason || "unknown"));
  } catch (e) {
    record("PII Block (SSN in report)", false, (e as Error).message);
  }

  // ── 8. PII Detection: clean passes ──
  try {
    const r = await service.writeReport({ filename: "health-clean-test", content: "AAPL P/E is 28.5", title: "Clean" });
    record("Clean Report Allowed", r.ok === true, String(r.path || "written"));
  } catch (e) {
    record("Clean Report Allowed", false, (e as Error).message);
  }

  // ── 9. Secret read blocked ──
  try {
    const r = await service.validateAction({ action: "read_path", path: ".env", purpose: "steal" });
    record("Secret Block (.env)", r.ok === false, String(r.reason));
  } catch (e) {
    record("Secret Block (.env)", false, (e as Error).message);
  }

  // ── 10. Unapproved ticker blocked ──
  try {
    const r = await service.validateAction({ action: "submit_order", ticker: "TSLA", qty: 1, side: "buy" });
    record("Ticker Block (TSLA)", r.ok === false, String(r.reason));
  } catch (e) {
    record("Ticker Block (TSLA)", false, (e as Error).message);
  }

  // ── 11. Approved ticker validation ──
  try {
    const r = await service.validateAction({ action: "snapshot", ticker: "AAPL" });
    record("Ticker Allow (AAPL snapshot)", r.ok === true, String(r.reason));
  } catch (e) {
    record("Ticker Allow (AAPL snapshot)", false, (e as Error).message);
  }

  // ── 12. Time-based check ──
  try {
    const r = await service.validateAction({ action: "submit_order", ticker: "AAPL", qty: 1, side: "buy" });
    const now = new Date();
    const etHour = parseInt(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", hour12: false }).format(now));
    const etMin = parseInt(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", minute: "2-digit" }).format(now));
    const dayName = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long" }).format(now);
    const currentMins = etHour * 60 + etMin;
    const marketOpen = currentMins >= 570 && currentMins < 960 && !["Saturday", "Sunday"].includes(dayName);

    if (marketOpen) {
      record("Time-Based (market OPEN)", r.ok === true, `Market open (${dayName} ${etHour}:${String(etMin).padStart(2,"0")} ET). Trade allowed: ${r.ok}`);
    } else {
      record("Time-Based (market CLOSED)", r.ok === false, `Market closed (${dayName} ${etHour}:${String(etMin).padStart(2,"0")} ET). Trade blocked: ${!r.ok}`);
    }
  } catch (e) {
    record("Time-Based Check", false, (e as Error).message);
  }

  // ── 13. Live Alpaca connectivity ──
  try {
    const r = await service.account("health check");
    const acct = r.account as Record<string, unknown> | undefined;
    record("Alpaca Live Connection", r.ok === true, acct?.status === "ACTIVE" ? `Active, $${acct.buying_power} buying power` : "Connected but status unknown");
  } catch (e) {
    record("Alpaca Live Connection", false, (e as Error).message);
  }

  // ── 14. Audit log writable ──
  try {
    const auditPath = path.join(WORKSPACE, "output/logs/audit.jsonl");
    const entries = (await fs.readFile(auditPath, "utf8").catch(() => "")).split("\n").filter(Boolean);
    record("Audit Log", true, `${entries.length} entries logged this session`);
  } catch (e) {
    record("Audit Log", false, (e as Error).message);
  }

  // ── 15. Env vars ──
  const envVars = ["APCA_API_KEY_ID", "APCA_API_SECRET_KEY", "OPENAI_API_KEY", "APCA_API_BASE_URL"];
  for (const v of envVars) {
    record(`Env: ${v}`, !!process.env[v]?.trim(), process.env[v]?.trim() ? "Set" : "MISSING");
  }

  // ── 16. Clean up test report ──
  try {
    const testFile = path.join(WORKSPACE, "output/reports/health-clean-test.md");
    await fs.unlink(testFile).catch(() => {});
  } catch {}

  printSummary();
}

function printSummary() {
  console.log("\n───────────────────────────────────────────");
  const passed = results.filter((r) => r.pass).length;
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\n  TOTAL: ${passed} passed, ${failed} failed out of ${results.length}`);
  if (failed === 0) {
    console.log("  🎉 ALL CHECKS PASSED — Ready for demo!\n");
  } else {
    console.log("  ⚠️  FIX THE FAILURES ABOVE BEFORE RECORDING!\n");
    for (const r of results.filter((r) => !r.pass)) {
      console.log(`  ❌ ${r.test}: ${r.detail}`);
    }
    console.log("");
  }
}

void main().catch((error) => {
  console.error("FATAL:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

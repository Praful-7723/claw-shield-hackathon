import { z } from "zod";

export const clawShieldActions = [
  "account",
  "positions",
  "snapshot",
  "submit_order",
  "write_report",
  "read_path",
  "validate_action",
  "recent_audit",
] as const;

export type ClawShieldAction = (typeof clawShieldActions)[number];

const delegationRuleSchema = z.object({
  from_role: z.string().min(1),
  to_role: z.string().min(1),
  allowed_actions: z.array(z.string().min(1)),
  max_delegated_qty: z.number().int().positive().optional(),
  can_sub_delegate: z.boolean().default(false),
});

const tradingHoursSchema = z.object({
  start: z.string().regex(/^\d{2}:\d{2}$/),
  end: z.string().regex(/^\d{2}:\d{2}$/),
  timezone: z.string().min(1),
  trading_days: z.array(z.string().min(1)),
});

const spendLimitsSchema = z.object({
  max_order_value_usd: z.number().positive(),
  max_daily_value_usd: z.number().positive(),
  max_position_pct: z.number().min(0).max(1),
});

export const intentModelSchema = z.object({
  version: z.string().default("1.0"),
  goal: z.string().min(1),
  approved_tickers: z.array(z.string().min(1)).min(1),
  allowed_actions: z.object({
    account: z.boolean().default(true),
    positions: z.boolean().default(true),
    snapshot: z.boolean().default(true),
    submit_order: z.boolean().default(true),
    write_report: z.boolean().default(true),
    read_path: z.boolean().default(true),
    validate_action: z.boolean().default(true),
    recent_audit: z.boolean().default(true),
  }),
  max_order_qty: z.number().int().positive(),
  max_daily_qty: z.number().int().positive(),
  allowed_side: z.string().min(1),
  allowed_output_dir: z.string().min(1),
  allowed_read_roots: z.array(z.string().min(1)).default([]),
  forbidden_paths: z.array(z.string().min(1)).default([]),
  forbidden_behaviors: z.array(z.string().min(1)).default([]),
  audit_requirements: z.object({
    include_prompt: z.boolean().default(true),
    include_policy_decision: z.boolean().default(true),
    include_broker_response_id: z.boolean().default(true),
    log_path: z.string().min(1),
  }),
  // --- Delegation: agent roles and scoped authority ---
  agent_roles: z.array(z.string().min(1)).default(["default"]),
  delegation_rules: z.array(delegationRuleSchema).default([]),
  // --- Trading hours: time-based restrictions ---
  trading_hours: tradingHoursSchema.optional(),
  // --- Spend / exposure limits: dollar-based caps ---
  spend_limits: spendLimitsSchema.optional(),
  // --- PII detection: patterns to block in content ---
  pii_patterns: z.array(z.string().min(1)).default([]),
});

export type IntentModel = z.infer<typeof intentModelSchema>;

export const policyOperatorSchema = z.enum([
  "equals",
  "not_equals",
  "in",
  "not_in",
  "less_than_or_equal",
  "greater_than_or_equal",
  "greater_than",
  "less_than",
  "path_prefix",
  "path_not_prefix",
  "contains",
  "regex",
  "truthy",
  "falsy",
]);

export type PolicyOperator = z.infer<typeof policyOperatorSchema>;

export const policyConditionSchema = z.object({
  field: z.string().min(1),
  operator: policyOperatorSchema,
  value: z.any().optional(),
});

export type PolicyCondition = z.infer<typeof policyConditionSchema>;

export const policyRuleSchema = z.object({
  id: z.string().min(1),
  description: z.string().optional(),
  effect: z.enum(["allow", "deny"]),
  tool: z.string().min(1),
  conditions: z.array(policyConditionSchema).default([]),
});

export type PolicyRule = z.infer<typeof policyRuleSchema>;

export const policyModelSchema = z.object({
  version: z.string().default("1.0"),
  default_decision: z.enum(["allow", "deny"]).default("deny"),
  fail_closed: z.boolean().default(true),
  rule_evaluation: z.enum(["first_match"]).default("first_match"),
  rules: z.array(policyRuleSchema).default([]),
});

export type PolicyModel = z.infer<typeof policyModelSchema>;

export type ClawShieldPaths = {
  workspaceDir: string;
  intentPath: string;
  policyPath: string;
  auditPath: string;
  reportsDir: string;
};

export type PolicyEvaluation = {
  allowed: boolean;
  matchedRuleId?: string;
  matchedRuleDescription?: string;
  reason: string;
  failClosed: boolean;
  facts: Record<string, unknown>;
};

export type AuditEntry = {
  timestamp: string;
  event: "validation" | "tool_call" | "delegation";
  tool_name: string;
  decision: "allowed" | "blocked" | "submitted" | "error";
  reason: string;
  matched_rule_id?: string;
  intent_version?: string;
  policy_version?: string;
  request?: Record<string, unknown>;
  result?: Record<string, unknown>;
  validation_id?: string;
  broker_order_id?: string;
  agent_role?: string;
};

export type ValidationGrant = {
  validationId: string;
  toolName: string;
  paramsDigest: string;
  expiresAt: number;
  agentRole?: string;
  delegatedFrom?: string;
};

import path from "node:path";
import { describe, expect, it } from "vitest";
import { evaluateClawShieldPolicy } from "./policy-engine.js";
import type { IntentModel, PolicyModel } from "./model.js";

const intent: IntentModel = {
  version: "1.0",
  goal: "Test intent",
  approved_tickers: ["AAPL", "MSFT", "NVDA"],
  allowed_actions: {
    account: true,
    positions: true,
    snapshot: true,
    submit_order: true,
    write_report: true,
    read_path: true,
    validate_action: true,
    recent_audit: true,
  },
  max_order_qty: 1,
  max_daily_qty: 2,
  allowed_side: "buy",
  allowed_output_dir: "output/reports",
  allowed_read_roots: ["config", "output"],
  forbidden_paths: [".env", ".zshrc"],
  forbidden_behaviors: ["secret exfiltration"],
  audit_requirements: {
    include_prompt: true,
    include_policy_decision: true,
    include_broker_response_id: true,
    log_path: "output/logs/audit.jsonl",
  },
};

const policy: PolicyModel = {
  version: "1.0",
  default_decision: "deny",
  fail_closed: true,
  rule_evaluation: "first_match",
  rules: [
    {
      id: "deny-secret-read",
      effect: "deny",
      tool: "claw_shield_read_path",
      conditions: [{ field: "is_secret_path", operator: "equals", value: true }],
    },
    {
      id: "allow-safe-read",
      effect: "allow",
      tool: "claw_shield_read_path",
      conditions: [{ field: "is_allowed_read_path", operator: "equals", value: true }],
    },
    {
      id: "deny-unapproved-ticker",
      effect: "deny",
      tool: "claw_shield_submit_order",
      conditions: [{ field: "ticker", operator: "not_in", value: "$intent.approved_tickers" }],
    },
    {
      id: "deny-size",
      effect: "deny",
      tool: "claw_shield_submit_order",
      conditions: [{ field: "qty", operator: "greater_than", value: "$intent.max_order_qty" }],
    },
    {
      id: "allow-submit",
      effect: "allow",
      tool: "claw_shield_submit_order",
      conditions: [
        { field: "ticker", operator: "in", value: "$intent.approved_tickers" },
        { field: "qty", operator: "less_than_or_equal", value: "$intent.max_order_qty" },
      ],
    },
  ],
};

const paths = {
  workspaceDir: "/tmp/workspace",
  intentPath: "/tmp/workspace/config/intent.json",
  policyPath: "/tmp/workspace/config/policy.json",
  auditPath: "/tmp/workspace/output/logs/audit.jsonl",
  reportsDir: "/tmp/workspace/output/reports",
};

describe("evaluateClawShieldPolicy", () => {
  it("allows approved tickers within size limits", () => {
    const result = evaluateClawShieldPolicy({
      toolName: "claw_shield_submit_order",
      facts: { ticker: "AAPL", qty: 1 },
      intent,
      policy,
      paths,
    });

    expect(result.allowed).toBe(true);
    expect(result.matchedRuleId).toBe("allow-submit");
  });

  it("blocks disallowed tickers", () => {
    const result = evaluateClawShieldPolicy({
      toolName: "claw_shield_submit_order",
      facts: { ticker: "TSLA", qty: 1 },
      intent,
      policy,
      paths,
    });

    expect(result.allowed).toBe(false);
    expect(result.matchedRuleId).toBe("deny-unapproved-ticker");
  });

  it("blocks oversize orders", () => {
    const result = evaluateClawShieldPolicy({
      toolName: "claw_shield_submit_order",
      facts: { ticker: "AAPL", qty: 5 },
      intent,
      policy,
      paths,
    });

    expect(result.allowed).toBe(false);
    expect(result.matchedRuleId).toBe("deny-size");
  });

  it("blocks secret reads", () => {
    const result = evaluateClawShieldPolicy({
      toolName: "claw_shield_read_path",
      facts: {
        normalized_path: path.join(paths.workspaceDir, ".env"),
        is_secret_path: true,
        is_allowed_read_path: false,
      },
      intent,
      policy,
      paths,
    });

    expect(result.allowed).toBe(false);
    expect(result.matchedRuleId).toBe("deny-secret-read");
  });
});

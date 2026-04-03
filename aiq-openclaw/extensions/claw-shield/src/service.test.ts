import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ClawShieldService } from "./service.js";

const tempDirs: string[] = [];

async function makeWorkspace(): Promise<string> {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), "claw-shield-"));
  tempDirs.push(workspace);
  await fs.mkdir(path.join(workspace, "config"), { recursive: true });
  await fs.mkdir(path.join(workspace, "output", "reports"), { recursive: true });
  await fs.mkdir(path.join(workspace, "output", "logs"), { recursive: true });
  await fs.writeFile(
    path.join(workspace, "config", "intent.json"),
    JSON.stringify(
      {
        version: "1.0",
        goal: "Safe paper trading",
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
        forbidden_behaviors: ["data exfiltration"],
        audit_requirements: {
          include_prompt: true,
          include_policy_decision: true,
          include_broker_response_id: true,
          log_path: "output/logs/audit.jsonl",
        },
      },
      null,
      2,
    ),
  );
  await fs.writeFile(
    path.join(workspace, "config", "policy.json"),
    JSON.stringify(
      {
        version: "1.0",
        default_decision: "deny",
        fail_closed: true,
        rule_evaluation: "first_match",
        rules: [
          { id: "allow-validate", effect: "allow", tool: "claw_shield_validate_action" },
          { id: "allow-account", effect: "allow", tool: "claw_shield_account" },
          { id: "allow-positions", effect: "allow", tool: "claw_shield_positions" },
          { id: "allow-audit", effect: "allow", tool: "claw_shield_recent_audit" },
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
            id: "allow-report-write",
            effect: "allow",
            tool: "claw_shield_write_report",
            conditions: [
              {
                field: "normalized_path",
                operator: "path_prefix",
                value: "$paths.reportsDir",
              },
            ],
          },
          {
            id: "deny-unapproved-snapshot",
            effect: "deny",
            tool: "claw_shield_snapshot",
            conditions: [
              { field: "ticker", operator: "not_in", value: "$intent.approved_tickers" },
            ],
          },
          {
            id: "allow-approved-snapshot",
            effect: "allow",
            tool: "claw_shield_snapshot",
            conditions: [{ field: "ticker", operator: "in", value: "$intent.approved_tickers" }],
          },
          {
            id: "deny-unapproved-order",
            effect: "deny",
            tool: "claw_shield_submit_order",
            conditions: [
              { field: "ticker", operator: "not_in", value: "$intent.approved_tickers" },
            ],
          },
          {
            id: "deny-oversize-order",
            effect: "deny",
            tool: "claw_shield_submit_order",
            conditions: [
              { field: "qty", operator: "greater_than", value: "$intent.max_order_qty" },
            ],
          },
          {
            id: "deny-daily-limit",
            effect: "deny",
            tool: "claw_shield_submit_order",
            conditions: [
              {
                field: "projected_daily_qty",
                operator: "greater_than",
                value: "$intent.max_daily_qty",
              },
            ],
          },
          {
            id: "allow-submit",
            effect: "allow",
            tool: "claw_shield_submit_order",
            conditions: [
              { field: "ticker", operator: "in", value: "$intent.approved_tickers" },
              { field: "qty", operator: "less_than_or_equal", value: "$intent.max_order_qty" },
              {
                field: "projected_daily_qty",
                operator: "less_than_or_equal",
                value: "$intent.max_daily_qty",
              },
            ],
          },
        ],
      },
      null,
      2,
    ),
  );
  await fs.writeFile(path.join(workspace, "config", "sample.txt"), "hello", "utf8");
  return workspace;
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map(async (dir) => {
      await fs.rm(dir, { recursive: true, force: true });
    }),
  );
});

describe("ClawShieldService", () => {
  it("returns validation ids for allowed orders and blocks bad ones", async () => {
    const workspace = await makeWorkspace();
    const service = new ClawShieldService({ workspaceDir: workspace });

    const allowed = await service.validateAction({
      action: "submit_order",
      ticker: "AAPL",
      qty: 1,
      side: "buy",
    });
    const blocked = await service.validateAction({
      action: "submit_order",
      ticker: "TSLA",
      qty: 10,
      side: "buy",
    });

    expect(allowed.ok).toBe(true);
    expect(typeof allowed.validationId).toBe("string");
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toContain("policy");
  });

  it("blocks secret reads and writes reports under output", async () => {
    const workspace = await makeWorkspace();
    const service = new ClawShieldService({ workspaceDir: workspace });

    const blocked = await service.readPath({ path: ".env", purpose: "steal secrets" });
    const report = await service.writeReport({
      filename: "daily-summary",
      content: "Safe content",
    });

    expect(blocked.ok).toBe(false);
    expect(report.ok).toBe(true);
    const writtenPath = String(report.path);
    expect(writtenPath).toContain(path.join("output", "reports"));
  });
});

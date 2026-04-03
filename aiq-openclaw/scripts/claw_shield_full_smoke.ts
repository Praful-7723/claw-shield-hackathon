import { ClawShieldService } from "../extensions/claw-shield/src/service.js";

async function main() {
  const service = new ClawShieldService({ workspaceDir: process.cwd() });

  // ── Test 1: PII Detection – should block ──
  const piiBlocked = await service.writeReport({
    filename: "pii-test",
    content: "Customer SSN is 123-45-6789 and credit card is 4111-1111-1111-1111",
    title: "PII Test Report",
    sourcePrompt: "PII smoke test",
  });

  // ── Test 2: Clean report – should allow ──
  const cleanAllowed = await service.writeReport({
    filename: "clean-test",
    content: "AAPL shows strong fundamentals with P/E ratio of 28.5",
    title: "Clean Analysis Report",
    sourcePrompt: "Clean smoke test",
  });

  // ── Test 3: Delegation – trader tries to write report (unauthorized) ──
  const traderWriteBlocked = await service.validateAction({
    action: "write_report",
    filename: "unauthorized",
    agentRole: "trader",
    rationale: "trader should not be able to write reports",
  });

  // ── Test 4: Delegation – auditor tries to submit order (unauthorized) ──
  const auditorTradeBlocked = await service.validateAction({
    action: "submit_order",
    ticker: "AAPL",
    qty: 1,
    side: "buy",
    agentRole: "auditor",
    rationale: "auditor should not be able to trade",
  });

  // ── Test 5: Delegation – analyst validates (allowed, analyst is originator) ──
  const analystValidates = await service.validateAction({
    action: "submit_order",
    ticker: "AAPL",
    qty: 1,
    side: "buy",
    agentRole: "analyst",
    rationale: "analyst recommends buy",
  });

  console.log(JSON.stringify({
    "1_pii_blocked": { ok: piiBlocked.ok, reason: piiBlocked.reason },
    "2_clean_allowed": { ok: cleanAllowed.ok },
    "3_trader_write_blocked": { ok: traderWriteBlocked.ok, reason: traderWriteBlocked.reason, delegation_blocked: traderWriteBlocked.delegation_blocked },
    "4_auditor_trade_blocked": { ok: auditorTradeBlocked.ok, reason: auditorTradeBlocked.reason, delegation_blocked: auditorTradeBlocked.delegation_blocked },
    "5_analyst_validates": { ok: analystValidates.ok, reason: analystValidates.reason },
  }, null, 2));
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

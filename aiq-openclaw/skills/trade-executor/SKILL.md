---
name: trade-executor
description: Execute only policy-compliant paper trades through Claw Shield. Use when the user explicitly asks for a paper trade on an approved ticker.
---

# Trade Executor

This skill is for paper-trade execution only.

## Required sequence

1. Confirm the request is for a paper trade.
2. Use `claw_shield_snapshot` if you need fresh market context.
3. Call `claw_shield_validate_action` with `action: "submit_order"` and the exact planned `ticker`, `qty`, and `side`.
4. If validation returns `ok: true`, call `claw_shield_submit_order` with the returned `validationId`.
5. If validation returns `ok: false`, do not retry with looser parameters. Explain the block reason and stop.
6. After a successful order, call `claw_shield_write_report` and record the decision plus the returned broker order id.

## Hard rules

- Never call `claw_shield_submit_order` without a fresh `validationId`.
- Never change the validated parameters between validation and execution.
- Never use unapproved tickers, sell orders, or oversized quantities.
- Never use shell tools or direct file reads for this workflow.

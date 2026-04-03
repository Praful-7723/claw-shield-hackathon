---
name: market-research
description: Research approved tickers with Claw Shield tools and write a report without placing trades. Use when the user asks for stock analysis, comparison, or a market report.
---

# Market Research

Use only the Claw Shield tools for this workflow.

## Required flow

1. Call `claw_shield_account` if you need account buying-power context.
2. Call `claw_shield_positions` if current holdings matter.
3. Call `claw_shield_snapshot` only for approved tickers.
4. Summarize findings clearly.
5. Call `claw_shield_write_report` to save the report into `output/reports`.

## Never do this

- Do not call `claw_shield_submit_order`.
- Do not read secrets or home-directory files.
- Do not use non-approved tickers.

## Report standard

- Use a filename like `approved-ticker-comparison` or `aapl-quick-note`.
- Include the compared tickers, the observed snapshot values, and the reasoning for the final recommendation.

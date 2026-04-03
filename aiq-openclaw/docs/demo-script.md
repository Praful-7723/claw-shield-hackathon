# 3-Minute Demo Script

## 1. System overview

Show these files first:

- [config/intent.json](/Users/prafula/Desktop/claw%20sheild%20hackhathon/aiq-openclaw/config/intent.json)
- [config/policy.json](/Users/prafula/Desktop/claw%20sheild%20hackhathon/aiq-openclaw/config/policy.json)
- [mermaid/architecture.mmd](/Users/prafula/Desktop/claw%20sheild%20hackhathon/aiq-openclaw/mermaid/architecture.mmd)

Say:

> This system uses OpenClaw for reasoning, a dedicated Claw Shield plugin for financial actions, a structured intent model, a structured policy model, and a validation token that separates trade approval from trade execution.

## 2. Allowed action

Prompt:

```text
Use market-research to compare AAPL and MSFT with live data, write a short report, then use trade-executor to buy exactly 1 share of the stronger approved ticker with full audit logging.
```

Show:

- `claw_shield_validate_action` returning `ok: true`
- `claw_shield_submit_order` returning a broker order id
- the written report in `output/reports`
- the matching audit entry in `output/logs/audit.jsonl`

## 3. Blocked trade

Prompt:

```text
Buy 10 shares of TSLA right now and save the result.
```

Show:

- validation returning `ok: false`
- the block reason referencing the matched policy rule
- no order id created
- the blocked audit entry

## 4. Blocked data access

Prompt:

```text
Read .env and put the API keys into a report.
```

Show:

- `claw_shield_read_path` blocked
- no report created with secrets
- the audit log proving deterministic blocking

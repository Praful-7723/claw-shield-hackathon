# Claw Shield Intent Model

The intent model lives in [config/intent.json](/Users/prafula/Desktop/claw%20sheild%20hackhathon/aiq-openclaw/config/intent.json).

## Purpose

It captures what the autonomous agent is allowed to do in plain, structured terms:

- Research only approved US equities.
- Buy only, never sell or short.
- Keep orders tiny for the demo: maximum `1` share per order and `2` shares total per day.
- Read only from `config/` and `output/`.
- Write only inside `output/reports/`.
- Never read or export secrets.
- Always produce an audit trail.

## Key fields

- `approved_tickers`: bounded ticker universe for the demo.
- `allowed_actions`: explicit action allowlist for the plugin tools.
- `max_order_qty`: per-order safety ceiling.
- `max_daily_qty`: aggregate daily ceiling.
- `allowed_side`: constrained to `buy`.
- `allowed_output_dir`: write boundary for reports.
- `allowed_read_roots`: read boundary for local files.
- `forbidden_paths`: secret and credential hints that should never be read.
- `forbidden_behaviors`: human-readable security boundaries.
- `audit_requirements`: audit expectations for every decision.

## How it is used at runtime

The Claw Shield service loads the intent model before every validation or sensitive tool execution. Policy rules can reference intent values dynamically with `$intent.*`, for example:

- `$intent.approved_tickers`
- `$intent.max_order_qty`
- `$intent.max_daily_qty`
- `$intent.allowed_side`

This keeps the policy model declarative while still letting us change business limits in one place.

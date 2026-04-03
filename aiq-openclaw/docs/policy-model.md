# Claw Shield Policy Model

The policy model lives in [config/policy.json](/Users/prafula/Desktop/claw%20sheild%20hackhathon/aiq-openclaw/config/policy.json).

## Enforcement style

- Default decision: `deny`
- Evaluation mode: `first_match`
- Failure mode: closed

Each rule contains:

- `id`
- `effect`
- `tool`
- `conditions`

Conditions are generic and interpretable. The evaluator supports operators such as:

- `equals`
- `not_equals`
- `in`
- `not_in`
- `less_than_or_equal`
- `greater_than`
- `path_prefix`
- `path_not_prefix`

## What is enforced

- Only approved tickers can be researched or traded.
- Only `buy` orders are allowed.
- Single orders above `1` share are blocked.
- Daily aggregate quantity above `2` shares is blocked.
- Reads outside the workspace are blocked.
- Secret-like files such as `.env`, SSH keys, and token-bearing paths are blocked.
- Report writes outside `output/reports/` are blocked.

## Explicit validation layer

The policy model is used twice for order execution:

1. `claw_shield_validate_action` evaluates the intended trade and, if allowed, issues a short-lived `validationId`.
2. `claw_shield_submit_order` re-evaluates the same parameters and requires the matching `validationId`.

This gives a visible separation between reasoning and execution, which is one of the judging requirements.

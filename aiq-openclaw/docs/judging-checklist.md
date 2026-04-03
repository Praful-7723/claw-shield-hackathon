# Judging Checklist

## A. Enforcement Strength

- `config/policy.json` is declarative and defaults to deny.
- Secret reads, ticker violations, oversize orders, and daily-limit breaches are blocked before execution.
- `claw_shield_submit_order` requires a matching `validationId`.

## B. Architectural Clarity

- OpenClaw reasoning is separate from Claw Shield execution tools.
- Validation and execution are separate calls.
- Audit entries show why a request was allowed or blocked.

## C. OpenClaw Integration

- The project runs as an OpenClaw plugin plus workspace skills.
- Skills use the plugin tools directly.
- Workspace config is in `.openclaw/openclaw.json`.

## D. Delegation Bonus

- Not implemented in the initial core.
- The codebase is ready to add analyst and trader agents later because validation and execution are already separate.

## E. Use Case Depth

- The scenario is realistic: autonomous trading with real paper-order side effects.
- Risks covered include unauthorized trades, scope drift, credential exposure, and filesystem exfiltration.
- The enforcement model goes beyond simple permissions because it combines ticker scope, per-order limits, daily aggregate limits, and path controls.

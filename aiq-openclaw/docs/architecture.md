# Claw Shield Architecture

Claw Shield is a narrow, intent-aware paper-trading layer built on top of OpenClaw. The OpenClaw agent performs reasoning, but all sensitive actions flow through dedicated Claw Shield tools exposed by the `claw-shield` plugin.

## Main components

- OpenClaw agent: handles user prompts, multi-step reasoning, and skill orchestration.
- Claw Shield plugin: registers first-class tools for account reads, position reads, market snapshots, action validation, report writing, local file reads, and paper-order submission.
- Intent model: `config/intent.json` defines the approved ticker universe, order limits, allowed side, read/write boundaries, and audit expectations.
- Policy model: `config/policy.json` is the runtime enforcement layer. It is declarative, evaluated first-match, and defaults to deny.
- Validation cache: `claw_shield_validate_action` issues short-lived `validationId` tokens that must be presented unchanged to `claw_shield_submit_order`.
- Alpaca broker adapter: sends real requests to the Alpaca paper-trading API and market-data API.
- Audit log: every validation and tool execution appends a structured JSON line to `output/logs/audit.jsonl`.

## Why this satisfies the brief

- Separation between reasoning and execution:
  - The model reasons through skills.
  - The plugin executes controlled tools.
  - Orders require explicit validation before execution.
- Structured intent and policy:
  - Intent lives in `config/intent.json`.
  - Policy lives in `config/policy.json`.
  - Enforcement is data-driven, not hardcoded per prompt.
- Deterministic blocking:
  - Unauthorized tickers, oversized orders, daily-limit breaches, and secret-file reads are blocked by policy before any external side effect occurs.
- Real execution:
  - Allowed trades go to Alpaca paper trading.
  - Market data is pulled from Alpaca live data endpoints.

## ArmorIQ role

The repo already includes the `armoriq` plugin. The workspace config at `.openclaw/openclaw.json` leaves it disabled by default so the project remains runnable before you add real ArmorIQ credentials. Once you have `ARMORIQ_API_KEY`, enable the plugin and point it at `config/armoriq.policy.json` or your preferred ArmorIQ policy store.

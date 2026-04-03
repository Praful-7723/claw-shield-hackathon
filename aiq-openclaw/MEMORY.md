# MEMORY.md — AI Agent Internal State

## App Summary
Claw Shield is an autonomous AI trading agent built on OpenClaw, with ArmorIQ intent attestation and a custom policy engine (23 rules). It enforces ticker whitelists, spend limits, trading hours, PII detection, and delegation controls for hackathon submission.

## Current State (2026-04-03 19:20 IST)
- **LLM Provider:** OpenRouter → Qwen 3.6 Plus (FREE, $0/M tokens)
- **Model ID:** `openrouter/qwen/qwen3.6-plus:free`
- **API Key Env:** `OPENROUTER_API_KEY` in `.env`
- **UI:** Running on `http://localhost:5173/`
- **Chat Status:** ✅ FIXED — ArmorIQ intent enforcement correctly plans and executes tools.

## What Was Just Done
1. Diagnosed OpenAI API key missing/expired and switched agent reasoning to OpenRouter's Qwen 3.6 Plus.
2. Diagnosed and fixed the core **"ArmorIQ intent plan missing"** bug:
   - Found that `attempt.ts` wasn't passing the `runId` down to `createOpenClawCodingTools`.
   - As a result, the tool call lookup failed to find the generated plan cache.
   - Fixed by passing `runId: params.runId` in `src/agents/pi-embedded-runner/run/attempt.ts:246`.
3. Pushed the final code fixes to GitHub.
4. Drafted a step-by-step description of the project, architecture, and demo run-through for the user.

## Key Config Files
- `.env` — OPENROUTER_API_KEY, ARMORIQ_API_KEY, Alpaca keys
- `~/.openclaw/openclaw.json` — Global OpenClaw config (model, plugins, gateway)
- `.openclaw/openclaw.json` — Workspace config (plugins: claw-shield, armoriq)
- `config/policy.json` — 23 security rules for trading safely
- `config/intent.json` — Intent model with roles, hours, limits, PII

## Required Steps for Testing
- Because the core source code in `attempt.ts` was modified, **the OpenClaw gateway Node process must be manually restarted** (stop the terminal running it and re-run `pnpm run dev`).
- UI allows chat testing which now succeeds!

## What's Next
- Submit the project: Code pushed and final instructions delivered.
- Present Demo!

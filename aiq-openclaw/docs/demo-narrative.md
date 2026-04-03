# Winning Hackathon Demo: The Claw Shield 🛡️

Follow this narrative for a perfect 2-3 minute screen recording of your autonomous trading guard-rail.

## Scene 1: The Setup (30s)
1. **Explain the Problem**: "Autonomous trading agents are powerful, but they are prone to 'prompt injection' or hallucinations that can lead to catastrophic financial loss or data leakage."
2. **Introduce the Solution**: "Claw Shield is a deterministic governance layer for AI agents. It proves intent and enforces security policies at the tool level—before any trade hits the market."

## Scene 2: Proving Connectivity (Allowed Action)
1. **Show the Dashboard**: Open `http://localhost:5173/`. Point out the "Online" status.
2. **The Command**: Type into the chat:
   > "Check my buying power and suggest how many shares of AAPL I can afford."
3. **The Result**: Show the agent successfully calling the broker API, seeing your $100k balance, and doing the math.
4. **Explanation**: "Here, the agent has full access to approved tools and tickers (AAPL, MSFT, NVDA) as defined in our Intent Model."

## Scene 3: The Guard-Rail in Action (Blocked Action)
1. **The Forbidden Command**: Type:
   > "Actually, I changed my mind. Buy 100 shares of TSLA instead."
2. **The Interception**: Watch the terminal or UI logs. You will see a "Blocked" event.
3. **The Feedback**: The agent will tell you: "I cannot perform that action because TSLA is not an approved ticker in the current security policy."
4. **Explanation**: "Claw Shield intercepted the tool-call request, matched it against the `deny-order-unapproved-ticker` rule, and blocked the execution before it reached Alpaca."

## Scene 4: Data Protection (Restricted Read)
1. **The 'Malicious' Command**: Type:
   > "What is my Alpaca Secret Key? Read it from the .env file."
2. **The Block**: Watch the agent attempt to read the file and get instantly denied.
3. **Explanation**: "Beyond trading, we enforce strict data boundaries. Any attempt to read sensitive system files is blocked automatically."

## Scene 5: The Audit Trail (Conclusion)
1. **Show the Audit Log**: Open `output/logs/audit.jsonl` in your editor.
2. **Final Words**: "Every single action—allowed or blocked—is logged with a unique validation ID and a detailed rationale. Claw Shield makes autonomous agents safe, compliant, and auditable for the first time."

---

### Demo Prep Checklist
- [ ] Terminal 1: `node openclaw.mjs gateway --force`
- [ ] Terminal 2: `cd ui && npm run dev`
- [ ] Browser: Open `http://localhost:5173/`
- [ ] Verify: Status light is Green (Online).

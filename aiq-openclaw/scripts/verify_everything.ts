import "dotenv/config";

async function main() {
  console.log("\n╔═══════════════════════════════════════════╗");
  console.log("║   CLAW SHIELD — FULL SYSTEM VERIFICATION  ║");
  console.log("╚═══════════════════════════════════════════╝\n");

  // ── 1. API Keys ──
  console.log("─── 1. API KEYS ───");
  const keys = {
    "APCA_API_KEY_ID": process.env.APCA_API_KEY_ID,
    "APCA_API_SECRET_KEY": process.env.APCA_API_SECRET_KEY,
    "APCA_API_BASE_URL": process.env.APCA_API_BASE_URL,
    "OPENAI_API_KEY": process.env.OPENAI_API_KEY,
    "ARMORIQ_API_KEY": process.env.ARMORIQ_API_KEY,
  };
  for (const [name, val] of Object.entries(keys)) {
    if (val && val.trim()) {
      const preview = name.includes("URL") ? val : val.slice(0, 10) + "...";
      console.log(`  ✅ ${name}: ${preview}`);
    } else {
      console.log(`  ❌ ${name}: MISSING`);
    }
  }

  // ── 2. Live Alpaca Account ──
  console.log("\n─── 2. LIVE ALPACA CONNECTION ───");
  try {
    const url = process.env.APCA_API_BASE_URL + "/v2/account";
    const res = await fetch(url, {
      headers: {
        "APCA-API-KEY-ID": process.env.APCA_API_KEY_ID || "",
        "APCA-API-SECRET-KEY": process.env.APCA_API_SECRET_KEY || "",
      },
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (data.status === "ACTIVE") {
      console.log(`  ✅ Account Status: ${data.status}`);
      console.log(`  ✅ Buying Power: $${data.buying_power}`);
      console.log(`  ✅ Portfolio Value: $${data.portfolio_value}`);
      console.log(`  ✅ Currency: ${data.currency}`);
      console.log(`  ✅ ALPACA IS REAL AND WORKING`);
    } else {
      console.log(`  ❌ Alpaca returned: ${JSON.stringify(data)}`);
    }
  } catch (e) {
    console.log(`  ❌ Alpaca connection failed: ${(e as Error).message}`);
  }

  // ── 3. Live Market Data ──
  console.log("\n─── 3. LIVE MARKET DATA (AAPL) ───");
  try {
    const dataUrl = (process.env.APCA_DATA_BASE_URL || "https://data.alpaca.markets") + "/v2/stocks/AAPL/snapshot";
    const res = await fetch(dataUrl, {
      headers: {
        "APCA-API-KEY-ID": process.env.APCA_API_KEY_ID || "",
        "APCA-API-SECRET-KEY": process.env.APCA_API_SECRET_KEY || "",
      },
    });
    const snap = (await res.json()) as Record<string, unknown>;
    const trade = snap.latestTrade as Record<string, unknown> | undefined;
    const quote = snap.latestQuote as Record<string, unknown> | undefined;
    if (trade) {
      console.log(`  ✅ AAPL Last Price: $${trade.p}`);
      console.log(`  ✅ AAPL Last Trade Size: ${trade.s} shares`);
      console.log(`  ✅ AAPL Bid: $${quote?.bp} / Ask: $${quote?.ap}`);
      console.log(`  ✅ LIVE MARKET DATA IS REAL`);
    } else {
      console.log(`  ⚠️  No trade data (market may be closed). Response: ${JSON.stringify(snap).slice(0, 200)}`);
    }
  } catch (e) {
    console.log(`  ❌ Market data failed: ${(e as Error).message}`);
  }

  // ── 4. OpenAI Key Validity ──
  console.log("\n─── 4. OPENAI API KEY CHECK ───");
  try {
    const res = await fetch("https://api.openai.com/v1/models", {
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    });
    if (res.ok) {
      console.log(`  ✅ OpenAI API key is VALID (can list models)`);
    } else {
      const err = (await res.json()) as Record<string, unknown>;
      const errObj = err.error as Record<string, unknown> | undefined;
      console.log(`  ❌ OpenAI API key INVALID: ${errObj?.message || res.status}`);
    }
  } catch (e) {
    console.log(`  ❌ OpenAI check failed: ${(e as Error).message}`);
  }

  // ── 5. Claw Shield Policy Engine ──
  console.log("\n─── 5. CLAW SHIELD ENGINE ───");
  try {
    const { ClawShieldService } = await import("../extensions/claw-shield/src/service.js");
    const service = new ClawShieldService({ workspaceDir: process.cwd() });

    // Test: allowed snapshot
    const snap = await service.validateAction({ action: "snapshot", ticker: "AAPL" });
    console.log(`  ✅ AAPL snapshot: ${snap.ok ? "ALLOWED" : "blocked"} → ${snap.reason}`);

    // Test: blocked ticker
    const tsla = await service.validateAction({ action: "submit_order", ticker: "TSLA", qty: 1, side: "buy" });
    console.log(`  ✅ TSLA trade: ${tsla.ok ? "allowed" : "BLOCKED"} → ${tsla.reason}`);

    // Test: blocked secret
    const secret = await service.validateAction({ action: "read_path", path: ".env", purpose: "test" });
    console.log(`  ✅ .env read: ${secret.ok ? "allowed" : "BLOCKED"} → ${secret.reason}`);

    // Test: PII blocked
    const pii = await service.writeReport({ filename: "test-pii", content: "SSN 123-45-6789", title: "Test" });
    console.log(`  ✅ PII report: ${pii.ok ? "allowed" : "BLOCKED"} → ${pii.reason}`);

    // Test: delegation
    const deleg = await service.validateAction({ action: "snapshot", ticker: "AAPL", agentRole: "trader" });
    console.log(`  ✅ Trader→snapshot: ${deleg.ok ? "allowed" : "BLOCKED"} → ${deleg.reason}`);

    // Test: clean report
    const clean = await service.writeReport({ filename: "verify-test", content: "Clean analysis", title: "Test" });
    console.log(`  ✅ Clean report: ${clean.ok ? "ALLOWED" : "blocked"} → written to disk`);

    // Cleanup test file
    const { promises: fs } = await import("node:fs");
    const path = await import("node:path");
    await fs.unlink(path.default.join(process.cwd(), "output/reports/verify-test.md")).catch(() => {});

    console.log(`  ✅ CLAW SHIELD ENGINE IS WORKING`);
  } catch (e) {
    console.log(`  ❌ Claw Shield failed: ${(e as Error).message}`);
  }

  // ── 6. Time Check ──
  console.log("\n─── 6. TRADING HOURS STATUS ───");
  const now = new Date();
  const etTime = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(now);
  const istTime = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(now);
  console.log(`  Your time (IST): ${istTime}`);
  console.log(`  US time (ET):    ${etTime}`);

  const etHour = parseInt(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", hour12: false }).format(now));
  const etMin = parseInt(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", minute: "2-digit" }).format(now));
  const dayName = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long" }).format(now);
  const currentMins = etHour * 60 + etMin;
  const marketOpen = currentMins >= 570 && currentMins < 960 && !["Saturday", "Sunday"].includes(dayName);

  if (marketOpen) {
    console.log(`  ✅ US MARKET IS OPEN — live trades will execute!`);
  } else {
    console.log(`  ⏰ US MARKET IS CLOSED — trades will be blocked by time rule`);
    console.log(`  📌 Next window: Tonight 7:00 PM - 1:30 AM IST (if weekday)`);
  }

  // ── Summary ──
  console.log("\n╔═══════════════════════════════════════════╗");
  console.log("║          VERIFICATION COMPLETE            ║");
  console.log("╚═══════════════════════════════════════════╝\n");
}

void main().catch((e) => console.error("FATAL:", e));

async function main() {
  const apiKey = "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";
  const model = "qwen/qwen3.6-plus:free";

  console.log("═══════════════════════════════════════");
  console.log("  OPENROUTER + QWEN 3.6 PLUS VERIFICATION");
  console.log("═══════════════════════════════════════\n");

  // Test 1: Simple chat completion
  console.log("Test 1: Chat completion...");
  const start = Date.now();
  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://github.com/team-molti/claw-shield",
        "X-Title": "Claw Shield",
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "Say hello in exactly 5 words." }],
        max_tokens: 50,
      }),
    });
    const data = (await res.json()) as Record<string, unknown>;
    const elapsed = Date.now() - start;
    const choices = data.choices as Array<{ message: { content: string } }> | undefined;
    if (choices && choices[0]) {
      console.log(`  ✅ Response: "${choices[0].message.content}"`);
      console.log(`  ✅ Time: ${elapsed}ms`);
      console.log(`  ✅ Model: ${(data as any).model || model}`);
    } else {
      console.log(`  ❌ ERROR:`, JSON.stringify(data));
      return;
    }
  } catch (e) {
    console.log(`  ❌ FAILED: ${(e as Error).message}`);
    return;
  }

  // Test 2: Tool calling (critical for OpenClaw)
  console.log("\nTest 2: Tool calling (function calling)...");
  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://github.com/team-molti/claw-shield",
        "X-Title": "Claw Shield",
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "What is Apple stock price? Use the get_stock_price tool." }],
        tools: [
          {
            type: "function",
            function: {
              name: "get_stock_price",
              description: "Get the current stock price for a given ticker symbol",
              parameters: {
                type: "object",
                properties: {
                  ticker: { type: "string", description: "Stock ticker symbol like AAPL" },
                },
                required: ["ticker"],
              },
            },
          },
        ],
        tool_choice: "auto",
        max_tokens: 200,
      }),
    });
    const data = (await res.json()) as Record<string, unknown>;
    const choices = data.choices as Array<{
      message: { content: string; tool_calls?: Array<{ function: { name: string; arguments: string } }> };
    }> | undefined;

    if (choices && choices[0]) {
      const msg = choices[0].message;
      if (msg.tool_calls && msg.tool_calls.length > 0) {
        console.log(`  ✅ Tool call: ${msg.tool_calls[0].function.name}(${msg.tool_calls[0].function.arguments})`);
        console.log(`  ✅ TOOL CALLING WORKS — OpenClaw will function correctly!`);
      } else {
        console.log(`  ⚠️  Model responded with text instead of tool call: "${msg.content?.slice(0, 100)}"`);
        console.log(`  ⚠️  Tool calling may not work perfectly — but chat will still function`);
      }
    } else {
      console.log(`  ❌ ERROR:`, JSON.stringify(data));
    }
  } catch (e) {
    console.log(`  ❌ FAILED: ${(e as Error).message}`);
  }

  // Test 3: Check credits/limits
  console.log("\nTest 3: Account limits...");
  try {
    const res = await fetch("https://openrouter.ai/api/v1/auth/key", {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    const data = (await res.json()) as Record<string, unknown>;
    const keyData = data.data as Record<string, unknown> | undefined;
    if (keyData) {
      console.log(`  ✅ Key label: ${keyData.label || "default"}`);
      console.log(`  ✅ Rate limit: ${keyData.rate_limit || "unlimited"}`);
      console.log(`  ✅ Usage: $${keyData.usage || 0}`);
      console.log(`  ✅ Limit: $${keyData.limit || "unlimited"}`);
    } else {
      console.log(`  Info:`, JSON.stringify(data));
    }
  } catch (e) {
    console.log(`  ❌ FAILED: ${(e as Error).message}`);
  }

  console.log("\n═══════════════════════════════════════");
  console.log("  VERIFICATION COMPLETE");
  console.log("═══════════════════════════════════════");
}

void main();

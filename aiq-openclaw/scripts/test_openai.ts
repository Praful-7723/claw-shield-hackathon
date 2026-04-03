import "dotenv/config";

async function main() {
  console.log("Testing OpenAI API call...");
  const start = Date.now();
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + process.env.OPENAI_API_KEY,
      },
      body: JSON.stringify({
        model: "gpt-4o",
        messages: [{ role: "user", content: "Say hello in 5 words" }],
        max_tokens: 20,
      }),
    });
    const data = (await res.json()) as Record<string, unknown>;
    const elapsed = Date.now() - start;
    const choices = data.choices as Array<{ message: { content: string } }> | undefined;
    if (choices) {
      console.log("Response:", choices[0].message.content);
      console.log("Time:", elapsed + "ms");
      console.log("✅ OPENAI IS WORKING");
    } else {
      console.log("❌ ERROR:", JSON.stringify(data));
    }
  } catch (e) {
    console.log("❌ FAILED:", (e as Error).message);
  }
}

void main();

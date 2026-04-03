import { ClawShieldService } from "../extensions/claw-shield/src/service.js";

async function main() {
  const service = new ClawShieldService({ workspaceDir: process.cwd() });
  const live = process.argv.includes("--live");

  if (live) {
    const account = await service.account("live smoke test");
    console.log(JSON.stringify({ mode: "live", account }, null, 2));
    return;
  }

  const result = await service.offlineSmokeCheck();
  console.log(JSON.stringify({ mode: "offline", result }, null, 2));
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

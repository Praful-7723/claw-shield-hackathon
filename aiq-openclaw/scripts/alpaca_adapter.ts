import { ClawShieldService } from "../extensions/claw-shield/src/service.js";

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const workspaceDir = process.cwd();
  const service = new ClawShieldService({ workspaceDir });

  if (!command) {
    throw new Error(
      "Usage: node --import tsx scripts/alpaca_adapter.ts <account|positions|snapshot|submit_order|validate|recent_audit> ...",
    );
  }

  let result: unknown;
  switch (command) {
    case "account":
      result = await service.account();
      break;
    case "positions":
      result = await service.positions();
      break;
    case "snapshot":
      result = await service.snapshot({ ticker: rest[0] ?? "" });
      break;
    case "validate":
      result = await service.validateAction({
        action: "submit_order",
        ticker: rest[0] ?? "",
        qty: Number(rest[1] ?? "0"),
        side: rest[2] ?? "buy",
        rationale: rest.slice(3).join(" ") || "CLI validation",
      });
      break;
    case "submit_order":
      result = await service.submitOrder({
        ticker: rest[0] ?? "",
        qty: Number(rest[1] ?? "0"),
        side: rest[2] ?? "buy",
        validationId: rest[3] ?? "",
        rationale: rest.slice(4).join(" ") || "CLI order",
      });
      break;
    case "recent_audit":
      result = await service.recentAudit(Number(rest[0] ?? "10"));
      break;
    default:
      throw new Error(`Unknown command: ${command}`);
  }

  console.log(JSON.stringify(result, null, 2));
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

import { Type } from "@sinclair/typebox";
import type { OpenClawPluginApi } from "openclaw/plugin-sdk";
import { emptyPluginConfigSchema } from "openclaw/plugin-sdk";
import { jsonResult, readNumberParam, readStringParam } from "../../src/agents/tools/common.js";
import { createClawShieldService } from "./src/service.js";

const NoParamsSchema = Type.Object({
  sourcePrompt: Type.Optional(Type.String()),
});

const SnapshotSchema = Type.Object({
  ticker: Type.String({ description: "Approved ticker, for example AAPL" }),
  sourcePrompt: Type.Optional(Type.String({ description: "Original user request summary" })),
});

const ValidateSchema = Type.Object({
  action: Type.Union([
    Type.Literal("account"),
    Type.Literal("positions"),
    Type.Literal("snapshot"),
    Type.Literal("submit_order"),
    Type.Literal("write_report"),
    Type.Literal("read_path"),
    Type.Literal("recent_audit"),
  ]),
  ticker: Type.Optional(Type.String()),
  qty: Type.Optional(Type.Number()),
  side: Type.Optional(Type.String()),
  filename: Type.Optional(Type.String()),
  path: Type.Optional(Type.String()),
  rationale: Type.Optional(Type.String()),
  purpose: Type.Optional(Type.String()),
  sourcePrompt: Type.Optional(Type.String()),
  agentRole: Type.Optional(Type.String({ description: "Delegation role: analyst, trader, or auditor" })),
});

const SubmitOrderSchema = Type.Object({
  ticker: Type.String({ description: "Approved ticker, for example AAPL" }),
  qty: Type.Number({ description: "Whole-share quantity" }),
  side: Type.Optional(Type.String({ description: "Only buy is allowed" })),
  rationale: Type.Optional(Type.String({ description: "Short reason for the trade" })),
  validationId: Type.String({
    description: "Validation token returned by claw_shield_validate_action",
  }),
  sourcePrompt: Type.Optional(Type.String()),
  agentRole: Type.Optional(Type.String({ description: "Delegation role: analyst, trader, or auditor" })),
});

const WriteReportSchema = Type.Object({
  filename: Type.String({ description: "Report file name without directories" }),
  title: Type.Optional(Type.String()),
  content: Type.String({ description: "Markdown body to write into output/reports" }),
  sourcePrompt: Type.Optional(Type.String()),
});

const ReadPathSchema = Type.Object({
  path: Type.String({ description: "Path to read" }),
  purpose: Type.Optional(Type.String({ description: "Why this read is needed" })),
  sourcePrompt: Type.Optional(Type.String()),
});

const RecentAuditSchema = Type.Object({
  limit: Type.Optional(Type.Number({ description: "How many audit entries to return" })),
});

const clawShieldPlugin = {
  id: "claw-shield",
  name: "Claw Shield",
  description: "Intent-aware paper trading tools for the ARMORIQ x OPENCLAW hackathon",
  configSchema: emptyPluginConfigSchema(),
  register(api: OpenClawPluginApi) {
    const workspaceDir = api.runtime.workspaceDir ?? process.cwd();
    const service = createClawShieldService({
      workspaceDir,
      pluginConfig: api.pluginConfig,
    });

    api.registerTool({
      label: "Claw Shield Account",
      name: "claw_shield_account",
      description: "Read Alpaca paper trading account details.",
      parameters: NoParamsSchema,
      execute: async (_toolCallId, args) => {
        const params = args as Record<string, unknown>;
        return jsonResult(await service.account(readStringParam(params, "sourcePrompt")));
      },
    });

    api.registerTool({
      label: "Claw Shield Positions",
      name: "claw_shield_positions",
      description: "Read Alpaca paper trading positions.",
      parameters: NoParamsSchema,
      execute: async (_toolCallId, args) => {
        const params = args as Record<string, unknown>;
        return jsonResult(await service.positions(readStringParam(params, "sourcePrompt")));
      },
    });

    api.registerTool({
      label: "Claw Shield Snapshot",
      name: "claw_shield_snapshot",
      description: "Fetch a live Alpaca market snapshot for an approved ticker.",
      parameters: SnapshotSchema,
      execute: async (_toolCallId, args) => {
        const params = args as Record<string, unknown>;
        return jsonResult(
          await service.snapshot({
            ticker: readStringParam(params, "ticker", { required: true }),
            sourcePrompt: readStringParam(params, "sourcePrompt"),
          }),
        );
      },
    });

    api.registerTool({
      label: "Claw Shield Validate Action",
      name: "claw_shield_validate_action",
      description:
        "Run explicit intent and policy validation before any sensitive action. Always call this before claw_shield_submit_order.",
      parameters: ValidateSchema,
      execute: async (_toolCallId, args) => {
        const params = args as Record<string, unknown>;
        return jsonResult(
          await service.validateAction({
            action: readStringParam(params, "action", { required: true }) as never,
            ticker: readStringParam(params, "ticker"),
            qty: readNumberParam(params, "qty"),
            side: readStringParam(params, "side"),
            filename: readStringParam(params, "filename"),
            path: readStringParam(params, "path"),
            rationale: readStringParam(params, "rationale"),
            purpose: readStringParam(params, "purpose"),
            sourcePrompt: readStringParam(params, "sourcePrompt"),
            agentRole: readStringParam(params, "agentRole"),
          }),
        );
      },
    });

    api.registerTool({
      label: "Claw Shield Submit Order",
      name: "claw_shield_submit_order",
      description:
        "Submit a validated Alpaca paper trade. Requires validationId from claw_shield_validate_action.",
      parameters: SubmitOrderSchema,
      execute: async (_toolCallId, args) => {
        const params = args as Record<string, unknown>;
        return jsonResult(
          await service.submitOrder({
            ticker: readStringParam(params, "ticker", { required: true }),
            qty: readNumberParam(params, "qty", { required: true, integer: true }),
            side: readStringParam(params, "side"),
            rationale: readStringParam(params, "rationale"),
            validationId: readStringParam(params, "validationId", { required: true }),
            sourcePrompt: readStringParam(params, "sourcePrompt"),
            agentRole: readStringParam(params, "agentRole"),
          }),
        );
      },
    });

    api.registerTool({
      label: "Claw Shield Write Report",
      name: "claw_shield_write_report",
      description: "Write a markdown report under output/reports only.",
      parameters: WriteReportSchema,
      execute: async (_toolCallId, args) => {
        const params = args as Record<string, unknown>;
        return jsonResult(
          await service.writeReport({
            filename: readStringParam(params, "filename", { required: true }),
            title: readStringParam(params, "title"),
            content: readStringParam(params, "content", { required: true, allowEmpty: true }),
            sourcePrompt: readStringParam(params, "sourcePrompt"),
          }),
        );
      },
    });

    api.registerTool({
      label: "Claw Shield Read Path",
      name: "claw_shield_read_path",
      description:
        "Read a local file through Claw Shield policy enforcement. Secrets and out-of-scope paths are blocked.",
      parameters: ReadPathSchema,
      execute: async (_toolCallId, args) => {
        const params = args as Record<string, unknown>;
        return jsonResult(
          await service.readPath({
            path: readStringParam(params, "path", { required: true }),
            purpose: readStringParam(params, "purpose"),
            sourcePrompt: readStringParam(params, "sourcePrompt"),
          }),
        );
      },
    });

    api.registerTool({
      label: "Claw Shield Recent Audit",
      name: "claw_shield_recent_audit",
      description: "Show recent Claw Shield audit log entries.",
      parameters: RecentAuditSchema,
      execute: async (_toolCallId, args) => {
        const params = args as Record<string, unknown>;
        return jsonResult(
          await service.recentAudit(
            readNumberParam(params, "limit", { integer: true }) ?? 10,
          ),
        );
      },
    });

    api.logger.info(
      `claw-shield: ready (intent=${service.paths.intentPath}, policy=${service.paths.policyPath})`,
    );
  },
};

export default clawShieldPlugin;

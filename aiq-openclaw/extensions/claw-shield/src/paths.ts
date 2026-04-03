import path from "node:path";
import type { ClawShieldPaths } from "./model.js";

export type ClawShieldPluginConfig = {
  intentPath?: string;
  policyPath?: string;
  auditPath?: string;
  reportsDir?: string;
  validationTtlSeconds: number;
  paperTradingBaseUrl?: string;
  marketDataBaseUrl?: string;
};

export function resolvePluginConfig(
  pluginConfig: Record<string, unknown> | undefined,
): ClawShieldPluginConfig {
  const raw = pluginConfig ?? {};
  return {
    intentPath: typeof raw.intentPath === "string" ? raw.intentPath : undefined,
    policyPath: typeof raw.policyPath === "string" ? raw.policyPath : undefined,
    auditPath: typeof raw.auditPath === "string" ? raw.auditPath : undefined,
    reportsDir: typeof raw.reportsDir === "string" ? raw.reportsDir : undefined,
    validationTtlSeconds:
      typeof raw.validationTtlSeconds === "number" && Number.isFinite(raw.validationTtlSeconds)
        ? Math.max(1, Math.floor(raw.validationTtlSeconds))
        : 300,
    paperTradingBaseUrl:
      typeof raw.paperTradingBaseUrl === "string" ? raw.paperTradingBaseUrl : undefined,
    marketDataBaseUrl:
      typeof raw.marketDataBaseUrl === "string" ? raw.marketDataBaseUrl : undefined,
  };
}

export function resolveClawShieldPaths(
  workspaceDir: string,
  config: ClawShieldPluginConfig,
): ClawShieldPaths {
  return {
    workspaceDir,
    intentPath: resolveWorkspacePath(workspaceDir, config.intentPath ?? "./config/intent.json"),
    policyPath: resolveWorkspacePath(workspaceDir, config.policyPath ?? "./config/policy.json"),
    auditPath: resolveWorkspacePath(
      workspaceDir,
      config.auditPath ?? "./output/logs/audit.jsonl",
    ),
    reportsDir: resolveWorkspacePath(workspaceDir, config.reportsDir ?? "./output/reports"),
  };
}

export function resolveWorkspacePath(workspaceDir: string, inputPath: string): string {
  if (path.isAbsolute(inputPath)) {
    return path.normalize(inputPath);
  }
  return path.normalize(path.resolve(workspaceDir, inputPath));
}

export function isPathInside(root: string, candidate: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

export function normalizeFileStem(input: string): string {
  const trimmed = input.trim();
  const safe = trimmed.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-");
  return safe.replace(/^-|-$/g, "") || "report";
}

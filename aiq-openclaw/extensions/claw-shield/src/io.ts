import { promises as fs } from "node:fs";
import path from "node:path";
import type { ClawShieldPaths, IntentModel, PolicyModel } from "./model.js";
import { intentModelSchema, policyModelSchema } from "./model.js";

export async function loadIntentModel(paths: ClawShieldPaths): Promise<IntentModel> {
  const raw = JSON.parse(await fs.readFile(paths.intentPath, "utf8")) as unknown;
  return intentModelSchema.parse(raw);
}

export async function loadPolicyModel(paths: ClawShieldPaths): Promise<PolicyModel> {
  const raw = JSON.parse(await fs.readFile(paths.policyPath, "utf8")) as unknown;
  return policyModelSchema.parse(raw);
}

export async function ensureParentDir(filePath: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
}

export async function ensureDir(dirPath: string): Promise<void> {
  await fs.mkdir(dirPath, { recursive: true });
}

import { promises as fs } from "node:fs";
import { ensureParentDir } from "./io.js";
import type { AuditEntry } from "./model.js";

export async function appendAuditEntry(auditPath: string, entry: AuditEntry): Promise<void> {
  await ensureParentDir(auditPath);
  await fs.appendFile(auditPath, `${JSON.stringify(entry)}\n`, "utf8");
}

export async function readAuditEntries(auditPath: string): Promise<AuditEntry[]> {
  try {
    const raw = await fs.readFile(auditPath, "utf8");
    return raw
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line) as AuditEntry);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

export async function readRecentAuditEntries(
  auditPath: string,
  limit: number,
): Promise<AuditEntry[]> {
  const entries = await readAuditEntries(auditPath);
  return entries.slice(Math.max(entries.length - limit, 0));
}

export async function computeExecutedDailyQty(
  auditPath: string,
  isoDate: string,
): Promise<number> {
  const entries = await readAuditEntries(auditPath);
  return entries.reduce((total, entry) => {
    if (entry.tool_name !== "claw_shield_submit_order") {
      return total;
    }
    if (entry.decision !== "submitted") {
      return total;
    }
    if (!entry.timestamp.startsWith(isoDate)) {
      return total;
    }
    const qty = Number(entry.request?.qty);
    return Number.isFinite(qty) ? total + qty : total;
  }, 0);
}

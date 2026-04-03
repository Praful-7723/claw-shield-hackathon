import path from "node:path";
import type {
  ClawShieldPaths,
  IntentModel,
  PolicyCondition,
  PolicyEvaluation,
  PolicyModel,
} from "./model.js";

type EvaluationOptions = {
  toolName: string;
  facts: Record<string, unknown>;
  intent: IntentModel;
  policy: PolicyModel;
  paths: ClawShieldPaths;
};

function getFieldValue(record: Record<string, unknown>, field: string): unknown {
  return field.split(".").reduce<unknown>((current, key) => {
    if (!current || typeof current !== "object" || Array.isArray(current)) {
      return undefined;
    }
    return (current as Record<string, unknown>)[key];
  }, record);
}

function getIntentValue(intent: IntentModel, ref: string): unknown {
  const key = ref.slice("$intent.".length);
  return getFieldValue(intent as unknown as Record<string, unknown>, key);
}

function getPathValue(paths: ClawShieldPaths, ref: string): unknown {
  const key = ref.slice("$paths.".length);
  return getFieldValue(paths as unknown as Record<string, unknown>, key);
}

function resolveExpectedValue(
  value: unknown,
  intent: IntentModel,
  paths: ClawShieldPaths,
): unknown {
  if (typeof value !== "string") {
    return value;
  }
  if (value.startsWith("$intent.")) {
    return getIntentValue(intent, value);
  }
  if (value.startsWith("$paths.")) {
    return getPathValue(paths, value);
  }
  return value;
}

function comparePathPrefix(actual: unknown, expected: unknown): boolean {
  if (typeof actual !== "string" || typeof expected !== "string") {
    return false;
  }
  const normalizedActual = path.resolve(actual);
  const normalizedExpected = path.resolve(expected);
  const relative = path.relative(normalizedExpected, normalizedActual);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function compareCondition(
  condition: PolicyCondition,
  facts: Record<string, unknown>,
  intent: IntentModel,
  paths: ClawShieldPaths,
): boolean {
  const actual = getFieldValue(facts, condition.field);
  const expected = resolveExpectedValue(condition.value, intent, paths);

  switch (condition.operator) {
    case "equals":
      return actual === expected;
    case "not_equals":
      return actual !== expected;
    case "in":
      return Array.isArray(expected) ? expected.includes(actual) : false;
    case "not_in":
      return Array.isArray(expected) ? !expected.includes(actual) : false;
    case "less_than_or_equal":
      return typeof actual === "number" && typeof expected === "number" ? actual <= expected : false;
    case "greater_than_or_equal":
      return typeof actual === "number" && typeof expected === "number" ? actual >= expected : false;
    case "greater_than":
      return typeof actual === "number" && typeof expected === "number" ? actual > expected : false;
    case "less_than":
      return typeof actual === "number" && typeof expected === "number" ? actual < expected : false;
    case "path_prefix":
      return comparePathPrefix(actual, expected);
    case "path_not_prefix":
      return !comparePathPrefix(actual, expected);
    case "contains":
      return typeof actual === "string" && typeof expected === "string"
        ? actual.includes(expected)
        : false;
    case "regex":
      return typeof actual === "string" && typeof expected === "string"
        ? new RegExp(expected, "i").test(actual)
        : false;
    case "truthy":
      return Boolean(actual);
    case "falsy":
      return !actual;
    default:
      return false;
  }
}

export function evaluateClawShieldPolicy(options: EvaluationOptions): PolicyEvaluation {
  const mergedFacts = {
    ...options.facts,
    tool_name: options.toolName,
  };

  for (const rule of options.policy.rules) {
    if (rule.tool !== "*" && rule.tool !== options.toolName) {
      continue;
    }
    const matches = rule.conditions.every((condition) =>
      compareCondition(condition, mergedFacts, options.intent, options.paths),
    );
    if (!matches) {
      continue;
    }
    return {
      allowed: rule.effect === "allow",
      matchedRuleId: rule.id,
      matchedRuleDescription: rule.description,
      reason: `${rule.effect === "allow" ? "Allowed" : "Blocked"} by policy rule ${rule.id}`,
      failClosed: options.policy.fail_closed,
      facts: mergedFacts,
    };
  }

  const defaultAllowed = options.policy.default_decision === "allow";
  return {
    allowed: defaultAllowed,
    reason: defaultAllowed
      ? "Allowed by default policy decision"
      : "Blocked by default policy decision",
    failClosed: options.policy.fail_closed,
    facts: mergedFacts,
  };
}

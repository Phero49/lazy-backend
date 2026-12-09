export const dataTypes = [
  "null",
  "string",
  "integer",
  "float",
  "boolean",
  "array<string>",
  "array<integer>",
  "array<float>",
  "array<boolean>",
  "object",
  "file",
] as const;

export const conditionDataTypes = [
  ...dataTypes.filter((type) => type !== "file"),
  "any",
] as const;

const canonicalDataTypes = new Set<string>([
  ...dataTypes,
  "any",
]);

export function normalizeDataType(type: string): string {
  const normalized = type.trim().toLowerCase();
  return canonicalDataTypes.has(normalized) ? normalized : type.trim();
}

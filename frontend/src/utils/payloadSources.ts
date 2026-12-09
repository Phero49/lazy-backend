export const payloadDataSources = [
  "body",
  "form",
  "param",
  "query",
  "header",
  "context",
] as const;

export type PayloadDataSource = (typeof payloadDataSources)[number] | "-";

export function normalizePayloadDataSource(source: string): string {
  const normalized = source.trim().toLowerCase();
  if (normalized === "others" || normalized === "injected values") {
    return "context";
  }
  return normalized;
}

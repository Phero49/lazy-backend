import { Ref } from "vue";

export function mapLabel(category: string, data: any): string {
  switch (category) {
    case "database": {
      const profile = data && typeof data === "object"
        ? ("DB_HOST" in data || "DB_NAME" in data
            ? data
            : Object.values(data)[0])
        : null;
      if (!profile || typeof profile !== "object") return "";
      const settings = profile as Record<string, unknown>;
      const value = (...names: string[]) => {
        const key = Object.keys(settings).find((candidate) =>
          names.includes(candidate.toUpperCase()),
        );
        return key ? String(settings[key] ?? "") : "";
      };
      return `${value("DB_HOST", "HOST")}@${value("DB_NAME", "DATABASE", "NAME")}`;
    }
    case "ssh":
      return "bi-terminal-fill";
    case "apiKeys": {
      const profile = data && typeof data === "object" ? Object.values(data)[0] : null;
      return profile && typeof profile === "object" ? Object.keys(profile)[0] ?? "" : "";
    }
    default:
      return "bi-gear";
  }
}

export const defaultCondition = {
  data: [],
  type: "if",
  disableCondition: true,
};

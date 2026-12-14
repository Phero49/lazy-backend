//not sure why this is named client

import { Notify } from "quasar";
import { useAppContextStore } from "~/store/appContext";
import { GetProjectEnv } from "../../bindings/lazy-backend/services/projectsservice";
import { DatabaseAttribute } from "..";

const appStore = useAppContextStore();
const buildURl = (path: string, port?: string) => {
  return `http://localhost:${port}${path}`;
};

export function importDatabaseSchema() {}

export function exportDatabaseSchema() {}

type MariaDbEndpoint =
  | "test-connection"
  | "create-database"
  | "rename-database"
  | "compile"
  | "db-write";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizedEnvKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function mapDatabaseEnv(
  config: unknown,
  databaseNameOverride?: string,
): Record<string, string> {
  if (!isRecord(config)) {
    throw new Error("No database configuration is saved for this project.");
  }

  const setting = (...names: string[]) => {
    const acceptedNames = new Set(names.map(normalizedEnvKey));
    const key = Object.keys(config).find((candidate) =>
      acceptedNames.has(normalizedEnvKey(candidate)),
    );
    return key ? config[key] : undefined;
  };
  const asString = (value: unknown) =>
    typeof value === "string" || typeof value === "number" ? String(value) : "";
  const values: Record<string, string> = {
    DB_HOST: asString(setting("DB_HOST", "HOST")),
    DB_PORT: asString(setting("DB_PORT", "PORT")),
    DB_USER: asString(setting("DB_USER", "USER")),
    DB_PASSWORD: asString(setting("DB_PASSWORD", "PASSWORD")),
    DB_NAME: databaseNameOverride ?? asString(setting("DB_NAME", "DATABASE", "NAME")),
    DB_SSLMODE: asString(setting("DB_SSLMODE", "SSL")),
    DB_TIMEOUT: asString(setting("DB_TIMEOUT", "TIMEOUT")),
  };
  const missing = ["DB_HOST", "DB_PORT", "DB_USER", "DB_NAME"].filter(
    (key) => !values[key].trim(),
  );
  if (missing.length) {
    throw new Error(`The saved database configuration is missing ${missing.join(", ")}.`);
  }
  return values;
}

export async function getProjectDatabaseEnv(
  projectName: string,
  databaseNameOverride?: string,
): Promise<Record<string, string>> {
  const projectEnv = await GetProjectEnv(projectName);
  return mapDatabaseEnv(projectEnv?.database, databaseNameOverride);
}
export async function postToDatabasePlugin<T>(
  endpointName: MariaDbEndpoint,
  body: unknown,
): Promise<{ data: T; code: number }> {
  const store = useAppContextStore();
  const plugin = store.activePlugins.database;
  if (!plugin) throw new Error("No database plugin is active.");
  if (!store.runningPluginNames.includes(plugin.name)) {
    throw new Error(`Database plugin "${plugin.name}" is not running.`);
  }
  const endpoint = plugin.plugin["end-points"][endpointName];
  if (!endpoint) {
    throw new Error(`Database plugin "${plugin.name}" does not declare ${endpointName}.`);
  }
  const route = endpoint.route || endpoint.url;
  if (!route) throw new Error(`Database plugin "${plugin.name}" has no route for ${endpointName}.`);
  const method = (endpoint.method || "POST").toUpperCase();
  if (method !== "POST") {
    throw new Error(`${endpointName} must use POST; plugin declares ${method}.`);
  }
  const port = plugin.port;
  if (!port || !/^\d+$/.test(port)) {
    throw new Error(`Database plugin "${plugin.name}" has no valid server port.`);
  }

  const response = await fetch(buildURl(route, port), {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const responseText = await response.text();
  let responseBody: unknown;
  try {
    responseBody = responseText ? JSON.parse(responseText) : null;
  } catch {
    responseBody = responseText;
  }
  if (!response.ok) {
    const message =
      isRecord(responseBody) && typeof responseBody.error === "string"
        ? responseBody.error
        : responseText || `${response.status} ${response.statusText}`;
    throw new Error(message);
  }
  return { data: responseBody as T, code: response.status };
}
export async function importDatabaseColumnAttributes(): Promise<DatabaseAttribute[]> {
  const attributesEndPoints = 
    appStore.activePlugins.database?.plugin["end-points"].attributes;
  
  if (attributesEndPoints?.method.toUpperCase() === "GET") {
    try {
      const response = await fetch(
        buildURl(
          attributesEndPoints.route,
          appStore.activePlugins.database?.port,
        ),
      );
      
      if (!response.ok) {
        const errorMessage = `Failed to get attributes: ${response.status} ${response.statusText}`;
        Notify.create({
          message: errorMessage,
          type: "error"
        });
        throw new Error(errorMessage);
      }
      
      const data: DatabaseAttribute[] = await response.json();
      
      // Optional: Validate the response data
      if (!Array.isArray(data)) {
        throw new Error("Invalid response format: expected array");
      }
      
      return data;
      
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error occurred";
      Notify.create({
        message: `Failed to import database attributes: ${errorMessage}`,
        type: "error"
      });
      throw error;
    }
  } else {
    const errorMessage = `Unexpected HTTP method: ${attributesEndPoints?.method || 'undefined'}. Expected GET`;
    Notify.create({
      message: errorMessage,
      type: "error"
    });
    throw new Error(errorMessage);
  }
}
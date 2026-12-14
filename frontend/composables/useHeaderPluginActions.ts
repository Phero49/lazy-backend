import { ref, toRef } from "vue";
import { useQuasar } from "quasar";
import { LoadLocalPlugin } from "#/bindings/lazy-backend/services/pluginservice";
import {
  GetProjectEnv,
  GetProjectOutputPath,
  OpenCompiledProject,
} from "#/bindings/lazy-backend/services/projectsservice";
import {
  getProjectDatabaseEnv,
  postToDatabasePlugin,
} from "~/client/database";
import { useAppContextStore } from "~/store/appContext";
import type { EndPointList, Routes } from "~/store/appContext";
import {
  normalizeEndpointForCompilation,
  normalizeEndpointsForCompilation,
} from "~/composable/EndpointBulder";
import { EnvTypes } from "~/index";

interface PluginEnvField {
  key: string;
  label: string;
  description: string;
  required: boolean;
  secret?: boolean;
  default?: string;
}

class PluginRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly responseBody: unknown,
  ) {
    super(message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Provides header actions for project settings, plugin management, and compilation.
 */
export function useHeaderPluginActions() {
  const $q = useQuasar();
  const store = useAppContextStore();
  const showEnvEditor = ref(false);
  const showDependenciesDialog = ref(false);
  const showPluginManager = ref(false);
  const showProjectLogs = toRef(store, "showProjectLogs");
  const projectStatus = toRef(store, "projectStatus");
  const projectLogOutput = toRef(store, "projectLogOutput");
  const activeEnvType = ref<EnvTypes | null>(null);
  const compiling = ref(false);
  const showCompiledDatabaseSql = ref(false);
  const compiledDatabaseSql = ref("");
  const compiledDatabaseResult = ref<Record<string, unknown> | null>(null);
  const compiledDatabasePlugin = ref<{ name: string; port: string } | null>(null);
  const writingDatabaseSchema = ref(false);
  const databaseSchemaWritten = ref(false);
  const projectAction = ref<
    "scaffold" | "compile" | "start" | "write-keys" | "update-env" | "collect-env" | null
  >(null);
  const openingCompiledProject = ref(false);
  const showRequiredEnvDialog = ref(false);
  const requiredEnvDialogMode = ref<"configure" | "start" | "update">("configure");
  const requiredEnvFields = ref<PluginEnvField[]>([]);
  const requiredEnvValues = ref<Record<string, string>>({});
  const savingRequiredEnv = ref(false);
  const resumeStartAfterEnvSave = ref(false);

  /** Opens the environment editor for the selected configuration type. */
  function createEnvConfig(type: typeof activeEnvType.value) {
    if (!store.currentProject) {
      $q.notify({ type: "negative", message: "Open a project before adding environment configs." });
      return;
    }
    activeEnvType.value = type;
    showEnvEditor.value = true;
  }

  /** Opens dependency management when a project is active. */
  function openDependenciesDialog() {
    if (!store.currentProject) {
      $q.notify({ type: "negative", message: "Open a project before managing dependencies." });
      return;
    }
    showDependenciesDialog.value = true;
  }

  /** Resolves the API route selected by the tab's stored tree indexes. */
  function getCurrentApiRoute(tabPath: string): Routes | null {
    const levels = store.tabState[tabPath]?.levels as number[] | undefined;
    if (!levels?.length) return null;

    let children: Array<Routes | EndPointList> = store.apiSchema;
    for (let depth = 0; depth < levels.length; depth += 1) {
      const current = children[levels[depth]];
      if (!current) return null;
      if (depth === levels.length - 1) {
        return "children" in current ? null : current;
      }
      if (!("children" in current)) return null;
      children = current.children;
    }
    return null;
  }

  /** Builds a local plugin URL after validating its port and manifest route. */
  function endpointUrl(port: string, route: string): string {
    if (!port || !/^\d+$/.test(port)) {
      throw new Error("The plugin has not registered a valid server port.");
    }
    if (!route) {
      throw new Error("The plugin manifest does not define a compile endpoint.");
    }
    return `http://localhost:${port}${route.startsWith("/") ? route : `/${route}`}`;
  }

  /** Sends a JSON POST to a plugin manifest endpoint and reports HTTP failures. */
  async function postToPlugin(
    plugin: { name: string; port: string },
    endpoint: { method?: string; route?: string; url?: string } | undefined,
    body: unknown,
    actionLabel: string,
  ) {
    if (!endpoint) {
      throw new Error(`Plugin "${plugin.name}" does not declare the ${actionLabel} endpoint.`);
    }
    const route = endpoint.route || endpoint.url;
    if (!route) {
      throw new Error(`Plugin "${plugin.name}" does not define a route for ${actionLabel}.`);
    }
    const method = (endpoint.method || "POST").toUpperCase();
    if (method !== "POST") {
      throw new Error(`${actionLabel} endpoint must use POST; plugin declares ${method}.`);
    }

    const response = await fetch(endpointUrl(plugin.port, route), {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const detail = await response.text();
      let responseBody: unknown = detail;
      try {
        responseBody = detail ? JSON.parse(detail) : null;
      } catch {
        responseBody = detail;
      }
      const responseMessage =
        responseBody &&
        typeof responseBody === "object" &&
        "error" in responseBody &&
        typeof responseBody.error === "string"
          ? responseBody.error
          : detail;
      throw new PluginRequestError(
        `Plugin "${plugin.name}" ${actionLabel} failed (${response.status} ${response.statusText})${responseMessage ? `: ${responseMessage}` : ""}`,
        response.status,
        responseBody,
      );
    }
    return response;
  }

  /** Sends a JSON POST to a plugin endpoint that returns server-sent events. */
  async function postToPluginStream(
    plugin: { name: string; port: string },
    endpoint: { method?: string; route?: string; url?: string } | undefined,
    body: unknown,
    actionLabel: string,
    onOutput: (line: string) => void,
    onRuntimeFailure: (message: string) => void,
    onRuntimeStop: () => void,
  ): Promise<unknown> {
    if (!endpoint) {
      throw new Error(`Plugin "${plugin.name}" does not declare the ${actionLabel} endpoint.`);
    }
    const route = endpoint.route || endpoint.url;
    if (!route) {
      throw new Error(`Plugin "${plugin.name}" does not define a route for ${actionLabel}.`);
    }
    const method = (endpoint.method || "POST").toUpperCase();
    if (method !== "POST") {
      throw new Error(`${actionLabel} endpoint must use POST; plugin declares ${method}.`);
    }

    const response = await fetch(endpointUrl(plugin.port, route), {
      method,
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const detail = await response.text();
      let responseBody: unknown = detail;
      try {
        responseBody = detail ? JSON.parse(detail) : null;
      } catch {
        responseBody = detail;
      }
      const responseMessage =
        responseBody &&
        typeof responseBody === "object" &&
        "error" in responseBody &&
        typeof responseBody.error === "string"
          ? responseBody.error
          : detail;
      throw new PluginRequestError(
        `Plugin "${plugin.name}" ${actionLabel} failed (${response.status} ${response.statusText})${responseMessage ? `: ${responseMessage}` : ""}`,
        response.status,
        responseBody,
      );
    }
    if (!response.body) {
      throw new Error(`Plugin "${plugin.name}" did not provide a readable ${actionLabel} stream.`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let completed = false;
    let resolveCompletion!: (value: unknown) => void;
    let rejectCompletion!: (reason: Error) => void;
    const completion = new Promise<unknown>((resolve, reject) => {
      resolveCompletion = resolve;
      rejectCompletion = reject;
    });
    const dispatchFrame = (frame: string) => {
      let event = "message";
      const data: string[] = [];
      for (const line of frame.replace(/\r/g, "").split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
      }
      if (data.length === 0) return;
      let payload: unknown;
      try {
        payload = JSON.parse(data.join("\n"));
      } catch (error) {
        throw new Error(`Plugin "${plugin.name}" sent invalid ${actionLabel} stream data: ${String(error)}`);
      }
      console.info("[project stream event]", { plugin: plugin.name, event, payload });
      if (event === "status" && payload && typeof payload === "object") {
        const stage = "stage" in payload && typeof payload.stage === "string" ? payload.stage : "status";
        const message = "message" in payload && typeof payload.message === "string" ? payload.message : "";
        onOutput(`[${stage}] ${message}\n`);
        if (stage === "running") projectStatus.value = "running";
        if (stage === "exit") onRuntimeStop();
      } else if (event === "log" && payload && typeof payload === "object") {
        const stage = "stage" in payload && typeof payload.stage === "string" ? payload.stage : "output";
        const output = "output" in payload && typeof payload.output === "string" ? payload.output : "";
        onOutput(`[${stage}] ${output}`);
      } else if (event === "complete") {
        completed = true;
        if (
          payload &&
          typeof payload === "object" &&
          "url" in payload &&
          typeof payload.url === "string"
        ) {
          projectStatus.value =
            "status" in payload && payload.status === "starting" ? "starting" : "running";
        }
        resolveCompletion(payload);
      } else if (event === "error") {
        const message =
          payload &&
          typeof payload === "object" &&
          "error" in payload &&
          typeof payload.error === "string"
            ? payload.error
            : "The plugin reported an unspecified error.";
        if (completed) {
          onOutput(`[runtime error] ${message}\n`);
          onRuntimeFailure(message);
        } else {
          rejectCompletion(new Error(`Plugin "${plugin.name}" ${actionLabel} failed: ${message}`));
        }
      }
    };

    void (async () => {
      try {
        while (true) {
          const { done, value } = await reader.read();
          buffer = `${buffer}${decoder.decode(value, { stream: !done })}`.replace(/\r\n/g, "\n");
          let separator = buffer.indexOf("\n\n");
          while (separator !== -1) {
            dispatchFrame(buffer.slice(0, separator));
            buffer = buffer.slice(separator + 2);
            separator = buffer.indexOf("\n\n");
          }
          if (done) break;
        }
        if (buffer.trim()) dispatchFrame(buffer);
        if (!completed) {
          rejectCompletion(new Error(`Plugin "${plugin.name}" ended the ${actionLabel} stream without a completion event.`));
        } else {
          onOutput("[runtime] Output stream ended.\n");
        }
      } catch (error) {
        if (!completed) {
          rejectCompletion(error instanceof Error ? error : new Error(String(error)));
        } else {
          onOutput(`[runtime stream error] ${String(error)}\n`);
        }
      } finally {
        reader.releaseLock();
      }
    })();
    return completion;
  }

  /** Compiles the database schema or API endpoint shown in the active tab. */
  async function compileActiveTab() {
    if (compiling.value || projectAction.value || showCompiledDatabaseSql.value) return;
    const activeTab = store.activeTab;
    if (!activeTab) {
      $q.notify({ type: "warning", message: "There is no active tab to compile." });
      return;
    }

    if (store.activeLeftPanel !== "tables" && store.activeLeftPanel !== "api") {
      $q.dialog({
        title: "Choose a compile target",
        message: "Select either the Database Tables or API Endpoints tab before compiling.",
        dark: true,
        ok: { label: "OK", color: "primary" },
      });
      return;
    }

    const isDatabaseTarget = store.activeLeftPanel === "tables";
    const expectedTabPrefix = isDatabaseTarget ? "/database/schema/" : "/api/";
    if (!activeTab.path.startsWith(expectedTabPrefix)) {
    //error on empty tab
      $q.dialog({
        title: "No active compile target",
        message: isDatabaseTarget
          ? "Open a database table tab before compiling the database structure."
          : "Open an API endpoint tab before compiling the endpoint.",
        dark: true,
        ok: { label: "OK", color: "primary" },
      });
      return;
    }

    const plugin = isDatabaseTarget ? store.activePlugins.database : store.activePlugins.api;
    const targetLabel = isDatabaseTarget ? "database" : "API";
   //if no plugin is running 
    if (!plugin || !store.runningPluginNames.includes(plugin.name)) {
      $q.dialog({
        title: `No ${targetLabel} plugin running`,
        message: `Start an active ${targetLabel} plugin before compiling this target.`,
        dark: true,
        ok: { label: "OK", color: "primary" },
      });
      return;
    }

    compiling.value = true;
    try {
      if (isDatabaseTarget) {
        const match = activeTab.path.match(/^\/database\/schema\/([^/]+)\//);
        if (!match) throw new Error("Could not determine the database for the active tab.");
        let databaseName = match[1];
        try {
          databaseName = decodeURIComponent(databaseName);
        } catch {
          throw new Error("The active database tab has an invalid database name.");
        }
        const schema = store.databaseSchemas[databaseName];
        if (!schema) throw new Error(`Database schema "${databaseName}" was not found.`);
        const projectName = store.currentProject;
        if (!projectName) throw new Error("Open a project before compiling a database schema.");

        const databaseEnv = await getProjectDatabaseEnv(projectName, databaseName);
       //b4 processing the schema, check if the database is active on the server
        const {data:connection,code} = await postToDatabasePlugin("test-connection", { databaseEnv });
        if (code != 200) {
          throw new Error(
            `Database "${databaseName}" does not exist on the server. Set its name again and enable "Create database on server" before compiling.`,
          );
        }

        const {code:code2,data:compiledSchema} = await postToDatabasePlugin<string>("compile", schema);
        if (code != 200) {
          throw new Error("The database plugin returned invalid compiled SQL.");
        }
        console.log(compiledSchema)

        compiledDatabaseSql.value = compiledSchema
        compiledDatabaseResult.value = compiledSchema;
        compiledDatabasePlugin.value = { name: plugin.name, port: plugin.port };
        databaseSchemaWritten.value = false;
        showCompiledDatabaseSql.value = true;
      } else {
        const route = getCurrentApiRoute(activeTab.path);
        if (!route) throw new Error("Could not load the API endpoint from the active tab.");
        const projectName = store.currentProject;
        if (!projectName) throw new Error("Open a project before compiling an API endpoint.");
        const projectFolder = await GetProjectOutputPath(projectName);
        if (!projectFolder.trim()) {
          throw new Error(`Project "${projectName}" has no compiled project destination.`);
        }
        await postToPlugin(
          plugin,
          plugin.plugin["end-points"]["compile-end-point"],
          {
            ...normalizeEndpointForCompilation(route),
            projectFolder,
            projectName,
          },
          "endpoint compile",
        );
      }
      if (!isDatabaseTarget) {
        $q.notify({ type: "positive", message: `${targetLabel} structure compiled successfully.` });
      }
    } catch (error) {
      console.log(error)
      $q.notify({ type: "negative", message: `Could not compile ${targetLabel} structure: ${String(error)}` });
    } finally {
      compiling.value = false;
    }
  }

  function closeCompiledDatabaseSql() {
    showCompiledDatabaseSql.value = false;
    compiledDatabaseSql.value = "";
    compiledDatabaseResult.value = null;
    compiledDatabasePlugin.value = null;
    databaseSchemaWritten.value = false;
  }

  async function writeCompiledDatabaseSchema() {
    if (writingDatabaseSchema.value || databaseSchemaWritten.value) return;
    const compiledSchema = compiledDatabaseResult.value;
    const compiledPlugin = compiledDatabasePlugin.value;
    if (!compiledSchema || !compiledPlugin) {
      $q.notify({ type: "negative", message: "There is no compiled database schema to write." });
      return;
    }
    const activePlugin = store.activePlugins.database;
    if (
      !activePlugin ||
      activePlugin.name !== compiledPlugin.name ||
      activePlugin.port !== compiledPlugin.port
    ) {
      $q.notify({
        type: "negative",
        message: "The database plugin changed after compilation. Compile again before writing.",
      });
      return;
    }

    writingDatabaseSchema.value = true;
    try {
      const result = await postToDatabasePlugin("db-write", compiledSchema);
      if (!isRecord(result) || result.success !== true) {
        throw new Error("The database plugin did not confirm writing the compiled schema.");
      }
      databaseSchemaWritten.value = true;
      $q.notify({ type: "positive", message: "Compiled database schema written successfully." });
    } catch (error) {
      $q.notify({
        type: "negative",
        message: `Could not write compiled database schema: ${String(error)}`,
      });
    } finally {
      writingDatabaseSchema.value = false;
    }
  }

  /**
   * Runs a project-level API plugin action using the active project's output folder.
   */
  async function withProjectAction(
    action: NonNullable<typeof projectAction.value>,
    endpointName: "create-project" | "compile-project" | "run-project" | "write-env" | "project-env",
    label: string,
    makeBody: (projectName: string, projectFolder: string) => unknown | Promise<unknown>,
  ): Promise<boolean> {
    if (compiling.value || projectAction.value) return false;
    if (action === "start" && (projectStatus.value === "starting" || projectStatus.value === "running")) {
      return false;
    }

    const projectName = store.currentProject;
    if (!projectName) {
      $q.notify({ type: "warning", message: "Open a project before using this action." });
      return false;
    }

    const plugin = store.activePlugins.api;
    if (!plugin || !store.runningPluginNames.includes(plugin.name)) {
      $q.notify({ type: "warning", message: "Start an active API plugin before using this action." });
      return false;
    }
    projectAction.value = action;
    if (action === "start") {
      projectStatus.value = "starting";
      projectLogOutput.value = "";
      showProjectLogs.value = true;
    }
    try {
      const projectFolder = await GetProjectOutputPath(projectName);

      if (!projectFolder.trim()) {
        throw new Error(`Project "${projectName}" has no compiled project destination.`);
      }

      const endpoint = plugin.plugin["end-points"][endpointName];
      let requestBody = await makeBody(projectName, projectFolder);
      if ((action === "start" || action === "update-env") && endpoint?.projectDatabase) {
        if (!isRecord(requestBody)) {
          throw new Error("The project environment request has an invalid format.");
        }
        requestBody = {
          ...requestBody,
          databaseEnv: await getProjectDatabaseEnv(projectName),
        };
      }
      let response: Response | undefined;
      let streamedResult: unknown;
      if (action === "start" && endpoint?.stream) {
        streamedResult = await postToPluginStream(
          plugin,
          endpoint,
          requestBody,
          label.toLowerCase(),
          (line) => {
            const maxLogLength = 1_000_000;
            projectLogOutput.value = `${projectLogOutput.value}${line}`.slice(-maxLogLength);
          },
          (message) => {
            projectStatus.value = "error";
            $q.notify({
              type: "negative",
              message: `Project "${projectName}" stopped with an error: ${message}`,
              timeout: 0,
            });
          },
          () => {
            projectStatus.value = "stopped";
          },
        );
      } else {
        response = await postToPlugin(plugin, endpoint, requestBody, label.toLowerCase());
      }
      if (action === "scaffold") {
        if (!response) throw new Error("The scaffold endpoint returned no response.");
        const result: unknown = await response.json();
        if (
          !result ||
          typeof result !== "object" ||
          !("requiredEnv" in result) ||
          !Array.isArray(result.requiredEnv)
        ) {
          throw new Error("The API plugin did not return its required environment fields.");
        }
        if (result.requiredEnv.length > 0) {
          openRequiredEnvDialog(result.requiredEnv);
        }
      }
      if (action === "update-env") {
        if (!response) throw new Error("The environment endpoint returned no response.");
        const result: unknown = await response.json();
        if (
          !result ||
          typeof result !== "object" ||
          !("requiredEnv" in result) ||
          !Array.isArray(result.requiredEnv) ||
          !("values" in result) ||
          !isRecord(result.values)
        ) {
          throw new Error("The API plugin did not return environment fields and current values.");
        }
        if (result.requiredEnv.length === 0) {
          $q.notify({
            type: "info",
            message: "This plugin uses the database configuration saved in Project Env.",
          });
          return true;
        }
        openRequiredEnvDialog(result.requiredEnv, undefined, false, result.values, "update");
        return true;
      }
      if (action === "start") {
        const result: unknown = streamedResult ?? (await response?.json());
        if (
          !result ||
          typeof result !== "object" ||
          !("url" in result) ||
          typeof result.url !== "string"
        ) {
          throw new Error("The API plugin did not return the running project's URL.");
        }
        if (!endpoint?.stream) projectStatus.value = "running";
        $q.notify({
          type: endpoint?.stream && projectStatus.value === "starting" ? "info" : "positive",
          message:
            endpoint?.stream && projectStatus.value === "starting"
              ? `Project "${projectName}" is starting at ${result.url}`
              : `Project "${projectName}" is running at ${result.url}`,
          closeBtn: true,
        });
      } else {
        $q.notify({ type: "positive", message: `${label} request completed successfully.` });
      }
      return true;
    } catch (error) {
      if (
        action === "start" &&
        error instanceof PluginRequestError &&
        error.status === 428 &&
        error.responseBody &&
        typeof error.responseBody === "object" &&
        "requiredEnv" in error.responseBody &&
        Array.isArray(error.responseBody.requiredEnv)
      ) {
        projectStatus.value = "idle";
        showProjectLogs.value = false;
        const missingEnv =
          "missingEnv" in error.responseBody && Array.isArray(error.responseBody.missingEnv)
            ? error.responseBody.missingEnv
            : [];
        openRequiredEnvDialog(error.responseBody.requiredEnv, missingEnv, true);
        return false;
      }
      if (action === "start") projectStatus.value = "error";
      $q.notify({ type: "negative", message: `Could not ${label.toLowerCase()}: ${String(error)}` });
      return false;
    } finally {
      projectAction.value = null;
    }
  }

  /** Joins the selected output folder and project name using the platform separator. */
  function projectTargetPath(projectFolder: string, projectName: string): string {
    const separator = projectFolder.includes("\\") ? "\\" : "/";
    return `${projectFolder.replace(/[\\/]+$/, "")}${separator}${projectName}`;
  }

  /** Asks the API plugin to scaffold the project in its configured output folder. */
  function scaffoldProject() {
    return withProjectAction("scaffold", "create-project", "Scaffold project", (projectName, projectFolder) => ({
      name: projectName,
      path: projectTargetPath(projectFolder, projectName),
    }));
  }

  /** Sends every normalized API endpoint to the plugin's full-project compile endpoint. */
  function compileFullProject() {
    return withProjectAction("compile", "compile-project", "Compile full project", (projectName, projectFolder) => ({
      projectName,
      projectFolder,
      endpoints: normalizeEndpointsForCompilation(store.apiSchema),
    }));
  }

  /** Asks the API plugin to start the generated project. */
  function startProject() {
    return withProjectAction("start", "run-project", "Start project", (projectName, projectFolder) => ({
      projectName,
      projectFolder,
      projectPath: projectTargetPath(projectFolder, projectName),
    }));
  }

  function openRequiredEnvDialog(
    fields: unknown[],
    missingFields?: unknown[],
    resumeStart = false,
    currentValues: Record<string, unknown> = {},
    mode: "configure" | "start" | "update" = resumeStart ? "start" : "configure",
  ) {
    const validFields = fields.filter(
      (field): field is PluginEnvField =>
        isRecord(field) &&
        "key" in field &&
        typeof field.key === "string" &&
        /^[A-Za-z_][A-Za-z0-9_]*$/.test(field.key) &&
        "label" in field &&
        typeof field.label === "string" &&
        "description" in field &&
        typeof field.description === "string" &&
        "required" in field &&
        typeof field.required === "boolean" &&
        (!("secret" in field) || typeof field.secret === "boolean") &&
        (!("default" in field) || typeof field.default === "string"),
    );
    const missingKeys = new Set(
      (missingFields ?? [])
        .map((field) =>
          field && typeof field === "object" && "key" in field ? field.key : field,
        )
        .filter((key): key is string => typeof key === "string"),
    );
    const visibleFields = missingFields
      ? validFields.filter((field) => missingKeys.has(field.key))
      : validFields;
    if (visibleFields.length === 0) {
      $q.notify({
        type: "negative",
        message: "The API plugin returned no valid environment fields to configure.",
      });
      return;
    }

    requiredEnvFields.value = visibleFields;
    requiredEnvValues.value = Object.fromEntries(
      visibleFields.map((field) => {
        const currentValue = currentValues[field.key];
        const value =
          typeof currentValue === "string" ||
          typeof currentValue === "number" ||
          typeof currentValue === "boolean"
            ? String(currentValue)
            : field.default ?? "";
        return [field.key, value];
      }),
    );
    resumeStartAfterEnvSave.value = resumeStart;
    requiredEnvDialogMode.value = mode;
    showRequiredEnvDialog.value = true;
  }

  /** Saves values requested by the plugin and retries project startup when needed. */
  async function saveRequiredProjectEnv() {
    if (savingRequiredEnv.value) return;
    const variables: Record<string, string> = {};
    for (const field of requiredEnvFields.value) {
      const value = requiredEnvValues.value[field.key]?.trim() ?? "";
      if (field.required && !value) {
        $q.notify({ type: "warning", message: `${field.label || field.key} is required.` });
        return;
      }
      variables[field.key] = value;
    }
    if (Object.keys(variables).length === 0) {
      $q.notify({ type: "warning", message: "Enter at least one environment value." });
      return;
    }

    savingRequiredEnv.value = true;
    const shouldResumeStart = resumeStartAfterEnvSave.value;
    try {
      const saved = await withProjectAction(
        "collect-env",
        "write-env",
        "Save project environment",
        (projectName, projectFolder) => ({
          projectName,
          projectFolder,
          projectPath: projectTargetPath(projectFolder, projectName),
          variables,
        }),
      );
      if (!saved) return;

      showRequiredEnvDialog.value = false;
      resumeStartAfterEnvSave.value = false;
      if (shouldResumeStart) await startProject();
    } finally {
      savingRequiredEnv.value = false;
    }
  }

  /** Closes the plugin environment prompt without writing any values. */
  function cancelRequiredEnvDialog() {
    showRequiredEnvDialog.value = false;
    resumeStartAfterEnvSave.value = false;
  }

  function addEnvironmentVariable(
    variables: Record<string, string | number | boolean>,
    key: string,
    value: unknown,
  ) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      throw new Error(`Environment variable name "${key}" is invalid.`);
    }
    if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
      throw new Error(`Environment variable "${key}" must have a string, number, or boolean value.`);
    }
    if (Object.prototype.hasOwnProperty.call(variables, key) && variables[key] !== value) {
      throw new Error(`Multiple project settings define conflicting values for "${key}".`);
    }
    variables[key] = value;
  }

  function normalizedEnvKey(value: string) {
    return value
      .trim()
      .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
      .replace(/[^A-Za-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .toUpperCase();
  }

  function addNamedProfiles(
    variables: Record<string, string | number | boolean>,
    profiles: unknown,
    keyPrefix: (profileName: string, profileIndex: number) => string,
  ) {
    if (profiles === undefined || profiles === null) return;
    if (!Array.isArray(profiles)) throw new Error("Project environment profiles have an invalid format.");

    profiles.forEach((profile, profileIndex) => {
      if (!profile || typeof profile !== "object" || Array.isArray(profile)) {
        throw new Error("A project environment profile has an invalid format.");
      }
      for (const [profileName, settings] of Object.entries(profile)) {
        if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
          throw new Error(`Environment profile "${profileName}" has invalid settings.`);
        }
        const prefix = keyPrefix(profileName, profileIndex);
        for (const [name, value] of Object.entries(settings)) {
          const fieldName = normalizedEnvKey(name);
          const databaseFieldNames: Record<string, string> = {
            HOST: "HOST",
            PORT: "PORT",
            USER: "USER",
            PASSWORD: "PASSWORD",
            DATABASE: "NAME",
            DB_NAME: "NAME",
          };
          const suffix = prefix.startsWith("DB")
            ? databaseFieldNames[fieldName] ?? fieldName
            : fieldName;
          const key = prefix ? `${prefix}_${suffix}` : name;
          addEnvironmentVariable(variables, key, value);
        }
      }
    });
  }

  /** Exports API keys and user-defined values into the generated project's .env. */
  function writeKeysToCompiledProject() {
    return withProjectAction(
      "write-keys",
      "write-env",
      "Write keys",
      async (projectName, projectFolder) => {
        const env = await GetProjectEnv(projectName);
        const variables: Record<string, string | number | boolean> = {};
        addNamedProfiles(variables, env?.apiKeys, () => "");
        addNamedProfiles(variables, env?.other, () => "");
        if (Object.keys(variables).length === 0) {
          throw new Error("No API keys or user-defined environment values are configured.");
        }
        return {
          projectName,
          projectFolder,
          projectPath: projectTargetPath(projectFolder, projectName),
          variables,
        };
      },
    );
  }

  /** Loads declared fields and current values from the API plugin for editing. */
  function updateCompiledProjectEnv() {
    return withProjectAction(
      "update-env",
      "project-env",
      "Update project env",
      (projectName, projectFolder) => {
        return {
          projectName,
          projectFolder,
          projectPath: projectTargetPath(projectFolder, projectName),
        };
      },
    );
  }

  /** Opens the generated project folder or offers to scaffold and compile it first. */
  async function openCompiledProject() {
    const projectName = store.currentProject;
    if (!projectName || openingCompiledProject.value || projectAction.value) return;

    openingCompiledProject.value = true;
    let exists: boolean;
    try {
      exists = await OpenCompiledProject(projectName);
    } catch (error) {
      $q.notify({ type: "negative", message: `Could not open compiled project: ${String(error)}` });
      return;
    } finally {
      openingCompiledProject.value = false;
    }

    if (exists) return;

    const plugin = store.activePlugins.api;
    const pluginIsReady = Boolean(
      plugin && store.runningPluginNames.includes(plugin.name),
    );
    const hasEndpoint = (name: "create-project" | "compile-project") =>
      Boolean(
        plugin?.plugin["end-points"][name]?.url ||
          plugin?.plugin["end-points"][name]?.route,
      );
    if (
      !pluginIsReady ||
      !hasEndpoint("create-project") ||
      !hasEndpoint("compile-project")
    ) {
      $q.notify({
        type: "warning",
        message: "The compiled project does not exist yet. Start an API plugin that supports scaffolding and full-project compilation.",
      });
      return;
    }

    $q.dialog({
      title: "Compiled project not found",
      message: `Scaffold and compile "${projectName}" before opening its folder?`,
      cancel: true,
      persistent: true,
      dark: true,
      ok: { label: "Scaffold & compile", color: "primary" },
    }).onOk(() => {
      void (async () => {
        if (!(await scaffoldProject())) return;
        if (!(await compileFullProject())) return;
        await openCompiledProject();
      })();
    });
  }

  /** Installs a local plugin and opens plugin management after installation. */
  async function installLocalPlugin() {
    try {
      await LoadLocalPlugin();
      $q.notify({ type: "positive", message: "Local plugin installed." });
      showPluginManager.value = true;
    } catch (error) {
      if (String(error).toLowerCase().includes("cancel")) return;
      $q.notify({ type: "negative", message: `Could not install plugin: ${String(error)}` });
    }
  }

  /** Opens the plugin management dialog. */
  function openPluginManager() {
    showPluginManager.value = true;
  }

  return {
    showEnvEditor,
    showDependenciesDialog,
    showPluginManager,
    showProjectLogs,
    projectStatus,
    projectLogOutput,
    activeEnvType,
    compiling,
    showCompiledDatabaseSql,
    compiledDatabaseSql,
    writingDatabaseSchema,
    databaseSchemaWritten,
    projectAction,
    openingCompiledProject,
    showRequiredEnvDialog,
    requiredEnvDialogMode,
    requiredEnvFields,
    requiredEnvValues,
    savingRequiredEnv,
    createEnvConfig,
    openDependenciesDialog,
    compileActiveTab,
    closeCompiledDatabaseSql,
    writeCompiledDatabaseSchema,
    scaffoldProject,
    compileFullProject,
    startProject,
    saveRequiredProjectEnv,
    cancelRequiredEnvDialog,
    openCompiledProject,
    writeKeysToCompiledProject,
    updateCompiledProjectEnv,
    installLocalPlugin,
    openPluginManager,
  };
}

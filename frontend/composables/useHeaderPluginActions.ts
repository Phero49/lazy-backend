import { ref } from "vue";
import { useQuasar } from "quasar";
import { LoadLocalPlugin } from "#/bindings/lazy-backend/services/pluginservice";
import {
  GetProjectOutputPath,
  OpenCompiledProject,
} from "#/bindings/lazy-backend/services/projectsservice";
import { useAppContextStore } from "~/store/appContext";
import type { EndPointList, Routes } from "~/store/appContext";
import {
  normalizeEndpointForCompilation,
  normalizeEndpointsForCompilation,
} from "~/composable/EndpointBulder";

/**
 * Provides header actions for project settings, plugin management, and compilation.
 */
export function useHeaderPluginActions() {
  const $q = useQuasar();
  const store = useAppContextStore();
  const showEnvEditor = ref(false);
  const showDependenciesDialog = ref(false);
  const showPluginManager = ref(false);
  const activeEnvType = ref<"API Key" | "Database" | "SSH" | "Other Env">("API Key");
  const compiling = ref(false);
  const projectAction = ref<"scaffold" | "compile" | "start" | null>(null);
  const openingCompiledProject = ref(false);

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
      throw new Error(
        `Plugin "${plugin.name}" ${actionLabel} failed (${response.status} ${response.statusText})${detail ? `: ${detail}` : ""}`,
      );
    }
    return response;
  }

  /** Compiles the database schema or API endpoint shown in the active tab. */
  async function compileActiveTab() {
    if (compiling.value || projectAction.value) return;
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
        await postToPlugin(
          plugin,
          plugin.plugin["end-points"].compile,
          schema,
          "database compile",
        );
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
      $q.notify({ type: "positive", message: `${targetLabel} structure compiled successfully.` });
    } catch (error) {
      $q.notify({ type: "negative", message: `Could not compile ${targetLabel} structure: ${String(error)}` });
    } finally {
      compiling.value = false;
    }
  }

  /**
   * Runs a project-level API plugin action using the active project's output folder.
   */
  async function withProjectAction(
    action: NonNullable<typeof projectAction.value>,
    endpointName: "create-project" | "compile-project" | "run-project",
    label: string,
    makeBody: (projectName: string, projectFolder: string) => unknown,
  ): Promise<boolean> {
    if (compiling.value || projectAction.value) return false;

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
    try {
      const projectFolder = await GetProjectOutputPath(projectName);

      if (!projectFolder.trim()) {
        throw new Error(`Project "${projectName}" has no compiled project destination.`);
      }

      const endpoint = plugin.plugin["end-points"][endpointName];
      await postToPlugin(
        plugin,
        endpoint,
        makeBody(projectName, projectFolder),
        label.toLowerCase(),
      );
      $q.notify({ type: "positive", message: `${label} request completed successfully.` });
      return true;
    } catch (error) {
      console.log(error)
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
    activeEnvType,
    compiling,
    projectAction,
    openingCompiledProject,
    createEnvConfig,
    openDependenciesDialog,
    compileActiveTab,
    scaffoldProject,
    compileFullProject,
    startProject,
    openCompiledProject,
    installLocalPlugin,
    openPluginManager,
  };
}

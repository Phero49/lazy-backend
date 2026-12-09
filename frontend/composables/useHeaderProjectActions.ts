import { ref, watch } from "vue";
import { useQuasar } from "quasar";
import {
  CreateNewProject,
  GetApiSchema,
  GetProjectEnv,
  GetProjectSchema,
  ListProjects,
  SelectProjectOutputPath,
} from "#/bindings/lazy-backend/services/projectsservice";
import { GetProjectUsedDependencies } from "#/bindings/lazy-backend/services/dependencyservice";
import { getRecentProjects, recordRecentProject } from "~/utils/recentProjects";
import router from "~/routes";
import { useDatabaseSchema } from "#/composables/databaseSchema";
import { useAppContextStore } from "~/store/appContext";

export function useHeaderProjectActions() {
  const $q = useQuasar();
  const store = useAppContextStore();
  const showNewProject = ref(false);
  const showOpenProject = ref(false);
  const creatingProject = ref(false);
  const newProjectName = ref("");
  const newProjectOutputPath = ref("");
  const projects = ref<string[]>([]);
  const recentProjectNames = ref(getRecentProjects());

  watch(
    () => store.currentProject,
    (projectName) => {
      if (projectName) recentProjectNames.value = recordRecentProject(projectName);
    },
    { immediate: true },
  );

  function isValidProjectName(name: string): boolean {
    return /^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$/.test(name.trim());
  }

  async function chooseProjectOutputPath() {
    try {
      const selectedPath = await SelectProjectOutputPath();
      if (selectedPath) newProjectOutputPath.value = selectedPath;
    } catch (error) {
      if (!String(error).toLowerCase().includes("cancel")) {
        $q.notify({ type: "negative", message: `Could not choose destination: ${String(error)}` });
      }
    }
  }

  async function refreshProjects() {
    try {
      projects.value = (await ListProjects()) ?? [];
      recentProjectNames.value = getRecentProjects();
    } catch (error) {
      $q.notify({ type: "negative", message: `Could not load projects: ${String(error)}` });
    }
  }

  async function openProject(projectName: string) {
    if (!projects.value.includes(projectName)) {
      $q.notify({ type: "negative", message: `Project "${projectName}" no longer exists.` });
      await refreshProjects();
      return;
    }

    try {
      await store.setCurrentProject(projectName);
      recentProjectNames.value = recordRecentProject(projectName);
      await router.push("/");
      window.setTimeout(() => {
        void useDatabaseSchema().connectDefault().catch((error) => {
          console.error("Could not connect the default database:", error);
        });
      }, 2000);
    } catch (error) {
      $q.notify({ type: "negative", message: `Could not open project: ${String(error)}` });
    }
  }

  async function createProject() {
    const projectName = newProjectName.value.trim();
    if (!isValidProjectName(projectName) || !newProjectOutputPath.value || creatingProject.value) return;

    creatingProject.value = true;
    try {
      const result = await CreateNewProject(projectName, newProjectOutputPath.value.trim());
      if (!result.created) {
        $q.notify({ type: "negative", message: result.message });
        return;
      }

      showNewProject.value = false;
      newProjectName.value = "";
      newProjectOutputPath.value = "";
      await refreshProjects();
      await openProject(projectName);
      $q.notify({ type: "positive", message: `Created project "${projectName}".` });
    } catch (error) {
      $q.notify({ type: "negative", message: `Could not create project: ${String(error)}` });
    } finally {
      creatingProject.value = false;
    }
  }

  function confirmExportProject() {
    if (!store.currentProject) return;
    $q.dialog({
      title: "Export project",
      message: "The export includes environment settings, which may contain secrets. Continue?",
      cancel: true,
      persistent: true,
      dark: true,
    }).onOk(() => {
      void exportProject();
    });
  }

  async function exportProject() {
    const projectName = store.currentProject;
    if (!projectName) return;

    try {
      const [api, schema, environment, dependencies] = await Promise.all([
        GetApiSchema(projectName),
        GetProjectSchema(projectName),
        GetProjectEnv(projectName),
        GetProjectUsedDependencies(projectName),
      ]);

      const exportData = {
        format: "lazy-backend-project",
        version: 1,
        project: projectName,
        exportedAt: new Date().toISOString(),
        api: api ?? [],
        databaseSchemas: schema ?? {},
        environment: environment ?? {},
        dependencies: dependencies ?? [],
      };
      const blob = new Blob([JSON.stringify(exportData, null, 2)], {
        type: "application/json",
      });
      const downloadUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = `${projectName}.lazy-backend.json`;
      link.click();
      URL.revokeObjectURL(downloadUrl);
      $q.notify({ type: "positive", message: `Exported "${projectName}".` });
    } catch (error) {
      $q.notify({ type: "negative", message: `Could not export project: ${String(error)}` });
    }
  }

  return {
    showNewProject,
    showOpenProject,
    creatingProject,
    newProjectName,
    newProjectOutputPath,
    projects,
    isValidProjectName,
    chooseProjectOutputPath,
    refreshProjects,
    openProject,
    createProject,
    confirmExportProject,
  };
}

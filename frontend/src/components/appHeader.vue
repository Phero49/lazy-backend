<template>
  <q-header class="app-header bg-dark">
    <q-bar class="app-bar q-px-sm">
      <div class="row items-center no-wrap no-drag">
        <q-icon name="img:/appIcon.svg" class="q-mr-md" size="45px" />
    

        <q-btn flat  no-caps label="File" class="header-action">
          <q-menu dark class="header-menu" anchor="bottom left" self="top left">
            <q-list dense style="min-width: 220px">
              <q-item clickable v-close-popup @click="showNewProject = true">
                <q-item-section>New project</q-item-section>
                <q-item-section side class="shortcut">Ctrl+N</q-item-section>
              </q-item>
              <q-item clickable v-close-popup @click="showOpenProject = true">
                <q-item-section>Open project…</q-item-section>
                <q-item-section side class="shortcut">Ctrl+O</q-item-section>
              </q-item>
              <q-separator dark />
              <q-item
                clickable
                v-close-popup
                :disable="!store.currentProject"
                @click="confirmExportProject"
              >
                <q-item-section>Export project</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>

   

        <q-btn flat  no-caps label="Plugins" class="header-action">
          <q-menu dark class="header-menu" anchor="bottom left" self="top left">
            <q-list dense style="min-width: 190px">
              <q-item clickable v-close-popup @click="openPluginManager">
                <q-item-section avatar><q-icon name="extension" /></q-item-section>
                <q-item-section>Browse plugins</q-item-section>
              </q-item>
              <q-item clickable v-close-popup @click="installLocalPlugin">
                <q-item-section avatar><q-icon name="folder_open" /></q-item-section>
                <q-item-section>Install local plugin</q-item-section>
              </q-item>
              <q-item clickable v-close-popup @click="openPluginManager">
                <q-item-section avatar><q-icon name="settings" /></q-item-section>
                <q-item-section>Manage installed</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn> 
          <q-btn flat  no-caps label="Project" class="header-action">
          <q-menu dark class="header-menu" anchor="bottom left" self="top left">
            <q-list dense style="min-width: 190px">
              <q-item clickable v-close-popup @click="createEnvConfig('API Key')">
                  <q-item-section avatar><q-icon :name="mdiKey" /></q-item-section>
                  <q-item-section>API keys</q-item-section>
              </q-item>
              <q-item clickable v-close-popup @click="createEnvConfig('Database')">
                <q-item-section avatar><q-icon :name="mdiDatabase" /></q-item-section>
                <q-item-section>Database Config</q-item-section>
              </q-item>
              <q-item clickable v-close-popup @click="createEnvConfig('SSH')">
                <q-item-section avatar><q-icon :name="mdiVariable" /></q-item-section>
                <q-item-section>SSH Config</q-item-section>
              </q-item>
              <q-item clickable v-close-popup @click="createEnvConfig('Other Env')">
                <q-item-section avatar><q-icon name="more_horiz" /></q-item-section>
                <q-item-section>Other Env</q-item-section>
              </q-item>
              <q-separator dark />
              <q-item clickable v-close-popup @click="openDependenciesDialog">
                <q-item-section avatar><q-icon name="bi-layers" /></q-item-section>
                <q-item-section>Dependencies</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>
           <q-btn
          flat
          dense
          no-caps class="header-action"
          label="Compile"
          :disable="!store.currentProject || !!projectAction"
        >
          <q-menu dark class="header-menu" anchor="bottom left" self="top left">
            <q-list dense style="min-width: 220px">
              <q-item
                clickable
                v-close-popup
                :disable="!hasApiPluginEndpoint('create-project') || !!projectAction"
                @click="scaffoldProject"
              >
                <q-item-section avatar><q-icon name="create_new_folder" /></q-item-section>
                <q-item-section>Scaffold project</q-item-section>
                <q-item-section side v-if="projectAction === 'scaffold'">
                  <q-spinner size="16px" />
                </q-item-section>
              </q-item>
              <q-item
                clickable
                v-close-popup
                :disable="!hasApiPluginEndpoint('compile-project') || !!projectAction"
                @click="compileFullProject"
              >
                <q-item-section avatar><q-icon name="build" /></q-item-section>
                <q-item-section>Compile full project</q-item-section>
                <q-item-section side v-if="projectAction === 'compile'">
                  <q-spinner size="16px" />
                </q-item-section>
              </q-item>
              <q-item
                clickable
                v-close-popup
                :disable="
                  !hasApiPluginEndpoint('run-project') ||
                  !!projectAction ||
                  projectStatus === 'starting' ||
                  projectStatus === 'running'
                "
                @click="startProject"
              >
                <q-item-section avatar><q-icon name="play_arrow" /></q-item-section>
                <q-item-section>Start project</q-item-section>
                <q-item-section side v-if="projectAction === 'start'">
                  <q-spinner size="16px" />
                </q-item-section>
              </q-item>
              <q-separator dark />
              <q-item
                clickable
                v-close-popup
                :disable="!store.currentProject || !!projectAction || openingCompiledProject"
                @click="openCompiledProject"
              >
                <q-item-section avatar><q-icon name="folder_open" /></q-item-section>
                <q-item-section>Open compiled project</q-item-section>
                <q-item-section side v-if="openingCompiledProject">
                  <q-spinner size="16px" />
                </q-item-section>
              </q-item>
              <q-separator dark />
              <q-item
                clickable
                v-close-popup
                :disable="!hasApiPluginEndpoint('write-env') || !!projectAction"
                @click="writeKeysToCompiledProject"
              >
                <q-item-section avatar><q-icon name="key" /></q-item-section>
                <q-item-section>Write keys</q-item-section>
                <q-item-section side v-if="projectAction === 'write-keys'">
                  <q-spinner size="16px" />
                </q-item-section>
              </q-item>
              <q-item
                clickable
                v-close-popup
                :disable="!hasApiPluginEndpoint('project-env') || !hasApiPluginEndpoint('write-env') || !!projectAction"
                @click="updateCompiledProjectEnv"
              >
                <q-item-section avatar><q-icon name="sync" /></q-item-section>
                <q-item-section>Update project env</q-item-section>
                <q-item-section side v-if="projectAction === 'update-env'">
                  <q-spinner size="16px" />
                </q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>

        <q-separator vertical dark inset class="q-mx-sm header-divider" />

        <q-btn
          flat
          round
          
          size="sm"
          icon="undo"
          aria-label="Undo"
          :disable="!store.canUndoActiveTab"
          @click="undo"
        >
          <q-tooltip>Undo <span class="shortcut">Ctrl+Z</span></q-tooltip>
        </q-btn>
        <q-btn
          flat
          round
          
          size="sm"
          icon="redo"
          aria-label="Redo"
          :disable="!store.canRedoActiveTab"
          @click="redo"
        >
          <q-tooltip>Redo <span class="shortcut">Ctrl+Shift+Z</span></q-tooltip>
        </q-btn>

        
      </div>
      <q-separator spaced inset  class="q-mx-sm header-divider" vertical  />

      <div class="q-ml-md" >
    
       <q-btn
          unelevated dense
          outlined
          no-caps
          icon="play_arrow"
          label="Run"
          :disable="!store.currentProject || compiling || showCompiledDatabaseSql"
          :loading="compiling"
          @click="compileActiveTab"
        >
          <q-tooltip>Compile the active tab · F5</q-tooltip>
        </q-btn> 
      </div>
      <q-space />

      <q-btn flat dense no-caps class="project-switcher no-drag gt-sm">
        <q-icon name="bi-folder2" size="14px" class="q-mr-sm" />
        <span class="ellipsis">{{ store.currentProject || "No project selected" }}</span>
        <q-icon name="expand_more" size="16px" class="q-ml-xs" />
        <q-menu dark fit class="header-menu">
          <q-list dense>
            <q-item
              v-for="project in projects"
              :key="project"
              clickable
              v-close-popup
              :active="project === store.currentProject"
              @click="openProject(project)"
            >
              <q-item-section>{{ project }}</q-item-section>
            </q-item>
            <q-item v-if="projects.length === 0" disable>
              <q-item-section>No projects found</q-item-section>
            </q-item>
          </q-list>
        </q-menu>
      </q-btn>

      <q-space />

      <div class="row items-center no-wrap no-drag">
        <q-btn
          flat
          round
          dense
          size="sm"
          icon="bi-layout-sidebar-inset"
          aria-label="Toggle explorer"
          :class="{ 'is-active': store.isExplorerOpen }"
          @click="store.toggleExplorer()"
        >
          <q-tooltip>Explorer</q-tooltip>
        </q-btn>
        <q-btn
          flat
          round
          dense
          size="sm"
          icon="bi-layout-sidebar-inset-reverse"
          aria-label="Toggle inspector"
          :class="{ 'is-active': store.isInspectorOpen }"
          @click="store.toggleInspector()"
        >
          <q-tooltip>Inspector</q-tooltip>
        </q-btn>

        <q-separator vertical dark inset class="q-mx-sm header-divider" />

    
 

        <q-space/>

        <div class="window-controls row no-wrap">
          <q-btn flat dense square icon="minimize"  
            @click="Window.Minimise" />
          <q-btn flat dense square :icon=" 
          isMaximized ? mdiWindowRestore: mdiWindowMaximize"
           @click="onToggleMaximise" />
          <q-btn flat dense square :icon="mdiWindowClose" 
          aria-label="Close"  @click="Window.Close" />
        </div>
      </div>
    </q-bar>

    <q-dialog v-model="showEnvEditor">
      <q-card class="bg-dark-soft" style="width: 700px; max-width: 92vw; max-height: 90vh; overflow-y: auto">
        <UpdateEnvPage
          :type="activeEnvType"
          in-dialog
          @close="showEnvEditor = false"
        />
      </q-card>
    </q-dialog>

    <q-dialog v-model="showDependenciesDialog">
      <q-card class="bg-dark-soft" style="width: 800px; max-width: 92vw; max-height: 90vh; overflow-y: auto">
        <Dependencies />
      </q-card>
    </q-dialog>

    <q-dialog v-model="showPluginManager">
      <q-card class="bg-dark-soft" style="width: 850px; max-width: 92vw; max-height: 90vh; overflow-y: auto">
        <PluginsPage v-if="showPluginManager" />
      </q-card>
    </q-dialog>

    <q-dialog v-model="showRequiredEnvDialog" persistent>
      <q-card class="bg-dark-soft" style="width: 560px; max-width: 92vw; max-height: 90vh; overflow-y: auto">
        <q-card-section>
          <div class="text-h6">
            {{ requiredEnvDialogMode === 'update' ? 'Update project environment' : 'Project environment' }}
          </div>
          <div class="text-caption text-grey-5">
            {{
              requiredEnvDialogMode === 'update'
                ? 'Edit the environment values returned by the API plugin.'
                : 'The API plugin needs these values to configure or start the generated project.'
            }}
            Values are saved to its .env file.
          </div>
        </q-card-section>
        <q-card-section class="q-pt-none">
          <div v-for="field in requiredEnvFields" :key="field.key" class="q-mb-md">
            <q-input
              v-model="requiredEnvValues[field.key]"
              dark
              outlined
              dense
              :label="field.label || field.key"
              :type="field.secret ? 'password' : 'text'"
              :rules="field.required ? [(value) => !!String(value ?? '').trim() || `${field.label || field.key} is required`] : []"
            >
              <template #hint>
                {{ field.description }}
                <span v-if="!field.required"> (optional)</span>
              </template>
            </q-input>
          </div>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn
            flat
            no-caps
            :label="requiredEnvDialogMode === 'update' ? 'Cancel' : 'Skip for now'"
            :disable="savingRequiredEnv"
            @click="cancelRequiredEnvDialog"
          />
          <q-btn
            unelevated
            no-caps
            color="primary"
            :label="requiredEnvDialogMode === 'update' ? 'Save changes' : 'Save environment'"
            :loading="savingRequiredEnv"
            @click="saveRequiredProjectEnv"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog
      v-model="showCompiledDatabaseSql"
      :persistent="writingDatabaseSchema"
      @hide="closeCompiledDatabaseSql"
    >
      <q-card class="bg-dark-soft" style="width: 860px; max-width: 94vw">
        <q-card-section>
          <div class="text-h6">Compiled database SQL</div>
          <div class="text-caption text-grey-5">
            Review the generated SQL. It will only be applied when you choose Write.
          </div>
        </q-card-section>
        <q-card-section class="q-pt-none">
          <q-input
            :model-value="compiledDatabaseSql"
            type="textarea"
            readonly
            dark
            outlined
            input-style="min-height: 45vh; max-height: 60vh; font-family: monospace; white-space: pre; overflow: auto"
            aria-label="Compiled database SQL"
          />
          <div v-if="databaseSchemaWritten" class="text-positive text-caption q-mt-sm">
            SQL was written to the database.
          </div>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn
            flat
            no-caps
            label="Close"
            :disable="writingDatabaseSchema"
            @click="closeCompiledDatabaseSql"
          />
          <q-btn
            unelevated
            no-caps
            color="primary"
            :label="databaseSchemaWritten ? 'Written' : 'Write to database'"
            :loading="writingDatabaseSchema"
            :disable="databaseSchemaWritten"
            @click="writeCompiledDatabaseSchema"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="showProjectLogs">
      <q-card class="bg-dark-soft" style="width: 860px; max-width: 94vw">
        <q-card-section class="row items-center">
          <div>
            <div class="text-h6">Project logs</div>
            <div class="text-caption text-grey-5">
              {{
                projectAction === 'start'
                  ? 'Live output while the API plugin prepares and starts the project.'
                  : projectStatus === 'running'
                    ? 'Project is running. Runtime output and errors appear here.'
                    : projectStatus === 'stopped'
                      ? 'Project stopped. Previous output is preserved here.'
                      : projectStatus === 'error'
                        ? 'Project failed. Previous output is preserved here.'
                        : 'Project startup output.'
              }}
            </div>
          </div>
          <q-space />
          <q-spinner v-if="projectAction === 'start' || projectStatus === 'starting'" color="primary" size="20px" />
        </q-card-section>
        <q-card-section class="q-pt-none">
          <pre ref="projectLogsElement" class="project-log-output">{{ projectLogOutput || "Waiting for plugin output..." }}</pre>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Close" v-close-popup />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="showNewProject" persistent>
      <q-card class="new-project-dialog">
        <q-card-section>
          <div class="text-h6">Create project</div>
          <div class="text-caption text-grey-5">Choose a name and compiled project destination.</div>
        </q-card-section>
        <q-card-section class="q-pt-none">
          <q-input
            v-model="newProjectName"
            autofocus
            outlined
            dense
            label="Project name"
            :rules="[(value) => isValidProjectName(value) || 'Use letters, numbers, hyphens, or underscores']"
          />
          <q-input
            v-model="newProjectOutputPath"
            class="q-mt-md"
            outlined
            dense
            label="Compiled project path"
            placeholder="Select a destination folder"
            readonly
            @click="chooseProjectOutputPath"
            :rules="[(value) => !!value || 'Choose a destination folder']"
          >
            <template #append>
              <q-btn
                flat
                round
                dense
                icon="folder_open"
                aria-label="Choose compiled project destination"
                :disable="creatingProject"
                @click.stop="chooseProjectOutputPath"
              >
                <q-tooltip>Choose destination folder</q-tooltip>
              </q-btn>
            </template>
          </q-input>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" @click="showNewProject = false" />
          <q-btn
            unelevated
            no-caps
            color="primary"
            label="Create"
            :loading="creatingProject"
            :disable="!isValidProjectName(newProjectName) || !newProjectOutputPath"
            @click="createProject"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="showOpenProject">
      <q-card class="new-project-dialog">
        <q-card-section>
          <div class="text-h6">Open project</div>
          <div class="text-caption text-grey-5">Choose a recent workspace.</div>
        </q-card-section>
        <q-card-section class="q-pt-none">
          <q-list v-if="projects.length" bordered separator>
            <q-item
              v-for="project in projects"
              :key="project"
              clickable
              v-close-popup
              :active="project === store.currentProject"
              @click="openProject(project)"
            >
              <q-item-section avatar>
                <q-icon name="bi-folder2" />
              </q-item-section>
              <q-item-section>{{ project }}</q-item-section>
            </q-item>
          </q-list>
          <div v-else class="text-grey-5 q-pa-md">No projects found.</div>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Close" @click="showOpenProject = false" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-header>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { Window } from "@wailsio/runtime";
import { useAppContextStore } from "~/store/appContext";
import { useHeaderPluginActions } from "#/composables/useHeaderPluginActions";
import { useHeaderProjectActions } from "#/composables/useHeaderProjectActions";
import { useHeaderShortcuts } from "#/composables/useHeaderShortcuts";
import { mdiDatabase, mdiKey, mdiVariable, mdiWindowClose, mdiWindowMaximize, mdiWindowRestore } from "@quasar/extras/mdi-v7";
import UpdateEnvPage from "~/pages/UpdateEnvPage.vue";
import Dependencies from "~/pages/leftPanel/Dependencies.vue";
import PluginsPage from "~/pages/leftPanel/PluginsPage.vue";
const store = useAppContextStore();
const pluginActions = useHeaderPluginActions();
const projectActions = useHeaderProjectActions();
const isMaximized = ref(false);
const projectLogsElement = ref<HTMLElement | null>(null);
function hasApiPluginEndpoint(
  name: "create-project" | "compile-project" | "run-project" | "write-env" | "project-env",
) {
  const plugin = store.activePlugins.api;
  return Boolean(
    plugin &&
      store.runningPluginNames.includes(plugin.name) &&
      (plugin.plugin["end-points"][name]?.url || plugin.plugin["end-points"][name]?.route),
  );
}
const {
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
  openCompiledProject,
  saveRequiredProjectEnv,
  cancelRequiredEnvDialog,
  writeKeysToCompiledProject,
  updateCompiledProjectEnv,
  installLocalPlugin,
  openPluginManager,
} = pluginActions;
const {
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
} = projectActions;

function  onToggleMaximise() {
  isMaximized.value = !isMaximized.value;
  Window.ToggleMaximise()
}

const { undo, redo } = useHeaderShortcuts({
  currentProject: computed(() => store.currentProject),
  showNewProject,
  showOpenProject,
  compileActiveTab,
});

onMounted(() => void refreshProjects());
async function scrollProjectLogsToBottom() {
  await nextTick();
  const element = projectLogsElement.value;
  if (element) element.scrollTop = element.scrollHeight;
}
watch(projectLogOutput, scrollProjectLogsToBottom);
watch(showProjectLogs, (isOpen) => {
  if (isOpen) void scrollProjectLogsToBottom();
});
</script>

<style scoped>
.app-header {
  --wails-draggable: drag;

 
}

.project-log-output {
  min-height: 280px;
  max-height: 55vh;
  overflow: auto;
  margin: 0;
  padding: 12px;
  border-radius: 6px;
  background: #101318;
  color: #d7e0ea;
  font: 12px/1.5 monospace;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.app-bar {
  height: 40px;
  background: transparent;
  --wails-draggable: drag;
}

.no-drag,
.no-drag * {
  --wails-draggable: no-drag;
}

.app-logo {
  width: 22px;
  height: 22px;
  display: block;
}

.brand {
  line-height: 1.05;
}

.brand-name {
  color: #e4e7ef;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.brand-version {
  margin-top: 3px;
  color: #8ea2ff;
  font-size: 8px;
  font-weight: 700;
  letter-spacing: 0.13em;
}

.header-action {
  min-height: 28px;
  padding: 0 8px;
  color: #c9cdd8;
  font-size: 12px;
}

.header-action:hover,
.is-active {
  color: #8ea2ff;
  background: rgba(255, 255, 255, 0.06);
}

.header-divider {
  background: #2a2e38;
}

.shortcut {
  margin-left: 8px;
  color: #7d8394;
  font-size: 11px;
}

.run-btn.is-running {
  background: #ff8a7a;
}

.project-switcher {
  min-width: 180px;
  max-width: 320px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid #2a2e38;
  border-radius: 5px;
  background: #1c1f27;
  color: #c9cdd8;
  font-size: 12px;
}

.window-controls .q-btn {
  width: 36px;
  height: 32px;
  color: #9aa0b0;
}

.window-controls .close-btn:hover {
  color: #fff;
  background: #e5484d;
}

.new-project-dialog {
  width: 400px;
  max-width: 90vw;
  background: #1c1f27;
  color: #c9cdd8;
}

:global(.header-menu) {
  background: #1c1f27;
  border: 1px solid #2a2e38;
  font-size: 13px;
}
</style>

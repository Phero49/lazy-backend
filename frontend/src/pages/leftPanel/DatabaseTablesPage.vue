<template>
  <div class="q-pa-md column full-height no-wrap">
    <!-- Explorer Header -->
    <div class="row items-center justify-between q-mb-md">
      <div class="text-overline text-grey-7">Database Explorer</div>
    </div>

    <div
      class="row items-center q-gutter-sm q-px-sm q-py-sm q-mb-sm border-lighter border-radius-md"
    >
      <q-icon name="bi-plugin" color="primary" size="16px" />
      <span class="text-caption text-grey-7">Database plugin:</span>
      <span class="text-caption text-weight-medium">
        {{ appContext.activePlugins.database?.name || "None connected" }}
      </span>
    </div>

    <div
      class="row items-center q-gutter-sm q-px-sm q-py-sm q-mb-sm border-lighter border-radius-md"
    >
      <q-icon name="bi-database" color="primary" size="16px" />
      <span class="text-caption text-grey-7">Current database:</span>
      <span class="text-caption text-weight-medium ellipsis">
        {{ currentDatabaseName || "No database selected" }}
      </span>
      <q-space />
      <q-btn flat dense no-caps size="sm" color="primary" @click="openRenameDialog">
        <q-icon name="bi-pencil" size="14px" class="q-mr-xs" />
        {{ currentDatabaseName ? "Edit" : "Set database" }}
      </q-btn>
    </div>

    <!-- Main Context Area (Tables) -->
    <div class="col column no-wrap">
      <!-- Filter & Toolbar (Sticky-like Header) -->
      <div class="column q-mb-sm">
        <div class="row items-center justify-between q-py-xs">
          <div
            class="text-caption text-grey-9 uppercase-tracking text-weight-bold"
          >
            TABLES ({{ filteredTables.length }})
          </div>

          <div>
            <q-btn
              flat
              round
              dense
              icon="bi-arrow-clockwise"
              size="xs"
              color="grey-9"
              :disable="!currentDatabaseName"
              @click="currentDatabaseName && refreshTables(currentDatabaseName)"
            />
            <q-btn
              flat
              round
              dense
              icon="bi-plus-circle"
              size="xs"
              color="grey-9"
              @click="''"
            >
              <q-popup-proxy>
                <q-banner>
                  <q-input
                    style="min-width: 300px"
                    :model-value="newTable"
                    @update:model-value="updateTableName"
                    dense
                    label="Table name"
                    :rules="[(value) => !!value?.trim() || 'Table name is required']"
                  >
                    <template #append>
                      <q-btn
                        no-caps
                        color="primary"
                        dense
                        outline
                        flat
                        label="Create"
                          :disable="!currentDatabaseName || !newTable.trim()"
                        @click="createTable"
                      />
                    </template>
                  </q-input>
                  <div v-if="!currentDatabaseName" class="text-caption text-warning q-mt-sm">
                    Set a database name before creating tables.
                  </div>
                </q-banner>
              </q-popup-proxy>
              <q-tooltip> create table </q-tooltip></q-btn
            >
          </div>
        </div>
        <q-input
          v-model="tableFilter"
          placeholder="Filter tables..."
          dark
          dense
          standout
          class="table-filter-input"
        >
          <template v-slot:prepend>
            <q-icon name="bi-search" size="12px" color="grey-8" />
          </template>
        </q-input>
      </div>

      <!-- Table List (Scrollable) -->

      <div v-if="loadingTables" class="column items-center q-pa-xl">
        <q-spinner-grid color="primary" size="md" />
      </div>
      <q-list v-else dense dark class="q-gutter-y-xs">
        <q-item
          v-for="table in filteredTables"
          :key="table"
          clickable
          class="border-radius-sm table-item"
          @click="currentDatabaseName && openTableSchema(currentDatabaseName, table)"
        >
          <q-menu class="no-shadow text-grey text-weight-regular" context-menu>
            <q-list separator class="text-grey" style="min-width: 200px">
              <q-item clickable v-close-popup>
                <q-item-section> Delete Table </q-item-section>
              </q-item>
              <q-separator />
              <q-item clickable v-close-popup>
                <q-item-section>Rename table</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
          <q-item-section avatar class="min-width-auto q-pr-sm">
            <q-icon name="bi-table" size="14px" color="primary" />
          </q-item-section>
          <q-item-section class="text-caption text-grey-4">{{
            table
          }}</q-item-section>
        </q-item>
        <div
          v-if="filteredTables.length === 0"
          class="text-center q-pa-xl text-grey-9 text-caption italic"
        >
          {{
            tableFilter
              ? "No tables match your filter."
              : "No tables found in this database."
          }}
        </div>
      </q-list>
    </div>

    <q-dialog v-model="renameDialogOpen">
      <q-card style="min-width: 320px">
        <q-card-section>
          <div class="text-h6">
            {{ currentDatabaseName ? "Rename database schema" : "Set database name" }}
          </div>
          <div class="text-caption text-grey-7 q-mt-xs">
            This sets the database name used in this project; it does not rename a database on the plugin server.
          </div>
        </q-card-section>
        <q-card-section>
          <q-input
            v-model="renameDatabaseName"
            autofocus
            dense
            label="Database name"
            @update:model-value="updateRenameDatabaseName"
            @keyup.enter="saveDatabaseName"
          />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" v-close-popup />
          <q-btn
            color="primary"
            no-caps
            label="Save"
            :disable="!renameDatabaseName.trim() || renameDatabaseName.trim() === currentDatabaseName"
            :loading="renamingDatabase"
            @click="saveDatabaseName"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useAppContextStore } from "../../store/appContext";
import { useDatabaseSchema } from "../../../composables/databaseSchema";
import { openNewDatabaseTab } from "~/utils/databaseUtills";
import { useQuasar } from "quasar";

const router = useRouter();
const $q = useQuasar();
const appContext = useAppContextStore();
const existingDatabaseName = computed(
  () => appContext.activeConnectionName || Object.keys(appContext.databaseSchemas)[0] || "",
);
const currentDatabaseName = existingDatabaseName;
const renameDialogOpen = ref(false);
const renameDatabaseName = ref("");
const renamingDatabase = ref(false);
const {
  loadingTables,
  tableFilter,
  newTable,
  filteredTables,
  refreshTables,
} = useDatabaseSchema();

watch(
  existingDatabaseName,
  (name) => {
    if (name && appContext.activeConnectionName !== name) {
      appContext.setActiveConnection(name);
    }
  },
  { immediate: true },
);

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, "_");
}

function updateRenameDatabaseName(value: string | number | null) {
  renameDatabaseName.value = normalizeName(String(value ?? ""));
}

function openRenameDialog() {
  renameDatabaseName.value = currentDatabaseName.value;
  renameDialogOpen.value = true;
}

function updateTableName(value: string | number | null) {
  newTable.value = normalizeName(String(value ?? ""));
}

async function createTable() {
  const selectedDatabaseName = normalizeName(currentDatabaseName.value);
  const tableName = normalizeName(newTable.value);
  if (!selectedDatabaseName) {
    $q.notify({ type: "warning", message: "Enter a database name first." });
    return;
  }
  if (!tableName) {
    $q.notify({ type: "warning", message: "Enter a table name." });
    return;
  }

  appContext.setActiveConnection(selectedDatabaseName);
  await appContext.createNewTable(tableName);
  openTableSchema(selectedDatabaseName, tableName);
  newTable.value = "";
}

function renameOpenDatabaseTabs(oldName: string, newName: string) {
  const renamedPaths: Array<{ oldPath: string; newPath: string }> = [];
  for (const tab of appContext.openedTabs) {
    const match = tab.path.match(/^\/database\/schema\/([^/]+)\//);
    if (!match) continue;

    let tabDatabaseName = match[1];
    try {
      tabDatabaseName = decodeURIComponent(tabDatabaseName);
    } catch {
      // Keep the original segment if an older tab has a malformed URI component.
    }
    if (tabDatabaseName !== oldName) continue;

    const newPath = tab.path.replace(
      /^\/database\/schema\/[^/]+\//,
      `/database/schema/${encodeURIComponent(newName)}/`,
    );
    renamedPaths.push({ oldPath: tab.path, newPath });
    tab.path = newPath;
  }

  for (const { oldPath, newPath } of renamedPaths) {
    for (const history of [
      appContext.tabHistorySnapshots,
      appContext.tabUndoStacks,
      appContext.tabRedoStacks,
    ]) {
      if (history[oldPath] !== undefined) {
        history[newPath] = history[oldPath];
        delete history[oldPath];
      }
    }
  }
  return renamedPaths;
}

async function saveDatabaseName() {
  const oldName = currentDatabaseName.value;
  const newName = normalizeName(renameDatabaseName.value);
  if (!newName || newName === oldName || renamingDatabase.value) return;
  if (appContext.databaseSchemas[newName]) {
    $q.notify({ type: "warning", message: "A database schema with that name already exists." });
    return;
  }

  const schema = appContext.databaseSchemas[oldName];
  if (!oldName || !schema) {
    appContext.setActiveConnection(newName);
    renameDialogOpen.value = false;
    $q.notify({ type: "positive", message: "Database name set." });
    return;
  }

  const previousRoute = router.currentRoute.value.path;
  appContext.databaseSchemas[newName] = schema;
  delete appContext.databaseSchemas[oldName];
  appContext.setActiveConnection(newName);
  const renamedPaths = renameOpenDatabaseTabs(oldName, newName);
  const newRoute = renamedPaths.find(({ oldPath }) => oldPath === previousRoute)?.newPath;
  if (newRoute) await router.replace(newRoute);

  renamingDatabase.value = true;
  try {
    const result = await appContext.saveDatabaseSchema();
    if (!result.success) {
      throw new Error(result.message || "Failed to save the database name.");
    }
    renameDialogOpen.value = false;
    $q.notify({ type: "positive", message: "Database schema renamed." });
  } catch (error) {
    appContext.databaseSchemas[oldName] = schema;
    delete appContext.databaseSchemas[newName];
    appContext.setActiveConnection(oldName);
    for (const { oldPath, newPath } of renamedPaths) {
      const tab = appContext.openedTabs.find((item) => item.path === newPath);
      if (tab) tab.path = oldPath;
      for (const history of [
        appContext.tabHistorySnapshots,
        appContext.tabUndoStacks,
        appContext.tabRedoStacks,
      ]) {
        if (history[newPath] !== undefined) {
          history[oldPath] = history[newPath];
          delete history[newPath];
        }
      }
    }
    if (newRoute) await router.replace(previousRoute);
    $q.notify({
      type: "negative",
      message: error instanceof Error ? error.message : "Failed to rename database schema.",
    });
  } finally {
    renamingDatabase.value = false;
  }
}

function openTableSchema(connectionName: string, tableName: string) {
 const path = `/database/schema/${encodeURIComponent(connectionName)}/${encodeURIComponent(tableName)}`

  openNewDatabaseTab(path,tableName,)

  router.push(path);
}

</script>

<style lang="scss" scoped>
.min-width-auto {

}

.bg-primary-opacity {
  background: rgba(var(--q-primary), 0.1) !important;
}

.border-lighter {
  border: 1px solid rgba(255, 255, 255, 0.05);
}

.border-radius-md {
  border-radius: 8px;
}

.uppercase-tracking {
  text-transform: uppercase;
  letter-spacing: 0.1em;
  font-size: 10px;
}

.table-filter-input {
  :deep(.q-field__control) {
    background: rgba(255, 255, 255, 0.03) !important;
    border: 1px solid rgba(255, 255, 255, 0.05);
    border-radius: 6px;
    min-height: 32px;
    height: 32px;
    font-size: 11px;
  }
}

.table-item {
  &:hover {
    background: rgba(255, 255, 255, 0.03);
  }
}

.opacity-20 {
  opacity: 0.2;
}
</style>

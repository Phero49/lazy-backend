<template>
  <div class="q-pa-md">
    <!-- Header -->
    <div class="row justify-between items-center q-mb-md">
      <div class="text-overline text-grey-7">Plugins</div>
      <q-btn color="primary" icon="more_horiz" flat dense>
        <q-menu>
          <q-list style="min-width: 180px">
            <q-item clickable v-close-popup @click="handleLoadLocal">
              <q-item-section avatar>
                <q-icon name="folder_open" />
              </q-item-section>
              <q-item-section>Install Local Plugin</q-item-section>
            </q-item>
            <q-separator />
            <q-item clickable v-close-popup @click="refreshList">
              <q-item-section avatar>
                <q-icon name="refresh" />
              </q-item-section>
              <q-item-section>Refresh List</q-item-section>
            </q-item>
          </q-list>
        </q-menu>
      </q-btn>
    </div>

    <q-tabs
      v-model="pluginFilter"
      dense
      no-caps
      align="left"
      class="plugin-tabs q-mb-md"
      active-color="primary"
      indicator-color="primary"
    >
      <q-tab name="installed" icon="extension" label="Installed" />
      <q-tab name="active" icon="check_circle" label="Active" />
      <q-tab name="market" icon="storefront" label="Marketplace" />
    </q-tabs>

    <!-- Loading State -->
    <q-inner-loading :showing="loading">
      <q-spinner size="50px" color="primary" />
    </q-inner-loading>

    <!-- Empty State -->
    <div v-if="!loading && filteredPlugins.length === 0" class="text-center q-pa-xl text-grey-6">
      <q-icon name="extension_off" size="48px" class="q-mb-sm" />
      <div class="text-body1">No plugins found</div>
      <div class="text-caption">
        {{ pluginFilter === 'installed' ? 'Install a local plugin to get started' :
           pluginFilter === 'active' ? 'No active plugins in this project' :
           'Marketplace coming soon' }}
      </div>
    </div>

    <!-- Plugin List -->
    <q-list v-if="!loading && filteredPlugins.length > 0" separator bordered class="rounded-borders">
      <q-item v-for="plugin in filteredPlugins" :key="plugin.name" clickable>
        <q-item-section avatar>
          <q-avatar color="primary" text-color="white" font-size="12px">
            {{ plugin.publisher?.charAt(0)?.toUpperCase() || '?' }}
          </q-avatar>
        </q-item-section>

        <q-item-section>
          <q-item-label>{{ plugin.name }}</q-item-label>
          <q-item-label caption>{{ plugin.description || 'No description' }}</q-item-label>
          <q-badge
            class="q-mt-xs self-start"
            :color="pluginTypeColor(plugin.name)"
            :label="pluginTypeLabel(plugin.name)"
          />
        </q-item-section>

        <q-item-section side>
          <div class="column items-end q-gutter-y-xs">
            <q-badge color="grey-7" :label="plugin.version" />
            <q-badge
              v-if="isRunning(plugin.name)"
              color="primary"
              label="Running"
            />
          </div>
        </q-item-section>

        <q-item-section side>
          <q-btn
            v-if="pluginFilter === 'installed'"
            flat
            dense
            round
            icon="delete_outline"
            color="negative"
            :disable="isRunning(plugin.name) || processingPluginName !== null"
            @click.stop="confirmUnregisterPlugin(plugin.name)"
          >
            <q-tooltip>
              {{ isRunning(plugin.name) ? 'Stop the plugin before unregistering' : 'Unregister plugin (keeps files on disk)' }}
            </q-tooltip>
          </q-btn>
          <q-btn
            v-if="pluginFilter === 'active'"
            flat
            dense
            round
            :icon="isRunning(plugin.name) ? 'stop' : 'play_arrow'"
            :color="isRunning(plugin.name) ? 'negative' : 'positive'"
            :aria-label="isRunning(plugin.name) ? `Stop ${plugin.name}` : `Start ${plugin.name}`"
            :loading="processingPluginName === plugin.name"
            :disable="processingPluginName !== null"
            @click.stop="handleTogglePlugin(plugin.name)"
          >
            <q-tooltip>{{ isRunning(plugin.name) ? 'Stop plugin' : 'Start plugin' }}</q-tooltip>
          </q-btn>
          <q-btn
            v-if="pluginFilter === 'installed' && !isActive(plugin.name)"
            flat dense round icon="add" color="primary"
            @click.stop="handleAddToProject(plugin.name)"
          >
            <q-tooltip>Add to project</q-tooltip>
          </q-btn>
          <q-btn
            v-else-if="pluginFilter === 'active'"
            flat dense round icon="remove" color="negative"
            @click.stop="handleRemoveFromProject(plugin.name)"
          >
            <q-tooltip>Remove from project</q-tooltip>
          </q-btn>
          <q-btn
            v-else-if="pluginFilter === 'installed' && isActive(plugin.name)"          flat dense round icon="check_circle" color="positive" disable
          >
            <q-tooltip>Already active</q-tooltip>
          </q-btn>
        </q-item-section>
      </q-item>
    </q-list>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useQuasar } from 'quasar';
import {
  LoadLocalPlugin,
  GetPluginsList,
  GetPlugin,
  GetActivePlugins,
  AddPluginToProject,
  RemovePluginFromProject,
  UnregisterPlugin,
} from '#/bindings/lazy-backend/services/pluginservice';
import {
  StartPlugin,
  StopPlugin,
} from '#/bindings/lazy-backend/dev-server/pluginruntimeservice';
import type { io } from '#/wailsjs/go/models';
import { useAppContextStore } from '~/store/appContext';

const $q = useQuasar();
const appContext = useAppContextStore();

const pluginFilter = ref<'installed' | 'market' | 'active'>('installed');

const loading = ref(false);
const processingPluginName = ref<string | null>(null);
const installedPlugins = ref<io.PluginItem[]>([]);
const activePluginNames = ref<Set<string>>(new Set());
const pluginTypes = ref<Record<string, string>>({});

const project = computed(() => appContext.currentProject);

// Filtered view based on selected tab
const filteredPlugins = computed(() => {
  switch (pluginFilter.value) {
    case 'active':
      return installedPlugins.value.filter((p) => activePluginNames.value.has(p.name));
    case 'market':
      // Placeholder: market plugins would come from a remote source
      return [];
    case 'installed':
    default:
      return installedPlugins.value;
  }
});

function isActive(pluginName: string): boolean {
  return activePluginNames.value.has(pluginName);
}

function isRunning(pluginName: string): boolean {
  return appContext.runningPluginNames.includes(pluginName);
}

function pluginTypeLabel(pluginName: string): string {
  const type = pluginTypes.value[pluginName];
  if (type === 'database') return 'Database';
  if (type === 'api') return 'API';
  return type ? `Other: ${type}` : 'Type unavailable';
}

function pluginTypeColor(pluginName: string): string {
  const type = pluginTypes.value[pluginName];
  if (type === 'database') return 'teal';
  if (type === 'api') return 'indigo';
  return 'grey-7';
}

async function refreshList() {
  loading.value = true;
  try {
    const [plugins, active] = await Promise.all([
      GetPluginsList(),
      project.value ? GetActivePlugins(project.value) : Promise.resolve([]),
    ]);
    installedPlugins.value = plugins ?? [];
    activePluginNames.value = new Set((active ?? []).map((p) => p.name));
    const typeEntries = await Promise.all(
      installedPlugins.value.map(async (plugin) => {
        try {
          const details = await GetPlugin(plugin.name);
          if (!details) {
            throw new Error('plugin details were not returned');
          }
          return [plugin.name, details.manifest.type] as const;
        } catch (error) {
          $q.notify({
            type: 'warning',
            message: `Could not read the type for ${plugin.name}: ${String(error)}`,
          });
          return [plugin.name, ''] as const;
        }
      }),
    );
    pluginTypes.value = Object.fromEntries(typeEntries);
  } catch (err) {
    $q.notify({ type: 'negative', message: String(err) });
  } finally {
    loading.value = false;
  }
}

async function handleLoadLocal() {
  try {
    await LoadLocalPlugin();
    $q.notify({ type: 'positive', message: 'Local plugin installed' });
    await refreshList();
  } catch (err) {
    // Empty string means user cancelled — don't show error
    if (String(err).includes('cancelled')) return;
    $q.notify({ type: 'negative', message: String(err) });
  }
}

async function handleAddToProject(pluginName: string) {
  if (!project.value) {
    $q.notify({ type: 'warning', message: 'No project selected' });
    return;
  }
  try {
    await AddPluginToProject(project.value, pluginName);
    $q.notify({ type: 'positive', message: `Added ${pluginName} to project` });
    await refreshList();
  } catch (err) {
    $q.notify({ type: 'negative', message: String(err) });
  }
}

async function handleRemoveFromProject(pluginName: string) {
  if (!project.value) return;
  try {
    await RemovePluginFromProject(project.value, pluginName);
    $q.notify({ type: 'info', message: `Removed ${pluginName} from project` });
    await refreshList();
  } catch (err) {
    $q.notify({ type: 'negative', message: String(err) });
  }
}

function confirmUnregisterPlugin(pluginName: string) {
  $q.dialog({
    title: 'Unregister plugin',
    message: `Remove ${pluginName} from the installed plugin list? Its files will remain on disk.`,
    cancel: true,
    persistent: true,
    dark: true,
    ok: { label: 'Unregister', color: 'negative' },
  }).onOk(() => {
    void handleUnregisterPlugin(pluginName);
  });
}

async function handleUnregisterPlugin(pluginName: string) {
  if (processingPluginName.value) return;

  processingPluginName.value = pluginName;
  try {
    await UnregisterPlugin(pluginName);
    $q.notify({ type: 'positive', message: `${pluginName} unregistered. Its files were kept.` });
    await refreshList();
  } catch (err) {
    $q.notify({ type: 'negative', message: `Could not unregister ${pluginName}: ${String(err)}` });
  } finally {
    processingPluginName.value = null;
  }
}

async function handleTogglePlugin(pluginName: string) {
  if (!project.value || processingPluginName.value) return;

  const shouldStop = isRunning(pluginName);
  processingPluginName.value = pluginName;
  try {
    if (shouldStop) {
      await StopPlugin(pluginName);
      appContext.runningPluginNames = appContext.runningPluginNames.filter((name) => name !== pluginName);
      $q.notify({ type: 'info', message: `${pluginName} stopped` });
    } else {
      await StartPlugin(project.value, pluginName);
      if (!isRunning(pluginName)) {
        appContext.runningPluginNames.push(pluginName);
      }
      $q.notify({ type: 'positive', message: `${pluginName} started` });
    }
  } catch (err) {
    const action = shouldStop ? 'stop' : 'start';
    $q.notify({ type: 'negative', message: `Could not ${action} ${pluginName}: ${String(err)}` });
  } finally {
    processingPluginName.value = null;
  }
}

onMounted(refreshList);
</script>

<style scoped>
.plugin-tabs {
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}
</style>

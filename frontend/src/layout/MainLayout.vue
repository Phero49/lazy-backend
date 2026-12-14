<template>
  <q-layout view="hHh LpR fFf" class="bg-dark-page text-grey-5">
    <!-- Sleek Top Header -->
 <AppHeader/>
    <q-drawer
      side="left"
      flat
      v-model="store.isExplorerOpen"
      :width="$q.screen.width * 0.3"
      :breakpoint="500"
      content-class="bg-grey-3"
    >
      <MainNav />
    </q-drawer>
    <q-page-container>
      <q-page >
     <div
  style="z-index: 1000; margin-left: 5px"
  class="fixed q-mb-lg bg-dark-soft border-bottom"
>
  <div class="row no-wrap items-center wails-drag" style="height: 36px">
    <!-- Tabs: take the remaining space and scroll on their own -->
    <div
      class="row no-wrap col tabs-scroll"
      style="min-width: 0; height: 100%; overflow-x: auto; overflow-y: hidden"
    >
      <div
        v-for="tab in store.openedTabs"
        :key="tab.id"
        class="workspace-tab row items-center no-wrap q-px-md transition-base wails-nodrag"
        :class="{ 'active-tab': store.activeTabId === tab.id }"
        style="flex-shrink: 0"
        @click="onTabClick(tab.id, tab.path)"
      >
        <q-icon
          :name="tab.icon || 'bi-file-earmark-code'"
          color="primary"
          size="14px"
          class="q-mr-sm"
        />
        <span
          class="text-caption text-weight-medium"
          :class="store.activeTabId === tab.id ? 'text-white' : 'text-grey-7'"
        >
          {{ tab.label }}
        </span>
        <q-icon
          name="bi-x"
          size="18px"
          class="q-ml-sm text-grey-7 hover-white cursor-pointer close-icon"
          @click.stop="store.closeTab(tab.id)"
        />
      </div>
    </div>


  </div>
</div>
        <!-- Center Workspace -->
        <div style="padding-top: 35px">
          <!-- Workspace Tabs A rea (MAKE THIS THE DRAG HANDLE) -->

      <keep-alive>
         <router-view :key="$route.fullPath" />
      </keep-alive>

        </div>
      </q-page>
    </q-page-container>

    <!-- Professional Status Bar -->
    <q-footer class="bg-dark-soft border-top q-py-xs q-px-md">
      <div class="row items-center no-wrap size-10 text-grey-7">
        <div class="row items-center q-gutter-x-md">
       
          <q-btn
            flat
            dense
            no-caps
            class="project-status-button"
            :disable="!store.currentProject"
            @click="store.showProjectLogs = true"
          >
            <div
              class="status-dot"
              :class="{
                starting: store.projectStatus === 'starting',
                online: store.projectStatus === 'running',
                stopped: store.projectStatus === 'stopped' || store.projectStatus === 'idle',
                error: store.projectStatus === 'error',
              }"
            />
            <span class="q-ml-xs">
              {{
                store.projectStatus === 'starting'
                  ? 'Project: Starting'
                  : store.projectStatus === 'running'
                    ? 'Project: Running'
                    : store.projectStatus === 'stopped'
                      ? 'Project: Stopped'
                      : store.projectStatus === 'error'
                        ? 'Project: Error'
                        : 'Project: Not running'
              }}
            </span>
            <q-tooltip>View project logs</q-tooltip>
          </q-btn>
          <div class="row items-center q-gutter-x-xs">
            <div
              class="status-dot"
              :class="apiPluginName === 'Not running' ? 'stopped' : 'online'"
            />
            <span>API: {{ apiPluginName }}</span>
          </div>
          <div class="row items-center q-gutter-x-xs">
            <div
              class="status-dot"
              :class="databasePluginName === 'Not running' ? 'stopped' : 'online'"
            />
            <span>Database: {{ databasePluginName }}</span>
          </div>
          
        </div>
        <q-space />
        <div class="row items-center q-gutter-x-md">
         
          <q-icon name="bi-bell-fill" size="12px" color="primary" />
        </div>
      </div>
    </q-footer>
  </q-layout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRouter, useRoute } from "vue-router";
import MainNav from "../components/MainNav.vue";
import { useAppContextStore } from "../store/appContext";
import { Events } from "@wailsio/runtime";
import { useQuasar } from "quasar";
import { io } from "#/wailsjs/go/models.js";
import AppHeader from "~/components/appHeader.vue";
import { ListProjects } from "#/bindings/lazy-backend/services/projectsservice";
import { getRecentProjects } from "~/utils/recentProjects";
const router = useRouter();
const route = useRoute();
const store = useAppContextStore();
const apiPluginName = computed(() => {
  const plugin = store.activePlugins.api;
  return plugin && store.runningPluginNames.includes(plugin.name) ? plugin.name : "Not running";
});
const databasePluginName = computed(() => {
  const plugin = store.activePlugins.database;
  return plugin && store.runningPluginNames.includes(plugin.name) ? plugin.name : "Not running";
});
const search = ref("");
const $q = useQuasar()
Events.On("plugin:error", (event) => {
  const { name, reason } = event.data as { name: string; reason: string };
  if (name) {
    store.runningPluginNames = store.runningPluginNames.filter((pluginName) => pluginName !== name);
  }
  $q.notify({ message: `[devserver] ❌ Plugin ${name}: ${reason}`, type: "negative", color: "red-8", icon: "warning" });
})

Events.On("plugin:started", (event) => {
  const name = event.data as string;
  if (!store.runningPluginNames.includes(name)) {
    store.runningPluginNames.push(name)
  }
})

Events.On("plugin:stopped", (event) => {
  const name = event.data as string;
  store.runningPluginNames = store.runningPluginNames.filter((pluginName) => pluginName !== name)
  if (store.activePlugins.api?.name === name) {
    store.activePlugins.api = null
  }
  if (store.activePlugins.database?.name === name) {
    store.activePlugins.database = null
  }
})

Events.On("pluginRegistered", (event) => {
  const { name, port, plugin } = event.data as {
    name: string;
    port: string;
    plugin: io.PluginManifestSchema;
  };
  const pluginType = plugin.type === "database" ? "database" : "api";
  store.activePlugins[pluginType] = {
    name,
    port,
    plugin,
  }
})
const onTabClick = (tabId: string, path: string) => {
  store.setActiveTab(tabId);
  router.push({ path, force: true });
};

// Keep active tab ID in sync with the current URL path
watch(
  () => route.fullPath,
  (newPath) => {
    const matchingTab = store.openedTabs.find((tab) => tab.path === newPath);
    if (matchingTab && store.activeTabId !== matchingTab.id) {
      store.setActiveTab(matchingTab.id);
    }
  },
  { immediate: true },
);

onMounted(async () => {
  if (store.currentProject) return;

  try {
    const availableProjects = await ListProjects();
    const recentProject = getRecentProjects().find((name) =>
      availableProjects?.includes(name),
    );
    if (!recentProject) return;

    await store.setCurrentProject(recentProject);
    await router.push("/");
  } catch (error) {
    $q.notify({
      type: "negative",
      message: `Could not restore the last project: ${String(error)}`,
    });
  }
});
</script>

<style lang="scss" scoped>

.bg-dark-page {
  background: #050505;
}

.bg-dark-soft {
  background: #0d0d0d;
}

.border-bottom {
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
}

.border-right {
  border-right: 1px solid rgba(255, 255, 255, 0.05);
}

.border-left {
  border-left: 1px solid rgba(255, 255, 255, 0.05);
}

.border-top {
  border-top: 1px solid rgba(255, 255, 255, 0.05);
}

.app-logo {
  width: 32px;
  height: 32px;
  background: rgba(var(--q-primary), 0.1);
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(var(--q-primary), 0.2);
}

.tracking-m {
  letter-spacing: 0.1em;
}

.tracking-xl {
  letter-spacing: 0.2em;
}

.size-12 {
  font-size: 12px;
}

.size-9 {
  font-size: 9px;
}

.size-10 {
  font-size: 10px;
}

.search-input {
  width: 340px;

  :deep(.q-field__control) {
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.03) !important;
    border: 1px solid rgba(255, 255, 255, 0.05);

    &:hover {
      border-color: rgba(var(--q-primary), 0.3);
    }

    &:focus-within {
      border-color: var(--q-primary);
    }
  }

  :deep(.q-field__native) {
    font-size: 11px;
  }
}

.workspace-tab {
  border-right: 1px solid rgba(255, 255, 255, 0.05);
  cursor: pointer;
  transition: background 0.2s;

  &:hover {
    background: rgba(255, 255, 255, 0.02);
  }

  &.active-tab {
    background: #050505;
    border-top: 2px solid var(--q-primary);

    span {
      color: #fff;
    }
  }
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;

  &.online {
    background: var(--q-primary);
    box-shadow: 0 0 8px var(--q-primary);
  }

  &.starting {
    background: #f0b429;
    box-shadow: 0 0 8px #f0b429;
  }

  &.stopped {
    background: #7d8394;
  }

  &.error {
    background: #e5484d;
    box-shadow: 0 0 8px #e5484d;
  }
}

.project-status-button {
  min-height: 20px;
  color: #c9cdd8;
  font-size: 10px;
}

.border-grey {
  border: 1px solid rgba(255, 255, 255, 0.1);
}

.hover-white:hover {
  color: #fff !important;
}
</style>

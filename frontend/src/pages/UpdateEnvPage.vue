<template>
  <div class="column no-wrap">
    <div class="q-pa-lg full-height column no-wrap">
      <!-- Header with Comment Style -->
      <div class="row items-center justify-between q-mb-md">
        <div class="text-mono text-comment text-weight-bold tracking-tight">
          # {{ envType.toUpperCase() }} Configuration
        </div>
        <q-btn
          flat
          round
          dense
          icon="bi-plus-circle"
          class="text-comment"
          @click="addNewKey"
        >
          <q-tooltip>Add New Key-Value Pair</q-tooltip>
        </q-btn>
      </div>

      <div class="row items-center q-mb-sm q-pl-md text-mono">
        <span class="text-comment q-mr-sm"># Profile:</span>
        <q-input
          v-model="configName"
          dark
          dense
          borderless
          placeholder="ConnectionName"
          input-class="text-mono text-key text-weight-bold"
          class="editor-input col"
        />
      </div>

      <!-- Key-Value List -->
      <q-scroll-area class="q-pr-md" style="height: calc(100vh - 420px)">
        <div class="q-pl-md">
          <div
            v-for="(item, index) in items"
            :key="index"
            class="row items-start q-mb-sm no-wrap group"
          >
            <div class="q-mr-sm text-grey-9 text-mono select-none line-number">
              {{ (index + 1).toString().padStart(2, "0") }}
            </div>

            <!-- Key Editor -->
            <div class="key-column">
              <q-input
                v-model="item.key"
                dark
                dense
                borderless
                placeholder="KEY"
                input-class="text-mono text-key padding-none"
                class="editor-input"
              />
            </div>

            <div class="text-mono text-punctuation q-px-sm">=</div>

            <!-- Value Editor -->
            <div class="col">
              <q-input
                v-model="item.value"
                dark
                dense
                borderless
                placeholder='"VALUE"'
                input-class="text-mono text-value padding-none"
                class="editor-input"
              />
            </div>

            <!-- Delete Action -->
            <q-btn
              flat
              round
              dense
              icon="bi-x"
              color="red-5"
              size="md"
              class="q-ml-sm opacity-0 group-hover-opacity-100 transition-base"
              @click="removeItem(index)"
            />
          </div>
        </div>
      </q-scroll-area>

      <!-- Footer Actions -->
      <div class="row reverse q-mt-lg">
        <q-btn
          unelevated
          color="primary"
          label="Save to Environment"
          class="border-radius-md"
          no-caps
          :loading="saving"
          @click="saveChanges"
        />
        <q-btn
          flat
          label="Discard"
          color="grey-7"
          class="q-mr-sm"
          no-caps
          @click="discardChanges"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useQuasar } from "quasar";
import { GetProjectEnv, SaveProjectEnv } from "../../bindings/lazy-backend/services/projectsservice";
import { useAppContextStore } from "../store/appContext";
import { EnvTypes } from "..";

const route = useRoute();
const router = useRouter();
const $q = useQuasar();
const store = useAppContextStore();

const props = defineProps<{
  type?: EnvTypes;
  inDialog?: boolean;
}>();
const emit = defineEmits<{ close: [] }>();
const envType = computed(() => props.type ?? (route.params.type as string) ?? "General");
const configName = ref("");
const items = ref<{ key: string; value: string }[]>([]);
const saving = ref(false);

const defaultItems = (type: string) => {
  const normalizedType = type.toLowerCase();
  if (normalizedType === "api keys" || normalizedType === "api key") {
    return [{ key: "API_KEY", value: '"your_api_key_here"' }];
  }
  if (normalizedType === "database") {
    return [
      { key: "host", value: '"localhost"' },
      { key: "port", value: "3306" },
      { key: "user", value: '"root"' },
      { key: "password", value: '""' },
      { key: "database", value: '""' },
      { key: "timeout", value: "5000" },
      { key: "ssl", value: "false" },
    ];
  }
  if (normalizedType === "ssh") {
    return [
      { key: "host", value: '""' },
      { key: "port", value: "22" },
      { key: "user", value: '"root"' },
      { key: "keyPath", value: '"~/.ssh/id_rsa"' },
      { key: "passphrase", value: '""' },
    ];
  }
  return [
    { key: "SERVER_PORT", value: "8080" },
    { key: "DEBUG_MODE", value: "true" },
  ];
};

watch(
  envType,
  (type) => {
    configName.value = `${type} Config`;
    items.value = defaultItems(type);
  },
  { immediate: true },
);

const addNewKey = () => {
  items.value.push({ key: "NEW_KEY", value: '""' });
};

const removeItem = (index: number) => {
  items.value.splice(index, 1);
};

const saveChanges = async () => {
  if (!store.currentProject) {
    $q.notify({ type: "negative", message: "No project selected" });
    return;
  }
  if (!configName.value) {
    $q.notify({ type: "negative", message: "Configuration name is required" });
    return;
  }

  saving.value = true;
  try {
    const envData = (await GetProjectEnv(store.currentProject)) ?? {
      database: [],
      ssh: [],
      apiKeys: [],
    };

    // Construct the new configuration block
    const configBlock: Record<string, any> = {};
    items.value.forEach((item) => {
      let val: any = item.value;
      // Basic type casting
      if (val === "true") val = true;
      else if (val === "false") val = false;
      else if (!isNaN(Number(val)) && val !== "") val = Number(val);
      else if (val.startsWith('"') && val.endsWith('"'))
        val = val.substring(1, val.length - 1);

      configBlock[item.key] = val;
    });

    // Determine category mapping
    let category = envType.value.toLowerCase();
    if (category === "api key") category = "apiKeys";
    if (category === "database") category = "database";
    if (category === "ssh") category = "ssh";
    if (category === "other env") category = "other";

    if (!envData[category]) envData[category] = [];

    // Add new item in format { "Name": { ...config } }
    const newItem = { [configName.value]: configBlock };
    envData[category].push(newItem);

    await SaveProjectEnv(store.currentProject, envData);

    $q.notify({
      type: "positive",
      message: `Added to ${category} configuration`,
      position: "bottom-right",
    });

    if (props.inDialog) {
      emit("close");
    } else {
      router.back();
    }
  } catch (error) {
    $q.notify({ type: "negative", message: "Failed to save configuration" });
  } finally {
    saving.value = false;
  }
};

const discardChanges = () => {
  if (props.inDialog) {
    emit("close");
  } else {
    router.back();
  }
};
</script>

<style lang="scss" scoped>
.editor-bg {
  background-color: #1e1e1e !important;
}

.text-mono {
  font-family: "Fira Code", "Monaco", "Consolas", monospace !important;
  font-size: 13px;
}

/* VS Code Theming */
.text-comment {
  color: #6a9955;
}

.text-key {
  color: #9cdcfe;
}

.text-value {
  color: #ce9178;
}

.text-punctuation {
  color: #dcdcaa;
}

.line-number {
  width: 24px;
  flex: 0 0 24px;
  text-align: right;
  opacity: 0.45;
}

.key-column {
  width: 35%;
  flex: 0 0 35%;
}

.padding-none {
  padding: 0 !important;
}

.editor-input {
  :deep(.q-field__control) {
    min-height: unset;
    height: 32px;
  }

  :deep(.q-field__native) {
    padding: 0 4px;

    &::placeholder {
      opacity: 0.3;
    }
  }
}

.border-radius-md {
  border-radius: 8px;
}

.opacity-0 {
  opacity: 0;
}

.group:hover .group-hover-opacity-100 {
  opacity: 1;
}

.transition-base {
  transition: all 0.2s ease;
}

.tracking-tight {
  letter-spacing: -0.02em;
}

/* Hide scrollbar for the line numbers */
.select-none {
  user-select: none;
}
</style>

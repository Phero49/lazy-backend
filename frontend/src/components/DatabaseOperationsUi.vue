<template>
  <block-unit-wrapper type="database" :hide-toggle-btn="blockIndex > 0" :scope="scope">
    <template #header-extend-left>
      <div>
        <q-icon name="bi-table" class="q-mr-sm" color="grey-6" />
        {{ dbOperation.name || "step name" }}
      </div>
    </template>
    <template #header-extend-right>
      <q-btn dense flat icon="more_horiz" class="q-mr-sm" aria-label="Database operation actions">
        <q-menu>
          <q-list>
            <q-item clickable v-close-popup @click="testOperation">
              <q-item-section>Test operation</q-item-section>
            </q-item>
            <q-separator />
            <q-item clickable v-close-popup @click="deleteOperation">
              <q-item-section>Delete operation</q-item-section>
            </q-item>
          </q-list>
        </q-menu>
      </q-btn>
    </template>

    <div class="row items-center q-col-gutter-x-md bg-dark-page q-pa-sm rounded-borders">
      <div class="col-4">
        <q-input
          v-model="dbOperation.name"
          dense
          filled
          label="Action name"
          placeholder="e.g., get_user"
          @blur="appContext.saveApi()"
        />
      </div>
      <div class="col-4">
        <q-select
          v-model="dbOperation.databaseAction"
          dense
          filled
          emit-value
          map-options
          :options="actionOptions"
          label="Database action"
          @update:model-value="appContext.saveApi()"
        />
      </div>
    </div>

    <SelectOperation
      v-if="dbOperation.databaseAction === 'SELECT'"
      :index="index"
      :end-point-data="endPointData"
      :db-operation="dbOperation"
      @update-payload="emits('updatePayload', $event)"
    />
    <InsertOperation
      v-else-if="dbOperation.databaseAction === 'INSERT'"
      :db-operation="dbOperation"
      :end-point-data="endPointData"
    />
    <UpdateOperation
      v-else-if="dbOperation.databaseAction === 'UPDATE'"
      :db-operation="dbOperation"
      :end-point-data="endPointData"
    />
    <DeleteOperation
      v-else
      :db-operation="dbOperation"
      :end-point-data="endPointData"
    />
  </block-unit-wrapper>
</template>

<script lang="ts" setup>
import { provide } from "vue";
import type { DatabaseOperations, Routes } from "../store/appContext";
import type { BlockScope } from "..";
import { useAppContextStore } from "../store/appContext";
import { testOperationBlock } from "~/client/api";
import BlockUnitWrapper from "./BlockUnitWrapper.vue";
import DeleteOperation from "./DeleteOperation.vue";
import InsertOperation from "./InsertOperation.vue";
import SelectOperation from "./SelectOperation.vue";
import UpdateOperation from "./UpdateOperation.vue";

const props = defineProps<{
  index: number;
  endPointData: Routes;
  dbOperation: DatabaseOperations;
  blockIndex: number;
  scope: BlockScope;
}>();
const emits = defineEmits<{ updatePayload: [boolean] }>();
const appContext = useAppContextStore();
const actionOptions = [
  { label: "Read data (SELECT)", value: "SELECT" },
  { label: "Update data (UPDATE)", value: "UPDATE" },
  { label: "Delete data (DELETE)", value: "DELETE" },
  { label: "Insert data (INSERT)", value: "INSERT" },
];

provide("indexPosition", () => ({
  operationIndex: props.index,
  blockIndex: props.blockIndex,
}));
provide("useOperationInfo", () => ({
  index: props.index,
  routeData: props.endPointData,
  dbOperation: props.dbOperation,
}));

function testOperation() {
  testOperationBlock();
}

function deleteOperation() {
  // The parent operation list currently owns deletion of operation blocks.
}
</script>

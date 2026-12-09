<template>
  <div class="bg-dark-page q-pa-md rounded-borders" style="border: 1px solid rgba(255, 255, 255, 0.05)">
    <div class="row items-center q-col-gutter-md">
      <div class="col-12 col-md-4">
        <q-select
          :model-value="targetTable"
          :options="options.getTables"
          dense
          filled
          clearable
          label="Target table"
          @update:model-value="setTargetTable"
        />
      </div>
      <div v-if="mode !== 'INSERT'" class="col">
        <div class="text-caption text-grey-5">
          {{ mode === "UPDATE" ? "Choose the rows to update and their new values." : "Choose the rows to delete." }}
        </div>
      </div>
    </div>

    <template v-if="mode !== 'DELETE'">
      <q-separator dark class="q-my-md" />
      <div class="text-caption text-grey-5 text-uppercase text-bold q-mb-sm">
        {{ mode === "INSERT" ? "Values to insert" : "Values to update" }}
      </div>
      <div v-if="!targetTable" class="text-caption text-grey-7">
        Select a target table to configure column values.
      </div>
      <div
        v-for="(entry, entryIndex) in dbOperation.query.values || []"
        :key="entryIndex"
        class="row items-center q-col-gutter-sm q-mb-sm"
      >
        <div class="col-12 col-md-3">
          <q-select
            v-model="entry.column"
            :options="options.getTableColumns(targetTable)"
            dense
            filled
            label="Column"
            @update:model-value="save"
          />
        </div>
        <div class="col-12 col-md-2">
          <q-select
            v-model="entry.source"
            :options="valueSources"
            emit-value
            map-options
            dense
            filled
            label="Value source"
            @update:model-value="save"
          />
        </div>
        <div class="col">
          <q-select
            v-if="entry.source === 'payload'"
            v-model="entry.value"
            :options="payloadFields"
            dense
            filled
            label="Payload field"
            :disable="payloadFields.length === 0"
            @update:model-value="save"
          >
            <template #no-option>
              <q-item><q-item-section class="text-grey">No payload fields defined</q-item-section></q-item>
            </template>
          </q-select>
          <q-input
            v-else
            v-model="entry.value"
            dense
            filled
            label="Static value"
            @blur="save"
          />
        </div>
        <div class="col-auto">
          <q-btn flat round dense icon="delete" color="negative" aria-label="Remove value" @click="removeValue(entryIndex)" />
        </div>
      </div>
      <div
        v-if="targetTable && (dbOperation.query.values?.length ?? 0) === 0"
        class="text-caption text-grey-7"
      >
        Add at least one column and map it to a payload field or static value.
      </div>
      <div class="q-mt-sm">
        <q-btn
          dense
          flat
          no-caps
          icon="bi-plus"
          label="Add column"
          :disable="!targetTable"
          @click="addValue"
        />
      </div>
    </template>

    <q-separator dark class="q-my-md" />
    <div class="row items-center justify-between">
      <div>
        <div class="text-caption text-grey-5 text-uppercase text-bold">Conditions</div>
        <div class="text-caption text-grey-7">
          {{ dbOperation.query.where.length ? `${dbOperation.query.where.length} condition(s)` : "No conditions" }}
        </div>
      </div>
      <q-btn dense flat no-caps icon="edit" label="Configure conditions" :disable="!targetTable">
        <q-menu>
          <div class="text-center q-py-sm text-bold">Build filter condition</div>
          <where-builder
            v-if="targetTable"
            :condition="dbOperation.query.where"
            :tables="[targetTable]"
            :payload="endPointData.data?.payload ?? []"
            @close="setConditions"
          />
        </q-menu>
      </q-btn>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useAppContextStore } from "../store/appContext";
import type { DatabaseOperations, Routes } from "../store/appContext";
import type { Condition } from "..";
import { useOptions } from "../store/optionsRegistry";
import WhereBuilder from "./WhereBuilder.vue";

const props = defineProps<{
  dbOperation: DatabaseOperations;
  endPointData: Routes;
  mode: "INSERT" | "UPDATE" | "DELETE";
}>();

props.dbOperation.query.tables ??= [];
props.dbOperation.query.columns ??= [];
props.dbOperation.query.where ??= [];

const appContext = useAppContextStore();
const options = useOptions();
const valueSources = [
  { label: "Request payload", value: "payload" },
  { label: "Static value", value: "static" },
];
const targetTable = computed(() => props.dbOperation.query.tables[0]?.table ?? "");
const payloadFields = computed(() =>
  (props.endPointData.data?.payload ?? []).map((field) => field.fieldName),
);

function save() {
  appContext.saveApi();
}

function setTargetTable(table: string | null) {
  props.dbOperation.query.tables = table ? [{ table }] : [];
  props.dbOperation.query.values = [];
  props.dbOperation.query.where = [];
  save();
}

function addValue() {
  (props.dbOperation.query.values ??= []).push({
    column: "",
    source: "payload",
    value: "",
  });
  save();
}

function removeValue(index: number) {
  props.dbOperation.query.values?.splice(index, 1);
  save();
}

function setConditions(conditions: Condition[]) {
  props.dbOperation.query.where = conditions;
  save();
}
</script>

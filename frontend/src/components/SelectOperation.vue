<template>
  <div
    class="row items-center q-col-gutter-x-md bg-dark-page q-pa-sm rounded-borders"
    style="border: 1px solid rgba(255, 255, 255, 0.05)"
  >
    <div class="col row items-center justify-end q-gutter-x-sm">
      <q-input
        v-model="startAt"
        style="width: 110px"
        :disable="pagination"
        dense
        filled
        :type="pagination ? 'text' : 'number'"
        label="Skip items"
      >
        <q-tooltip v-if="pagination" class="bg-black">{{ startAt }}</q-tooltip>
      </q-input>
      <q-input
        v-if="!pagination"
        v-model="endAt"
        style="width: 110px"
        dense
        filled
        type="number"
        label="Limit to"
      />
      <q-input
        v-else
        v-model="batch"
        style="width: 110px"
        dense
        filled
        type="number"
        label="Batch size"
      />
      <q-checkbox
        v-model="pagination"
        left-label
        label="Paginate"
        @update:model-value="onPagination"
      >
        <q-tooltip>Enable page-by-page loading</q-tooltip>
      </q-checkbox>
    </div>
  </div>

  <div
    class="bg-dark-page q-pa-md rounded-borders"
    style="border: 1px solid rgba(255, 255, 255, 0.05)"
  >
    <div class="q-mb-sm">
      <div class="text-caption text-grey-5 text-uppercase text-bold q-mb-xs">
        From table(s)
      </div>
      <div class="row q-mb-md items-center">
        <div
          v-for="(table, tableIndex) in dbOperation.query.tables"
          :key="'table-' + tableIndex"
          class="row items-center"
        >
          <q-chip
            :icon-remove="biXCircleFill"
            removable
            dense
            clickable
            @remove="removeTable(tableIndex, table.table)"
            :label="table.table"
          />
          <q-btn
            v-if="dbOperation.query.tables[tableIndex + 1]"
            unelevated
            dense
            class="q-mx-sm"
            padding="0px 3px"
            color="blue-grey-10"
            :icon="mdiSetAll"
          >
            <q-popup-proxy>
              <q-card flat class="my-card q-pa-sm" style="min-width: 330px">
                <div v-if="dbOperation.query.tables[tableIndex + 1].join">
                  <build-join
                    :data="dbOperation.query.tables[tableIndex + 1].join"
                    :table-to-join="dbOperation.query.tables[tableIndex + 1].table"
                    :operation-index="index"
                    :table-index="tableIndex + 1"
                    :tables-available-to-join-with="
                      dbOperation.query.tables.map((entry) => entry.table).slice(0, tableIndex + 1)
                    "
                  />
                  <div class="text-center q-py-sm q-pt-md">
                    <q-btn
                      label="Add join condition"
                      color="grey-9"
                      size="sm"
                      no-caps
                      unelevated
                      @click="
                        addJoinCondition(
                          tableIndex + 1,
                          dbOperation.query.tables[tableIndex].table,
                          dbOperation.query.tables[tableIndex + 1].table,
                        )
                      "
                    />
                  </div>
                </div>
              </q-card>
            </q-popup-proxy>
          </q-btn>
        </div>
        <q-btn
          dense
          push
          color="grey-10"
          icon="bi-plus"
          size="sm"
          class="q-px-sm"
          label="Add table"
          no-caps
        >
          <q-menu>
            <q-list style="min-width: 120px">
              <custom-selector @updated="addTable" :options="options.getTables" />
            </q-list>
          </q-menu>
        </q-btn>
      </div>
    </div>

    <q-separator dark class="q-my-sm" style="opacity: 0.1" />

    <div>
      <div class="text-caption text-grey-5 text-uppercase text-bold q-mb-xs">
        Get output columns
      </div>
      <div class="row items-center q-gutter-sm">
        <div v-for="(column, columnIndex) in dbOperation.query.columns" :key="'col-' + columnIndex">
          <q-chip
            flat
            :label="column.alias || column.column"
            dense
            removable
            clickable
            :icon-remove="biXCircleFill"
            @remove="removeColumn(columnIndex)"
          >
            <q-menu context-menu @hide="appContext.saveApi()">
              <column-attributes-selector
                :col-index="columnIndex"
                :column="column"
                :data="{ dbOperation, index, routeData: endPointData }"
              />
            </q-menu>
          </q-chip>
        </div>
        <q-btn color="grey-8" size="sm" dense icon="bi-plus" class="q-px-sm">
          <q-menu anchor="bottom end" self="top start" flat class="no-shadow">
            <select-columns
              @updated="columnsUpdated"
              :tables="dbOperation.query.tables.map((entry) => entry.table)"
            />
          </q-menu>
          <q-menu context-menu>
            <column-attributes-selector
              @close="(column) => dbOperation.query.columns.push(column)"
              :col-index="dbOperation.query.columns.length"
              alias-required
              :column="initColumn"
              :data="{ dbOperation, index, routeData: endPointData }"
            />
          </q-menu>
        </q-btn>
      </div>
    </div>

    <q-separator dark class="q-my-sm" style="opacity: 0.1" />

    <div>
      <div class="text-caption text-grey-5 text-uppercase text-bold q-mb-xs">
        Filters &amp; conditions
      </div>
      <div class="row items-center q-gutter-sm">
        <div
          v-for="(where, whereIndex) in dbOperation.query.where || []"
          :key="'where-' + whereIndex"
          class="row items-center"
        >
          <q-badge v-if="where.operator" color="grey-8" class="q-mx-xs">
            {{ where.operator }}
          </q-badge>
          <span class="text-light-blue text-white dense">
            <span class="text-weight-light text-grey-4 q-mr-xs">{{ where.column.table }}.</span>
            <span class="text-bold">{{ where.column.name }}</span>
            <span class="text-amber-4 text-bold q-mx-sm text-uppercase">{{ where.comparison }}</span>
            <template v-if="where.value.column.table">
              <span class="text-weight-light text-grey-4">{{ where.value.column.table }}.</span>
              {{ where.value.column.name }}
            </template>
            <span v-else-if="where.value.payload" class="text-green-3">
              payload.{{ where.value.payload }}
            </span>
            <span v-else-if="where.value.value" class="text-italic">
              "{{ where.value.value }}"
            </span>
          </span>
        </div>
        <q-btn color="grey-8" size="sm" dense icon="edit" class="q-px-sm">
          <q-menu style="max-width: 80%" flat class="no-shadow">
            <div class="text-center q-py-sm text-bold">Build filter condition</div>
            <where-builder
              v-if="endPointData.data?.payload"
              :condition="dbOperation.query.where"
              :tables="dbOperation.query.tables.map((entry) => entry.table)"
              :payload="endPointData.data.payload"
              @close="addWhereCondition"
            />
          </q-menu>
        </q-btn>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { reactive, ref } from "vue";
import { biXCircleFill } from "@quasar/extras/bootstrap-icons";
import { mdiSetAll } from "@quasar/extras/mdi-v7";
import { useOptions } from "../store/optionsRegistry";
import { DatabaseOperations, Routes, useAppContextStore } from "../store/appContext";
import { Condition } from "..";
import BuildJoin from "./BuildJoin.vue";
import ColumnAttributesSelector from "./columnAttributesSelector.vue";
import CustomSelector from "./customSelector.vue";
import SelectColumns from "./selectColumns.vue";
import WhereBuilder from "./WhereBuilder.vue";

const props = defineProps<{
  index: number;
  endPointData: Routes;
  dbOperation: DatabaseOperations;
}>();
const emits = defineEmits<{ updatePayload: [boolean] }>();
const appContext = useAppContextStore();
const options = useOptions();
const pagination = ref(false);
const startAt = ref("0");
const endAt = ref("10");
const batch = ref(10);
const initColumn = reactive({ column: "", alias: "custom-column", attributes: [] });

function addTable(table: string) {
  const tables = (props.dbOperation.query.tables ??= []);
  tables.push({ table });
  const length = tables.length;
  if (length > 1) {
    const currentEntry = tables[length - 1];
    const previousEntry = tables[length - 2];
    currentEntry.join ??= { conditions: [], joinType: "INNER" };
    addJoinCondition(length - 1, previousEntry.table, table, true);
  }
  appContext.saveApi();
}

function addJoinCondition(tableIndex: number, leftTable: string, rightTable: string, isNew = false) {
  props.dbOperation.query.tables[tableIndex]?.join?.conditions.push({
    leftColumn: "---",
    leftTable,
    right: { source: "column", rightTable, rightColumn: "---" },
    operator: "=",
    ...(isNew ? {} : { logical: "AND" }),
  });
  appContext.saveApi();
}

function addWhereCondition(condition: Condition[]) {
  props.dbOperation.query.where = condition;
  appContext.saveApi();
}

function removeTable(index: number, name: string) {
  props.dbOperation.query.tables.splice(index, 1);
  props.dbOperation.query.columns = props.dbOperation.query.columns.filter(
    (column) => column.column.toLowerCase() !== name.toLowerCase(),
  );
  appContext.saveApi();
}

function removeColumn(index: number) {
  props.dbOperation.query.columns.splice(index, 1);
  appContext.saveApi();
}

function columnsUpdated(column: string, selected: boolean) {
  const columns = (props.dbOperation.query.columns ??= []);
  if (selected) {
    columns.push({ column, alias: "" });
  } else {
    const index = columns.findIndex((entry) => entry.column === column);
    if (index >= 0) columns.splice(index, 1);
  }
  appContext.saveApi();
}

function onPagination(enabled: boolean) {
  startAt.value = enabled ? "payload.query.start_at" : "10";
  emits("updatePayload", enabled);
  appContext.saveApi();
}
</script>

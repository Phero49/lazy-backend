<template>
  <DatabaseMutationForm
    mode="UPDATE"
    :db-operation="dbOperation"
    :end-point-data="endPointData"
  />
</template>

<script setup lang="ts">
import type { DatabaseOperations, Routes } from "../store/appContext";
import DatabaseMutationForm from "./DatabaseMutationForm.vue";

defineProps<{
  dbOperation: DatabaseOperations;
  endPointData: Routes;
}>();
</script>

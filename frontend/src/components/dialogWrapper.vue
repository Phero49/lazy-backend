<template>
 <slot :toggle="toggle"></slot>
 <q-dialog full-height v-model="open" >
   
    <q-card style=" max-width: 700px; max-height: 90vh; width: 100%; overflow-y: auto" flat>
        <div class="text-right">
            <q-btn flat round icon="close" v-close-popup />
        </div>
            <slot name="dialog-content"/>

    </q-card>

 </q-dialog>
</template>

<script lang="ts" setup>
import { ref } from 'vue';

const open = ref(false)
const toggle = ()=>{
    open.value = !open.value
}
</script>

<style>

</style>
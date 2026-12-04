<script setup>
import { defineAsyncComponent } from "vue";
import { useSubGraft } from "@/stores";

const XrayOutboundsView = defineAsyncComponent(() => import("./groups/XrayOutboundsView.vue"));
const PolicyGroupsView = defineAsyncComponent(() => import("./groups/PolicyGroupsView.vue"));

const store = useSubGraft();
</script>

<template>
  <XrayOutboundsView v-if="store.state.project.client === 'xray'" />
  <PolicyGroupsView v-else />
</template>

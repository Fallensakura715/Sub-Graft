<script setup>
import { useSubGraft } from "@/stores";
import XrayOutboundsView from "./groups/XrayOutboundsView.vue";
import PolicyGroupsView from "./groups/PolicyGroupsView.vue";

const store = useSubGraft();
</script>

<template>
  <XrayOutboundsView v-if="store.state.project.client === 'xray'" />
  <PolicyGroupsView v-else />
</template>

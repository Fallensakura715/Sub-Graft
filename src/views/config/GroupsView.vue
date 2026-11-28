<script setup>
import { useStudio } from "@/stores";
import XrayOutboundsView from "./groups/XrayOutboundsView.vue";
import PolicyGroupsView from "./groups/PolicyGroupsView.vue";

const store = useStudio();
</script>

<template>
  <XrayOutboundsView v-if="store.state.project.client === 'xray'" />
  <PolicyGroupsView v-else />
</template>

<script setup>
import { generalLock } from "@/shared/compiler/ios-general.js";
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { getConfigSubViewComponent } from "@/utils/preload.js";
import SectionHeader from "@/components/subgraft/SectionHeader.vue";
import NativeExtensionsPanel from "@/components/subgraft/NativeExtensionsPanel.vue";

const store = useSubGraft();
const locked = computed(() => Boolean(generalLock(store.state.project.client, store.cfg.value.sectionOverrides)));
const activeDns = computed(() =>
  getConfigSubViewComponent("dns", store.state.project.client),
);
</script>

<template>
  <div class="space-y-4">
    <SectionHeader title="DNS" />

    <div class="space-y-4" :inert="locked" :class="{ 'opacity-60': locked }">
      <component :is="activeDns" v-if="activeDns" />

      <NativeExtensionsPanel section-key="dns" title="DNS" />
    </div>
  </div>
</template>

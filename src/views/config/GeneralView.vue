<script setup>
import { generalLock } from "@/shared/compiler/ios-general.js";
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { getConfigSubViewComponent } from "@/utils/preload.js";
import SectionHeader from "@/components/subgraft/SectionHeader.vue";
import NativeExtensionsPanel from "@/components/subgraft/NativeExtensionsPanel.vue";

const store = useSubGraft();
const locked = computed(() => Boolean(generalLock(store.state.project.client, store.cfg.value.sectionOverrides)));
const { t } = useI18n();
const activeGeneral = computed(() =>
  getConfigSubViewComponent("general", store.state.project.client),
);
</script>

<template>
  <div class="space-y-4">
    <SectionHeader :title="t('常规设置', 'General')" />

    <div class="space-y-4" :inert="locked" :class="{ 'opacity-60': locked }">
      <component :is="activeGeneral" v-if="activeGeneral" />

      <NativeExtensionsPanel section-key="general" :title="t('常规设置', 'General')" />
    </div>
  </div>
</template>

<script setup>
import { defineAsyncComponent } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { isSingboxClient } from "@/shared/model.js";
import SectionHeader from "@/components/subgraft/SectionHeader.vue";
import NativeExtensionsPanel from "@/components/subgraft/NativeExtensionsPanel.vue";

const ClashGeneral = defineAsyncComponent(() => import("./general/ClashGeneral.vue"));
const SingboxGeneral = defineAsyncComponent(() => import("./general/SingboxGeneral.vue"));
const XrayGeneral = defineAsyncComponent(() => import("./general/XrayGeneral.vue"));
const IosGeneral = defineAsyncComponent(() => import("./general/IosGeneral.vue"));

const store = useSubGraft();
const { t } = useI18n();
</script>

<template>
  <div class="space-y-4">
    <SectionHeader :title="t('常规设置', 'General')" />

    <ClashGeneral v-if="store.state.project.client === 'clash'" />
    <SingboxGeneral v-else-if="isSingboxClient(store.state.project.client)" />
    <XrayGeneral v-else-if="store.state.project.client === 'xray'" />
    <IosGeneral v-else />

    <NativeExtensionsPanel section-key="general" :title="t('常规设置', 'General')" />
  </div>
</template>

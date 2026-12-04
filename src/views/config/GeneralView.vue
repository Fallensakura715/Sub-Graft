<script setup>
import { defineAsyncComponent } from "vue";
import { useSubGraft } from "@/stores";
import SectionHeader from "@/components/subgraft/SectionHeader.vue";
import NativeExtensionsPanel from "@/components/subgraft/NativeExtensionsPanel.vue";

const ClashGeneral = defineAsyncComponent(() => import("./general/ClashGeneral.vue"));
const SingboxGeneral = defineAsyncComponent(() => import("./general/SingboxGeneral.vue"));
const XrayGeneral = defineAsyncComponent(() => import("./general/XrayGeneral.vue"));
const IosGeneral = defineAsyncComponent(() => import("./general/IosGeneral.vue"));

const store = useSubGraft();
</script>

<template>
  <div class="space-y-4">
    <SectionHeader title="常规设置" />

    <ClashGeneral v-if="store.state.project.client === 'clash'" />
    <SingboxGeneral v-else-if="store.state.project.client === 'singbox'" />
    <XrayGeneral v-else-if="store.state.project.client === 'xray'" />
    <IosGeneral v-else />

    <NativeExtensionsPanel section-key="general" title="常规设置" />
  </div>
</template>

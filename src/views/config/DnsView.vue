<script setup>
import { defineAsyncComponent } from "vue";
import { useSubGraft } from "@/stores";
import { isSingboxClient } from "@/shared/model.js";
import SectionHeader from "@/components/subgraft/SectionHeader.vue";
import NativeExtensionsPanel from "@/components/subgraft/NativeExtensionsPanel.vue";

const SingboxDns = defineAsyncComponent(() => import("./dns/SingboxDns.vue"));
const ClashDns = defineAsyncComponent(() => import("./dns/ClashDns.vue"));
const XrayDns = defineAsyncComponent(() => import("./dns/XrayDns.vue"));
const IosDns = defineAsyncComponent(() => import("./dns/IosDns.vue"));

const store = useSubGraft();
</script>

<template>
  <div class="space-y-4">
    <SectionHeader title="DNS" />

    <SingboxDns v-if="isSingboxClient(store.state.project.client)" />
    <ClashDns v-else-if="store.state.project.client === 'clash'" />
    <XrayDns v-else-if="store.state.project.client === 'xray'" />
    <IosDns v-else />

    <NativeExtensionsPanel section-key="dns" title="DNS" />
  </div>
</template>

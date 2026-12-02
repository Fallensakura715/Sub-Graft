<script setup>
import { useSubGraft } from "@/stores";
import SectionHeader from "@/components/subgraft/SectionHeader.vue";
import NativeExtensionsPanel from "@/components/subgraft/NativeExtensionsPanel.vue";
import SingboxDns from "./dns/SingboxDns.vue";
import MihomoDns from "./dns/MihomoDns.vue";
import XrayDns from "./dns/XrayDns.vue";
import IosDns from "./dns/IosDns.vue";

const store = useSubGraft();
</script>

<template>
  <div class="space-y-4">
    <SectionHeader title="DNS" />

    <SingboxDns v-if="store.state.project.client === 'singbox'" />
    <MihomoDns v-else-if="store.state.project.client === 'mihomo'" />
    <XrayDns v-else-if="store.state.project.client === 'xray'" />
    <IosDns v-else />

    <NativeExtensionsPanel section-key="dns" title="DNS" />
  </div>
</template>

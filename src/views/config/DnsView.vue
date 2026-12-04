<script setup>
import { useSubGraft } from "@/stores";
import SectionHeader from "@/components/subgraft/SectionHeader.vue";
import NativeExtensionsPanel from "@/components/subgraft/NativeExtensionsPanel.vue";
import SingboxDns from "./dns/SingboxDns.vue";
import ClashDns from "./dns/ClashDns.vue";
import XrayDns from "./dns/XrayDns.vue";
import IosDns from "./dns/IosDns.vue";

const store = useSubGraft();
</script>

<template>
  <div class="space-y-4">
    <SectionHeader title="DNS" />

    <SingboxDns v-if="store.state.project.client === 'singbox'" />
    <ClashDns v-else-if="store.state.project.client === 'clash'" />
    <XrayDns v-else-if="store.state.project.client === 'xray'" />
    <IosDns v-else />

    <NativeExtensionsPanel section-key="dns" title="DNS" />
  </div>
</template>

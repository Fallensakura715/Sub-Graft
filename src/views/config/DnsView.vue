<script setup>
import { useStudio } from "@/stores";
import SectionHeader from "@/components/studio/SectionHeader.vue";
import NativeExtensionsPanel from "@/components/studio/NativeExtensionsPanel.vue";
import SingboxDns from "./dns/SingboxDns.vue";
import MihomoDns from "./dns/MihomoDns.vue";
import XrayDns from "./dns/XrayDns.vue";
import IosDns from "./dns/IosDns.vue";

const store = useStudio();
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

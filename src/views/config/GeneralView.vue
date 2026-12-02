<script setup>
import { useSubGraft } from "@/stores";
import SectionHeader from "@/components/subgraft/SectionHeader.vue";
import NativeExtensionsPanel from "@/components/subgraft/NativeExtensionsPanel.vue";
import MihomoGeneral from "./general/MihomoGeneral.vue";
import SingboxGeneral from "./general/SingboxGeneral.vue";
import XrayGeneral from "./general/XrayGeneral.vue";
import IosGeneral from "./general/IosGeneral.vue";

const store = useSubGraft();
</script>

<template>
  <div class="space-y-4">
    <SectionHeader title="常规设置" />

    <MihomoGeneral v-if="store.state.project.client === 'mihomo'" />
    <SingboxGeneral v-else-if="store.state.project.client === 'singbox'" />
    <XrayGeneral v-else-if="store.state.project.client === 'xray'" />
    <IosGeneral v-else />

    <NativeExtensionsPanel section-key="general" title="常规设置" />
  </div>
</template>

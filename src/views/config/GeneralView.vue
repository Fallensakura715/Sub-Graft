<script setup>
import { useStudio } from "@/stores";
import SectionHeader from "@/components/studio/SectionHeader.vue";
import NativeExtensionsPanel from "@/components/studio/NativeExtensionsPanel.vue";
import MihomoGeneral from "./general/MihomoGeneral.vue";
import SingboxGeneral from "./general/SingboxGeneral.vue";
import XrayGeneral from "./general/XrayGeneral.vue";
import IosGeneral from "./general/IosGeneral.vue";

const store = useStudio();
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

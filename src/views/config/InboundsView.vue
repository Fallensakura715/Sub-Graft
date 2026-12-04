<script setup>
import { computed, defineAsyncComponent } from "vue";
import { useSubGraft } from "@/stores";
import { CLIENTS } from "@/shared/model.js";
import SectionHeader from "@/components/subgraft/SectionHeader.vue";
import UiPanel from "@/components/ui/UiPanel.vue";
import NativeExtensionsPanel from "@/components/subgraft/NativeExtensionsPanel.vue";

const SingboxInbounds = defineAsyncComponent(() => import("./inbounds/SingboxInbounds.vue"));
const ClashInbounds = defineAsyncComponent(() => import("./inbounds/ClashInbounds.vue"));
const XrayInbounds = defineAsyncComponent(() => import("./inbounds/XrayInbounds.vue"));

const store = useSubGraft();
const client = computed(() => store.state.project.client);
</script>

<template>
  <div class="space-y-4">
    <SectionHeader title="入站" />

    <SingboxInbounds v-if="client === 'singbox'" />
    <ClashInbounds v-else-if="client === 'clash'" />
    <XrayInbounds v-else-if="client === 'xray'" />
    <UiPanel v-else :title="`${CLIENTS[client].name} 网络接管`" raw-title>
      <p class="text-sm text-muted">
        此客户端由应用管理系统 VPN 与本地代理监听。本编辑器不会向它写入 tun 或 mixed-in 对象。
      </p>
    </UiPanel>

    <NativeExtensionsPanel
      v-if="['clash', 'singbox', 'xray'].includes(client)"
      section-key="inbounds"
      title="入站"
    />
  </div>
</template>

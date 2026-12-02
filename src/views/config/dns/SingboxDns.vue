<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import UiTabs from "@/components/ui/UiTabs.vue";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";
import SingboxDnsServersTab from "./SingboxDnsServersTab.vue";
import SingboxDnsRulesTab from "./SingboxDnsRulesTab.vue";

const store = useSubGraft();
const d = computed(() => store.cfg.value.dns);

const activeTab = computed({
  get: () => store.currentTab("singbox-dns", "general"),
  set: (v) => store.setTab("singbox-dns", v),
});

const serverTags = computed(() => d.value.servers.map((s) => s.tag));
</script>

<template>
  <div class="space-y-4">
    <UiTabs
      v-model="activeTab"
      aria-label="DNS 配置"
      :tabs="[
        ['general', '默认设置'],
        ['servers', 'DNS 服务器'],
        ['rules', 'DNS 规则'],
      ]"
    />

    <Transition name="subgraft-tab" mode="out-in">
      <!-- Defaults tab -->
      <UiPanel v-if="activeTab === 'general'" key="general" title="默认解析设置">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField
            label="默认服务器 · final"
            :model-value="d.final"
            :options="serverTags"
            dropdown
            @update:model-value="d.final = $event"
            @commit="store.save({ markCustom: true })"
          />
          <UiField
            label="查询超时 · timeout"
            :model-value="d.timeout"
            placeholder="例如 5s（可选）"
            @update:model-value="d.timeout = $event"
            @typing="store.saveTyping('sbd.to', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="客户端子网 · client_subnet"
            :model-value="d.clientSubnet"
            placeholder="例如 1.0.1.0/24（可选）"
            @update:model-value="d.clientSubnet = $event"
            @typing="store.saveTyping('sbd.cs', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="缓存容量 · cache_capacity"
            :model-value="d.cacheCapacity"
            type="number"
            placeholder="留空使用内核默认"
            @update:model-value="d.cacheCapacity = $event"
            @typing="store.saveTyping('sbd.cap', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="解析策略 · strategy"
            :model-value="d.strategy || ''"
            :options="['as_is', 'prefer_ipv4', 'prefer_ipv6', 'ipv4_only', 'ipv6_only']"
            inline
            omit-value="as_is"
            @update:model-value="d.strategy = $event"
            @commit="store.save({ markCustom: true })"
          />
        </div>

        <UiToggleRow
          label="禁用 DNS 缓存 · disable_cache"
          :model-value="Boolean(d.cache)"
          invert
          @update:model-value="d.cache = $event; store.save({ markCustom: true })"
        />
        <UiToggleRow
          label="反向映射 · reverse_mapping"
          :model-value="Boolean(d.reverse)"
          @update:model-value="d.reverse = $event; store.save({ markCustom: true })"
        />
        <UiToggleRow
          label="乐观缓存 · optimistic"
          :model-value="Boolean(d.optimistic)"
          @update:model-value="d.optimistic = $event; store.save({ markCustom: true })"
        />
        <UiToggleRow
          label="禁用缓存过期 · disable_expire"
          :model-value="Boolean(d.disableExpire)"
          @update:model-value="d.disableExpire = $event; store.save({ markCustom: true })"
        />
      </UiPanel>

      <SingboxDnsServersTab v-else-if="activeTab === 'servers'" key="servers" />

      <SingboxDnsRulesTab v-else key="rules" :server-tags="serverTags" />
    </Transition>
  </div>
</template>

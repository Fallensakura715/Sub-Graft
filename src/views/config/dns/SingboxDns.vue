<script setup>
import { blockedCacheFields } from "@/shared/model/singbox-capabilities.js";
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { activeDnsServerTags } from "@/utils/singbox-options.js";
import UiTabs from "@/components/ui/UiTabs.vue";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";
import SingboxDnsServersTab from "./SingboxDnsServersTab.vue";
import SingboxDnsRulesTab from "./SingboxDnsRulesTab.vue";

const store = useSubGraft();
const { t } = useI18n();
const d = computed(() => store.cfg.value.dns);

const blocked = computed(() => store.state.project.client === "singbox" ? blockedCacheFields(d.value) : []);
const cacheHelp = computed(() => t("请先关闭乐观缓存。", "Turn off optimistic caching first."));

const activeTab = computed({
  get: () => store.currentTab("singbox-dns", "general"),
  set: (v) => store.setTab("singbox-dns", v),
});

const dnsTabs = computed(() => [
  ["general", t("默认设置", "Defaults")],
  ["servers", t("DNS 服务器", "DNS Servers")],
  ["rules", t("DNS 规则", "DNS Rules")],
]);

const strategyOptions = computed(() => [
  ["as_is", t("as_is", "As Is")],
  ["prefer_ipv4", t("prefer_ipv4", "Prefer IPv4")],
  ["prefer_ipv6", t("prefer_ipv6", "Prefer IPv6")],
  ["ipv4_only", t("ipv4_only", "IPv4 Only")],
  ["ipv6_only", t("ipv6_only", "IPv6 Only")],
]);

const serverTags = computed(() => activeDnsServerTags(store.cfg.value));
</script>

<template>
  <div class="space-y-4">
    <UiTabs
      v-model="activeTab"
      :aria-label="t('DNS 配置', 'DNS configuration')"
      :tabs="dnsTabs"
    />

    <Transition name="subgraft-tab" mode="out-in">
      <!-- Defaults tab -->
      <UiPanel v-if="activeTab === 'general'" key="general" :title="t('默认解析设置', 'Default Resolution Settings')">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField
            :label="t('默认服务器 · final', 'Default Server')"
            :model-value="d.final"
            :options="serverTags"
            dropdown
            @update:model-value="d.final = $event"
            @commit="store.save({ markCustom: true })"
          />
          <UiField
            :label="t('查询超时 · timeout', 'Query Timeout')"
            :model-value="d.timeout"
            :placeholder="t('例如 5s（可选）', 'e.g. 5s (optional)')"
            @update:model-value="d.timeout = $event"
            @typing="store.saveTyping('sbd.to', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            :label="t('客户端子网 · client_subnet', 'Client Subnet')"
            :model-value="d.clientSubnet"
            :placeholder="t('例如 1.0.1.0/24（可选）', 'e.g. 1.0.1.0/24 (optional)')"
            @update:model-value="d.clientSubnet = $event"
            @typing="store.saveTyping('sbd.cs', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            :label="t('缓存容量 · cache_capacity', 'Cache Capacity')"
            :model-value="d.cacheCapacity"
            type="number"
            :placeholder="t('留空使用内核默认', 'Core default if empty')"
            @update:model-value="d.cacheCapacity = $event"
            @typing="store.saveTyping('sbd.cap', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            :label="t('解析策略 · strategy', 'Resolution Strategy')"
            :model-value="d.strategy || ''"
            :options="strategyOptions"
            inline
            omit-value="as_is"
            @update:model-value="d.strategy = $event"
            @commit="store.save({ markCustom: true })"
          />
        </div>

        <UiToggleRow
          :label="t('禁用 DNS 缓存 · disable_cache', 'Disable DNS Cache')"
          :model-value="Boolean(d.cache)"
          invert
          :disabled="blocked.includes('cache')"
          :help="blocked.includes('cache') ? cacheHelp : ''"
          @update:model-value="d.cache = $event; store.save({ markCustom: true })"
        />
        <UiToggleRow
          :label="t('反向映射 · reverse_mapping', 'Reverse Mapping')"
          :model-value="Boolean(d.reverse)"
          @update:model-value="d.reverse = $event; store.save({ markCustom: true })"
        />
        <UiToggleRow
          :label="t('乐观缓存 · optimistic', 'Optimistic Caching')"
          :model-value="Boolean(d.optimistic)"
          :disabled="blocked.includes('optimistic')"
          :help="blocked.includes('optimistic') ? t('乐观缓存需要启用 DNS 缓存并允许缓存过期。', 'Optimistic caching requires DNS caching and expiration.') : ''"
          @update:model-value="d.optimistic = $event; store.save({ markCustom: true })"
        />
        <UiToggleRow
          :label="t('禁用缓存过期 · disable_expire', 'Disable Cache Expiration')"
          :model-value="Boolean(d.disableExpire)"
          :disabled="blocked.includes('disableExpire')"
          :help="blocked.includes('disableExpire') ? cacheHelp : ''"
          @update:model-value="d.disableExpire = $event; store.save({ markCustom: true })"
        />
      </UiPanel>

      <SingboxDnsServersTab v-else-if="activeTab === 'servers'" key="servers" />

      <SingboxDnsRulesTab v-else key="rules" :server-tags="serverTags" />
    </Transition>
  </div>
</template>

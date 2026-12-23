<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { activeClientConfig, isEntryEnabled, splitLines } from "@/shared/model.js";
import { ruleDisplayName, withAddRow } from "@/utils/format-label.js";
import UiTabs from "@/components/ui/UiTabs.vue";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiAddRow from "@/components/ui/UiAddRow.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import ClashDnsResolverList from "@/components/subgraft/ClashDnsResolverList.vue";

const store = useSubGraft();
const { t, locale } = useI18n();
const c = computed(() => store.cfg.value);
const d = computed(() => c.value.dns);

const activeTab = computed({
  get: () => store.currentTab("clash-dns", "general"),
  set: (v) => store.setTab("clash-dns", v),
});

const dnsTabs = computed(() => [
  ["general", t("常规", "General")],
  ["resolvers", t("解析器", "Resolvers")],
  ["policies", t("解析策略", "Policies")],
]);

const enhancedModeOptions = ["redir-host", "fake-ip"];
const cacheAlgoOptions = ["lru", "arc"];
const fakeFilterModeOptions = ["blacklist", "whitelist", "rule"];

const policyGroups = computed(() => [
  ["policies", t("域名策略 · nameserver-policy", "Domain Policies")],
  ["proxyPolicies", t("节点域名策略 · proxy-server-nameserver-policy", "Proxy Domain Policies")],
].map(([field, title]) => {
  const kind = `dns.${field}`;
  const policies = d.value[field] || [];
  const addPos = store.addPosition(kind, policies.length, 0);
  const entries = withAddRow(policies, addPos, (r) => r.id).map((entry) => {
    if (entry.isAdd) return entry;
    const item = entry.item;
    return {
      ...entry,
      displayName: ruleDisplayName(item, "clash", kind, locale.value),
      preview: splitLines(item.domains).slice(1).join(", "),
      targetBadge: splitLines(item.servers)[0] || "",
      enabled: isEntryEnabled(c.value, kind, item, entry.idx),
    };
  });
  return { field, title, kind, addPos, entries };
}));

const missingProxyResolver = computed(() => {
  if (!d.value.proxyPolicies?.length) return false;
  const { proxyPolicies, proxyNameservers } = d.value;
  const { entryEnabled, ruleSources } = c.value;
  const { dns } = activeClientConfig({ dns: { proxyPolicies, proxyNameservers }, entryEnabled, ruleSources });
  return dns.proxyPolicies.length > 0 && !dns.proxyNameservers;
});

</script>

<template>
  <div>
    <UiTabs
      v-model="activeTab"
      :aria-label="t('Clash DNS 配置', 'Clash DNS configuration')"
      :tabs="dnsTabs"
    />

    <Transition name="subgraft-tab" mode="out-in">
      <div :key="activeTab" class="space-y-3.5">
        <template v-if="activeTab === 'resolvers'">
          <UiPanel :title="t('DNS 服务器', 'DNS Servers')" list>
            <ClashDnsResolverList />
            <p v-if="missingProxyResolver" role="alert" class="mt-2 text-xs text-danger">
              {{ t('使用节点域名策略时，请至少启用一个节点解析地址。', 'Enable at least one proxy server resolver to use proxy DNS policies.') }}
            </p>
            <UiToggleRow
              class="mt-2.5"
              :label="t('直连解析器遵循解析策略 · direct-nameserver-follow-policy', 'Direct Resolvers Follow Policy')"
              :model-value="Boolean(d.directNameserverFollowPolicy)"
              @update:model-value="d.directNameserverFollowPolicy = $event; store.save({ markCustom: true })"
            />
            <div v-if="d.fallback" class="mt-2.5 grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
              <UiToggleRow
                :label="t('启用 GeoIP · geoip', 'Use Fallback by GeoIP')"
                :model-value="d.fallbackGeoip !== false"
                @update:model-value="d.fallbackGeoip = $event; store.save({ markCustom: true })"
              />
              <UiField
                :label="t('GeoIP 国家代码 · geoip-code', 'GeoIP Country Code')"
                :model-value="d.fallbackGeoipCode ?? ''"
                inline narrow placeholder="CN"
                @update:model-value="d.fallbackGeoipCode = $event"
                @typing="store.saveTyping('dns.fbCode', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
              <UiField :label="t('GeoSite 分类 · geosite', 'GeoSite Categories')" :model-value="d.fallbackGeosite" area :rows="2" placeholder="gfw" @update:model-value="d.fallbackGeosite = $event" @typing="store.saveTyping('dns.fbGs', { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField :label="t('IP CIDR · ipcidr', 'IP CIDRs')" :model-value="d.fallbackIpcidr" area :rows="2" placeholder="240.0.0.0/4" @update:model-value="d.fallbackIpcidr = $event" @typing="store.saveTyping('dns.fbIp', { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField :label="t('指定域名 · domain', 'Force Fallback Domains')" wide :model-value="d.fallbackDomain" area :rows="2" placeholder="+.google.com" @update:model-value="d.fallbackDomain = $event" @typing="store.saveTyping('dns.fbDom', { markCustom: true })" @commit="store.endEditGroup()" />
            </div>
          </UiPanel>
        </template>

        <template v-else-if="activeTab === 'policies'">
          <UiPanel
            v-for="{ field, kind, title, entries, addPos } in policyGroups"
            :key="field"
            :title="title"
            list
          >
            <UiEntryList class="flex flex-col gap-2">
              <template v-for="entry in entries" :key="entry.key">
                <UiAddRow
                  v-if="entry.isAdd"
                  :sort-zone="kind"
                  :add-index="addPos"
                  :aria-label="field === 'proxyPolicies'
                    ? t('添加节点域名策略', 'Add proxy server resolver policy')
                    : t('添加域名解析策略', 'Add domain resolver policy')"
                  @add="store.addDnsPolicy(addPos, field)"
                />

                <UiEntryCard
                  v-else
                  :kind="kind"
                  :item-id="entry.item.id"
                  :name="entry.displayName"
                  :preview="entry.preview"
                  :target-badge="entry.targetBadge"
                  :disabled="!entry.enabled"
                  :sort-zone="kind"
                  :sort-index="entry.idx"
                >
                  <template #controls>
                    <UiSwitch
                      :model-value="entry.enabled"
                      :label="t('启用条目', 'Enable entry')"
                      @update:model-value="store.toggleEntryEnabled(kind, entry.item, entry.idx, $event)"
                    />
                    <UiButton
                      variant="danger"
                      size="xs"
                      icon-only
                      :title="t('删除', 'Delete')"
                      :aria-label="field === 'proxyPolicies'
                        ? t('删除节点域名策略', 'Delete proxy server resolver policy')
                        : t('删除域名策略', 'Delete domain policy')"
                      @click="store.deleteDnsPolicy(entry.idx, field)"
                    >
                      <UiIcon name="trash" :size="14" />
                    </UiButton>
                  </template>
                  <div class="grid grid-cols-1 gap-x-3 gap-y-2.5 sm:grid-cols-2">
                    <UiField
                      :label="t('匹配域名', 'Domain Match')"
                      :model-value="entry.item.domains"
                      area
                      auto-grow
                      @update:model-value="entry.item.domains = $event"
                      @typing="store.saveTyping(`${kind}:domains:${entry.item.id}`, { markCustom: true })"
                      @commit="store.endEditGroup()"
                    />
                    <UiField
                      :label="t('解析地址', 'DNS Servers')"
                      :model-value="entry.item.servers"
                      area
                      auto-grow
                      @update:model-value="entry.item.servers = $event"
                      @typing="store.saveTyping(`${kind}:servers:${entry.item.id}`, { markCustom: true })"
                      @commit="store.endEditGroup()"
                    />
                  </div>
                </UiEntryCard>
              </template>
            </UiEntryList>
          </UiPanel>
        </template>

        <template v-else>
          <UiPanel
            :title="t('基础设置', 'Basic Settings')"
            collapsible
            :open="Boolean(d.enabled)"
          >
            <template #action>
              <UiSwitch
                :model-value="Boolean(d.enabled)"
                :label="t('启用 DNS', 'Enable DNS')"
                @update:model-value="d.enabled = $event; store.save({ markCustom: true })"
              />
            </template>

            <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
              <UiField
                :label="t('监听地址 · listen', 'Listen Address')"
                :model-value="d.listen"
                placeholder="0.0.0.0:1053"
                @update:model-value="d.listen = $event"
                @typing="store.saveTyping('dns.listen', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
              <UiField
                :label="t('解析模式 · enhanced-mode', 'Enhanced Mode')"
                :model-value="d.mode"
                :options="enhancedModeOptions"
                inline
                @update:model-value="d.mode = $event"
                @commit="store.save({ markCustom: true })"
              />
              <UiToggleRow
                :label="t('解析 IPv6 · dns.ipv6', 'Resolve IPv6 Addresses')"
                :model-value="d.ipv6 ?? c.ipv6"
                @update:model-value="d.ipv6 = $event; store.save({ markCustom: true })"
              />
              <UiToggleRow
                :label="t('遵循路由规则 · respect-rules', 'Follow Routing Rules')"
                :model-value="Boolean(d.respectRules)"
                @update:model-value="d.respectRules = $event; store.save({ markCustom: true })"
              />
            </div>
          </UiPanel>

          <UiPanel v-if="d.enabled && d.mode === 'fake-ip'" title="Fake-IP">
            <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
              <UiField
                :label="t('IPv4 地址段 · fake-ip-range', 'IPv4 Range')"
                :model-value="d.fakeip"
                placeholder="198.18.0.1/16"
                @update:model-value="d.fakeip = $event"
                @typing="store.saveTyping('dns.fakeip', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
              <UiField
                :label="t('IPv6 地址段 · fake-ip-range6', 'IPv6 Range (Optional)')"
                :model-value="d.fakeip6"
                placeholder="fc00::/18"
                @update:model-value="d.fakeip6 = $event"
                @typing="store.saveTyping('dns.fakeip6', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
              <UiField
                :label="t('过滤模式 · fake-ip-filter-mode', 'Filter Mode')"
                :model-value="d.fakeFilterMode || 'blacklist'"
                :options="fakeFilterModeOptions"
                inline
                @update:model-value="d.fakeFilterMode = $event"
                @commit="store.save({ markCustom: true })"
              />
              <UiField
                :label="t('过滤列表 · fake-ip-filter', 'FakeIP Filter List')"
                :model-value="d.fakeFilter"
                area
                auto-grow
                wide
                @update:model-value="d.fakeFilter = $event"
                @typing="store.saveTyping('dns.fakeFilter', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
            </div>
          </UiPanel>

          <UiPanel title="Hosts">
              <div v-if="d.enabled" class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
                <UiToggleRow
                  :label="t('启用自定义 Hosts · use-hosts', 'Use Custom Hosts')"
                  :model-value="d.useHosts !== false"
                  @update:model-value="d.useHosts = $event; store.save({ markCustom: true })"
                />
                <UiToggleRow
                  :label="t('读取系统 Hosts · use-system-hosts', 'Use System Hosts')"
                  :model-value="d.useSystemHosts !== false"
                  @update:model-value="d.useSystemHosts = $event; store.save({ markCustom: true })"
                />
              </div>
              <UiField
                :label="t('域名映射 · hosts', 'Custom Hosts Mappings')"
                :model-value="d.hosts"
                area
                :rows="2"
                wide
                placeholder="dns.google = 8.8.8.8"
                @update:model-value="d.hosts = $event"
                @typing="store.saveTyping('dns.hosts', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
            <div v-if="d.enabled" class="space-y-2.5">
              <UiField
                :label="t('缓存算法 · cache-algorithm', 'Cache Algorithm')"
                :model-value="d.cacheAlgorithm || 'lru'"
                :options="cacheAlgoOptions"
                inline
                @update:model-value="d.cacheAlgorithm = $event"
                @commit="store.save({ markCustom: true })"
              />
              <UiField
                v-if="d.mode === 'fake-ip'"
                :label="t('Fake-IP TTL（秒） · fake-ip-ttl', 'FakeIP TTL (s)')"
                :model-value="d.fakeIpTtl"
                type="number"
                inline
                wide
                narrow
                :placeholder="t('默认 1', 'Default: 1')"
                @update:model-value="d.fakeIpTtl = $event"
                @typing="store.saveTyping('dns.fakeTtl', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
              <UiToggleRow
                :label="t('优先使用 HTTP/3 · prefer-h3', 'Prefer HTTP/3')"
                :model-value="Boolean(d.preferH3)"
                @update:model-value="d.preferH3 = $event; store.save({ markCustom: true })"
              />
            </div>
          </UiPanel>
        </template>
      </div>
    </Transition>
  </div>
</template>

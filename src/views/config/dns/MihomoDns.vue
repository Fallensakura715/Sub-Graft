<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { isEntryEnabled } from "@/shared/model.js";
import { ruleDisplayName, withAddRow } from "@/utils/format-label.js";
import UiTabs from "@/components/ui/UiTabs.vue";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";
import UiDisclosure from "@/components/ui/UiDisclosure.vue";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiAddRow from "@/components/ui/UiAddRow.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import DnsTextServerList from "@/components/subgraft/DnsTextServerList.vue";

const store = useSubGraft();
const c = computed(() => store.cfg.value);
const d = computed(() => c.value.dns);

const activeTab = computed({
  get: () => store.currentTab("mihomo-dns", "general"),
  set: (v) => store.setTab("mihomo-dns", v),
});

const policyAddPos = computed(() =>
  store.addPosition("dns.policies", d.value.policies.length, 0),
);
const policyEntries = computed(() =>
  withAddRow(d.value.policies, policyAddPos.value, (r) => r.id),
);

const resolverGroups = [
  ["nameservers", "上游解析器", "nameserver", "常规域名"],
  ["defaultNameservers", "引导解析器", "default-nameserver", "解析 DNS 域名"],
  ["proxyNameservers", "节点解析器", "proxy-server-nameserver", "节点域名"],
  ["directNameservers", "直连解析器", "direct-nameserver", "直连域名"],
  ["fallback", "备用解析器", "fallback", "备用查询"],
];

const resolverCounts = computed(() =>
  Object.fromEntries(
    resolverGroups.map(([key]) => [
      key,
      store.dnsTextServerValues(`dns.${key}`).length,
    ]),
  ),
);
</script>

<template>
  <div>
    <UiTabs
      v-model="activeTab"
      aria-label="Mihomo DNS 配置"
      :tabs="[
        ['general', '常规'],
        ['resolvers', '解析器'],
        ['policies', '域名策略'],
      ]"
    />

    <Transition name="subgraft-tab" mode="out-in">
      <div :key="activeTab" class="space-y-3.5">
        <div
          v-if="activeTab !== 'general'"
          class="subgraft-collapse"
          :data-open="!d.enabled ? 'true' : 'false'"
        >
          <div class="subgraft-collapse-inner" :inert="Boolean(d.enabled)">
            <div class="rounded-lg bg-accent-soft/75 px-3 py-2 text-xs leading-relaxed text-ink">
              当前 Mihomo 内置 DNS 未启用，可在「常规 → 基础设置」中开启。
            </div>
          </div>
        </div>

        <!-- Resolvers tab -->
        <div
          v-if="activeTab === 'resolvers'"
          class="grid grid-cols-1 gap-3 min-[590px]:grid-cols-2"
        >
          <section
            v-for="[key, title, fieldKey, purpose] in resolverGroups"
            :key="key"
            class="subgraft-resolver-group min-w-0"
          >
            <header class="mb-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 px-0.5">
              <h2 class="text-sm font-semibold text-ink-strong">
                {{ title }}
                <span class="ml-1 text-xs font-normal text-muted">
                  {{ fieldKey }}
                </span>
              </h2>
              <span class="subgraft-badge">
                {{ resolverCounts[key] }}
              </span>
              <small class="ml-auto text-xs text-muted">{{ purpose }}</small>
            </header>
            <DnsTextServerList :path="`dns.${key}`" :label="title" />
          </section>
        </div>

      <!-- Policies tab -->
      <UiPanel v-else-if="activeTab === 'policies'" title="按域名指定解析器" list>
        <div class="flex flex-col gap-2">
          <UiEntryList class="flex flex-col gap-2">
            <template v-for="entry in policyEntries" :key="entry.key">
              <UiAddRow
                v-if="entry.isAdd"
                sort-zone="dns.policies"
                :add-index="policyAddPos"
                aria-label="添加域名解析策略"
                @add="store.addDnsPolicy(policyAddPos)"
              />

              <UiEntryCard
                v-else
                kind="dns.policies"
                :item-id="entry.item.id"
                :name="ruleDisplayName(entry.item, 'mihomo', 'dns.policies')"
                :preview="entry.item.domains"
                :target-badge="entry.item.servers ? entry.item.servers.split(/\r?\n/)[0] : ''"
                :disabled="!isEntryEnabled(c, 'dns.policies', entry.item, entry.idx)"
                sort-zone="dns.policies"
                :sort-index="entry.idx"
              >
                <template #controls>
                  <UiSwitch
                    :model-value="isEntryEnabled(c, 'dns.policies', entry.item, entry.idx)"
                    label="启用条目"
                    @update:model-value="store.toggleEntryEnabled('dns.policies', entry.item, entry.idx, $event)"
                  />
                  <UiButton
                    variant="danger"
                    size="xs"
                    icon-only
                    title="删除"
                    aria-label="删除域名策略"
                    @click="store.deleteDnsPolicy(entry.idx)"
                  >
                    <UiIcon name="trash" :size="14" />
                  </UiButton>
                </template>
                <div class="grid grid-cols-1 gap-x-3 gap-y-2.5 sm:grid-cols-2">
                  <UiField
                    label="域名匹配 · 每行一个"
                    :model-value="entry.item.domains"
                    area
                    auto-grow
                    @update:model-value="entry.item.domains = $event"
                    @typing="store.saveTyping(`dp-dom:${entry.item.id}`, { markCustom: true })"
                    @commit="store.endEditGroup()"
                  />
                  <UiField
                    label="DNS 服务器 · 每行一个"
                    :model-value="entry.item.servers"
                    area
                    auto-grow
                    @update:model-value="entry.item.servers = $event"
                    @typing="store.saveTyping(`dp-srv:${entry.item.id}`, { markCustom: true })"
                    @commit="store.endEditGroup()"
                  />
                </div>
              </UiEntryCard>
            </template>
          </UiEntryList>
        </div>
      </UiPanel>

      <!-- General tab -->
      <template v-else>
        <UiPanel
          title="基础设置"
          collapsible
          :open="Boolean(d.enabled)"
          closed-note="已关闭 Mihomo 内置 DNS（dns.enable: false）；开启后可配置监听地址、FakeIP 与解析规则。"
        >
          <template #action>
            <UiSwitch
              :model-value="Boolean(d.enabled)"
              label="启用 DNS"
              @update:model-value="d.enabled = $event; store.save({ markCustom: true })"
            />
          </template>

          <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
            <UiField
              label="监听地址 · listen"
              :model-value="d.listen"
              inline
              wide
              placeholder="0.0.0.0:1053"
              @update:model-value="d.listen = $event"
              @typing="store.saveTyping('dns.listen', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              label="解析模式 · enhanced-mode"
              :model-value="d.mode"
              :options="['redir-host', 'fake-ip']"
              inline
              @update:model-value="d.mode = $event"
              @commit="store.save({ markCustom: true })"
            />
            <UiField
              label="缓存算法 · cache-algorithm"
              :model-value="d.cacheAlgorithm || 'lru'"
              :options="['lru', 'arc']"
              inline
              @update:model-value="d.cacheAlgorithm = $event"
              @commit="store.save({ markCustom: true })"
            />
          </div>

          <UiToggleRow
            label="DNS 解析 IPv6 · dns.ipv6"
            :model-value="d.ipv6 ?? c.ipv6"
            @update:model-value="d.ipv6 = $event; store.save({ markCustom: true })"
          />
          <UiToggleRow
            label="DNS 遵循路由规则 · respect-rules"
            :model-value="Boolean(d.respectRules)"
            @update:model-value="d.respectRules = $event; store.save({ markCustom: true })"
          />

          <UiDisclosure disclosure-key="mihomo-dns-more" title="更多解析选项">
            <UiToggleRow
              label="优先使用 HTTP/3 · prefer-h3"
              :model-value="Boolean(d.preferH3)"
              @update:model-value="d.preferH3 = $event; store.save({ markCustom: true })"
            />
            <UiToggleRow
              label="启用自定义 Hosts · use-hosts"
              :model-value="d.useHosts !== false"
              @update:model-value="d.useHosts = $event; store.save({ markCustom: true })"
            />
            <UiToggleRow
              label="读取系统 Hosts · use-system-hosts"
              :model-value="d.useSystemHosts !== false"
              @update:model-value="d.useSystemHosts = $event; store.save({ markCustom: true })"
            />
            <UiToggleRow
              label="直连解析遵循策略 · direct-nameserver-follow-policy"
              :model-value="Boolean(d.directNameserverFollowPolicy)"
              @update:model-value="d.directNameserverFollowPolicy = $event; store.save({ markCustom: true })"
            />
          </UiDisclosure>
        </UiPanel>

        <div
          class="subgraft-collapse -mx-0.5"
          :data-open="d.enabled && d.mode === 'fake-ip' ? 'true' : 'false'"
        >
          <div
            class="subgraft-collapse-inner"
            :inert="!(d.enabled && d.mode === 'fake-ip')"
          >
            <div class="p-0.5">
              <UiPanel title="FakeIP 地址与过滤">
                <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
                  <UiField
                    label="IPv4 地址段 · fake-ip-range"
                    :model-value="d.fakeip"
                    placeholder="198.18.0.1/16"
                    @update:model-value="d.fakeip = $event"
                    @typing="store.saveTyping('dns.fakeip', { markCustom: true })"
                    @commit="store.endEditGroup()"
                  />
                  <UiField
                    label="IPv6 地址段（可选）"
                    :model-value="d.fakeip6"
                    placeholder="fc00::/18"
                    @update:model-value="d.fakeip6 = $event"
                    @typing="store.saveTyping('dns.fakeip6', { markCustom: true })"
                    @commit="store.endEditGroup()"
                  />
                  <UiField
                    label="FakeIP TTL（秒）"
                    :model-value="d.fakeIpTtl"
                    type="number"
                    inline
                    wide
                    narrow
                    placeholder="默认 1"
                    @update:model-value="d.fakeIpTtl = $event"
                    @typing="store.saveTyping('dns.fakeTtl', { markCustom: true })"
                    @commit="store.endEditGroup()"
                  />
                  <UiField
                    label="过滤模式 · fake-ip-filter-mode"
                    :model-value="d.fakeFilterMode || 'blacklist'"
                    :options="['blacklist', 'whitelist', 'rule']"
                    inline
                    @update:model-value="d.fakeFilterMode = $event"
                    @commit="store.save({ markCustom: true })"
                  />
                  <UiField
                    label="FakeIP 过滤列表 · fake-ip-filter"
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
            </div>
          </div>
        </div>

        <UiPanel :title="d.enabled ? '自定义 Hosts 与备用过滤' : '自定义 Hosts'">
          <UiField
            label="自定义 Hosts 映射 · hosts"
            :model-value="d.hosts"
            area
            :rows="2"
            wide
            placeholder="每行一条，格式为 域名 = IP 或 域名: IP，例如 dns.google = 8.8.8.8"
            @update:model-value="d.hosts = $event"
            @typing="store.saveTyping('dns.hosts', { markCustom: true })"
            @commit="store.endEditGroup()"
          />

          <div
            class="subgraft-collapse -mx-1.5"
            :data-open="d.enabled ? 'true' : 'false'"
          >
            <div class="subgraft-collapse-inner" :inert="!d.enabled">
              <div class="px-1.5">
                <div class="border-t border-line-subtle pt-2">
                  <UiDisclosure
                    disclosure-key="mihomo-fallback-filter"
                    title="Fallback 过滤规则 · fallback-filter"
                  >
                    <p v-if="!String(d.fallback || '').trim()" class="text-xs leading-relaxed text-muted">
                      需先在「解析器」标签页填写备用解析器（fallback），以下过滤规则才会输出并生效。
                    </p>
                    <UiToggleRow
                      label="按 GeoIP 判定是否走备用解析 · geoip"
                      :model-value="d.fallbackGeoip !== false"
                      @update:model-value="d.fallbackGeoip = $event; store.save({ markCustom: true })"
                    />
                    <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
                      <UiField
                        label="GeoIP 国家代码 · geoip-code"
                        :model-value="d.fallbackGeoipCode || 'CN'"
                        inline
                        wide
                        narrow
                        placeholder="CN"
                        @update:model-value="d.fallbackGeoipCode = $event"
                        @typing="store.saveTyping('dns.fbCode', { markCustom: true })"
                        @commit="store.endEditGroup()"
                      />
                      <UiField
                        label="GeoSite 分类（每行一个）"
                        :model-value="d.fallbackGeosite"
                        area
                        :rows="2"
                        placeholder="gfw"
                        @update:model-value="d.fallbackGeosite = $event"
                        @typing="store.saveTyping('dns.fbGs', { markCustom: true })"
                        @commit="store.endEditGroup()"
                      />
                      <UiField
                        label="IP CIDR（每行一个）"
                        :model-value="d.fallbackIpcidr"
                        area
                        :rows="2"
                        placeholder="240.0.0.0/4"
                        @update:model-value="d.fallbackIpcidr = $event"
                        @typing="store.saveTyping('dns.fbIp', { markCustom: true })"
                        @commit="store.endEditGroup()"
                      />
                      <UiField
                        label="强制走备用域名（每行一个）"
                        :model-value="d.fallbackDomain"
                        area
                        :rows="2"
                        placeholder="+.google.com"
                        @update:model-value="d.fallbackDomain = $event"
                        @typing="store.saveTyping('dns.fbDom', { markCustom: true })"
                        @commit="store.endEditGroup()"
                      />
                    </div>
                  </UiDisclosure>
                </div>
              </div>
            </div>
          </div>
        </UiPanel>
      </template>
      </div>
    </Transition>
  </div>
</template>

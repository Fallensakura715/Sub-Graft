<script setup>
import { computed } from "vue";
import { useStudio } from "@/stores";
import { SINGBOX_DNS_ACTIONS, isEntryEnabled } from "@/shared/model.js";
import { ruleDisplayName, withAddRow } from "@/utils/format-label.js";
import { readUpload } from "@/utils/backup.js";
import UiTabs from "@/components/ui/UiTabs.vue";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";
import UiDisclosure from "@/components/ui/UiDisclosure.vue";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiAddRow from "@/components/ui/UiAddRow.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import CodeEditor from "@/components/studio/CodeEditor.vue";

const store = useStudio();
const c = computed(() => store.cfg.value);
const d = computed(() => c.value.dns);

const activeTab = computed({
  get: () => store.currentTab("singbox-dns", "general"),
  set: (v) => store.setTab("singbox-dns", v),
});

const serverTags = computed(() => d.value.servers.map((s) => s.tag));

const detourOptions = computed(() =>
  store.policies({ excludeReject: true }).filter((x) => x !== "DIRECT"),
);

const serverTypeOptions = [
  ["udp", "UDP"],
  ["tcp", "TCP"],
  ["https", "DoH · HTTPS"],
  ["tls", "DoT · TLS"],
  ["quic", "DoQ · QUIC"],
  ["h3", "DoH3"],
  ["local", "系统解析"],
  ["hosts", "Hosts · 静态映射"],
  ["dhcp", "DHCP · 自动发现"],
  ["fakeip", "FakeIP"],
];

function serverPreview(s) {
  return s.type === "fakeip"
    ? s.inet4 || s.inet6 || "FakeIP"
    : s.type === "local"
      ? "系统解析"
      : s.type === "hosts"
        ? s.hostsPath || (s.predefined ? "静态 Hosts" : "Hosts")
        : s.type === "dhcp"
          ? s.interfaceName || "自动网卡"
          : s.server || "未填写地址";
}

function resolverOptionsFor(s) {
  return d.value.servers
    .filter((x) => x.id !== s.id && x.type !== "fakeip")
    .map((x) => x.tag);
}

function dnsRuleTypeOptions(r) {
  const base = [
    ["domain_suffix", "domain_suffix（域名后缀）"],
    ["domain", "domain（完整域名）"],
    ["domain_keyword", "domain_keyword（域名关键词）"],
    ["domain_regex", "domain_regex（域名正则）"],
    ["query_type", "query_type（查询类型 A / AAAA）"],
    ["rule_set", "rule_set（规则集标签）"],
    ["clash_mode", "clash_mode（客户端模式）"],
    ["network", "network（网络类型）"],
    ["protocol", "protocol（协议）"],
  ];
  return r.type === "native"
    ? [...base, ["native", "native（客户端原生规则）"]]
    : base;
}

const serverAddPos = computed(() =>
  store.addPosition("dns.servers", d.value.servers.length, 0),
);
const serverEntries = computed(() =>
  withAddRow(d.value.servers, serverAddPos.value, (s, idx) => s.id ?? idx),
);

const ruleAddPos = computed(() =>
  store.addPosition("dns.rules", d.value.rules.length, 0),
);
const ruleEntries = computed(() =>
  withAddRow(d.value.rules, ruleAddPos.value, (r) =>
    r.type === "custom" ? `custom:${r.id}` : r.id,
  ),
);

function dnsRuleTargetBadge(r) {
  const act = r.action || "route";
  return act === "route" ? r.server || "" : act;
}

async function importDnsRuleFragment() {
  const text = await readUpload(".json,.txt");
  if (text !== null) store.addDnsRule(ruleAddPos.value, text);
}

function toggleDnsEntry(kind, item, idx, checked) {
  if (checked && item && "enabled" in item) {
    delete item.enabled;
  }
  store.toggleEntryEnabled(kind, item, idx, checked);
}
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

    <Transition name="studio-tab" mode="out-in">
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

      <!-- Servers tab -->
      <div v-else-if="activeTab === 'servers'" key="servers" class="flex flex-col gap-2">
        <UiEntryList class="flex flex-col gap-2">
          <template v-for="entry in serverEntries" :key="entry.key">
            <UiAddRow
              v-if="entry.isAdd"
              sort-zone="dns.servers"
              :add-index="serverAddPos"
              aria-label="添加 DNS 服务器"
              @add="store.addDnsServer(serverAddPos)"
            />

            <UiEntryCard
              v-else
              kind="dns.servers"
              :item-id="entry.item.id ?? entry.idx"
              :name="String(entry.item.tag || '').trim() || entry.item.type || entry.item.server || 'DNS 服务器'"
              :type-badge="entry.item.type"
              :preview="serverPreview(entry.item)"
              :target-badge="entry.item.detour || ''"
              :disabled="!isEntryEnabled(c, 'dns.servers', entry.item, entry.idx)"
              sort-zone="dns.servers"
              :sort-index="entry.idx"
            >
          <template #controls>
            <UiSwitch
              :model-value="isEntryEnabled(c, 'dns.servers', entry.item, entry.idx)"
              label="启用条目"
              @update:model-value="toggleDnsEntry('dns.servers', entry.item, entry.idx, $event)"
            />
            <UiButton
              variant="danger"
              size="xs"
              icon-only
              title="删除"
              aria-label="删除 DNS 服务器"
              @click="store.deleteDnsServer(entry.idx)"
            >
              <UiIcon name="trash" :size="14" />
            </UiButton>
          </template>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField
            label="标签 · tag"
            :model-value="entry.item.tag"
            @update:model-value="entry.item.tag = $event"
            @typing="store.saveTyping(`sbs-tag:${entry.item.id}`, { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="服务器类型"
            :model-value="entry.item.type"
            :options="serverTypeOptions"
            dropdown
            @update:model-value="entry.item.type = $event"
            @commit="store.save({ markCustom: true })"
          />

          <template v-if="entry.item.type === 'fakeip'">
            <UiField label="IPv4 地址段" :model-value="entry.item.inet4" placeholder="198.18.0.0/15" @update:model-value="entry.item.inet4 = $event" @typing="store.saveTyping(`sbs-i4:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
            <UiField label="IPv6 地址段" :model-value="entry.item.inet6" placeholder="fc00::/18" @update:model-value="entry.item.inet6 = $event" @typing="store.saveTyping(`sbs-i6:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
          </template>
          <template v-else-if="entry.item.type === 'hosts'">
            <UiField label="静态映射 · predefined（每行一条）" :model-value="entry.item.predefined" area auto-grow :rows="3" wide placeholder="dns.google = 8.8.8.8, 8.8.4.4" @update:model-value="entry.item.predefined = $event" @typing="store.saveTyping(`sbs-pre:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
            <UiField label="Hosts 文件路径 · path（可选）" :model-value="entry.item.hostsPath" wide placeholder="例如 /etc/hosts" @update:model-value="entry.item.hostsPath = $event" @typing="store.saveTyping(`sbs-hp:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
          </template>
          <template v-else-if="entry.item.type === 'dhcp'">
            <UiField label="监听网卡 · interface（可选）" :model-value="entry.item.interfaceName" placeholder="留空自动检测" @update:model-value="entry.item.interfaceName = $event" @typing="store.saveTyping(`sbs-if:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
            <UiField label="出站 · detour" :model-value="entry.item.detour === 'DIRECT' ? '' : entry.item.detour || ''" :options="detourOptions" dropdown clearable placeholder="DIRECT" @update:model-value="entry.item.detour = $event" @commit="store.save({ markCustom: true })" />
          </template>
          <template v-else-if="entry.item.type !== 'local'">
            <UiField label="服务器地址 · IP 或域名" :model-value="entry.item.server" @update:model-value="entry.item.server = $event" @typing="store.saveTyping(`sbs-srv:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
            <UiField label="端口" :model-value="entry.item.port" type="number" @update:model-value="entry.item.port = $event" @typing="store.saveTyping(`sbs-port:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
            <UiField v-if="['https', 'h3'].includes(entry.item.type)" label="请求路径" :model-value="entry.item.path" placeholder="/dns-query" @update:model-value="entry.item.path = $event" @typing="store.saveTyping(`sbs-path:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
            <UiField label="出站 · detour" :model-value="entry.item.detour === 'DIRECT' ? '' : entry.item.detour || ''" :options="detourOptions" dropdown clearable placeholder="DIRECT" @update:model-value="entry.item.detour = $event" @commit="store.save({ markCustom: true })" />
            <UiField label="域名解析器" :model-value="entry.item.resolver || ''" :options="resolverOptionsFor(entry.item)" dropdown clearable placeholder="跟随路由默认" @update:model-value="entry.item.resolver = $event" @commit="store.save({ markCustom: true })" />
          </template>
        </div>
          </UiEntryCard>
        </template>
      </UiEntryList>
    </div>

      <!-- DNS Rules tab -->
      <div v-else key="rules" class="flex flex-col gap-2">
        <UiEntryList class="flex flex-col gap-2">
          <template v-for="entry in ruleEntries" :key="entry.key">
            <UiAddRow
              v-if="entry.isAdd"
              sort-zone="dns.rules"
              :add-index="ruleAddPos"
              aria-label="在此添加 DNS 规则"
              show-fragment-menu
              @add="store.addDnsRule(ruleAddPos)"
              @add-custom="store.addDnsRule(ruleAddPos, '')"
              @import-fragment="importDnsRuleFragment"
            />

            <UiEntryCard
              v-else-if="entry.item.type === 'custom'"
              kind="dns.rules"
              :item-id="entry.item.id"
              :name="ruleDisplayName(entry.item, 'singbox', 'dns.rules')"
              type-badge="JSON"
              :disabled="!isEntryEnabled(c, 'dns.rules', entry.item, entry.idx)"
              sort-zone="dns.rules"
              :sort-index="entry.idx"
            >
            <template #controls>
              <UiSwitch
                :model-value="isEntryEnabled(c, 'dns.rules', entry.item, entry.idx)"
                label="启用条目"
                @update:model-value="toggleDnsEntry('dns.rules', entry.item, entry.idx, $event)"
              />
              <UiButton
                variant="danger"
                size="xs"
                icon-only
                title="删除"
                aria-label="删除 DNS 规则"
                @click="store.deleteDnsRule(entry.idx)"
              >
                <UiIcon name="trash" :size="14" />
              </UiButton>
            </template>

            <UiField
              label="条目名称（选填）"
              :model-value="entry.item.name"
              @update:model-value="entry.item.name = $event"
              @typing="store.saveTyping(`sbdr-n:${entry.item.id}`, { markCustom: true })"
              @commit="store.endEditGroup()"
            />
            <div class="space-y-1.5">
              <span class="block text-sm font-medium text-ink">配置片段</span>
              <CodeEditor
                :model-value="entry.item.values"
                format="json"
                scope="dns-rule"
                section="dns"
                :rows="4"
                @update:model-value="entry.item.values = $event"
                @typing="store.saveTyping(`sbdr-v:${entry.item.id}`, { markCustom: true })"
              />
            </div>
          </UiEntryCard>

          <UiEntryCard
            v-else
            :key="entry.key"
            kind="dns.rules"
            :item-id="entry.item.id"
            :name="ruleDisplayName(entry.item, 'singbox', 'dns.rules')"
            :type-badge="entry.item.type"
            :preview="String(entry.item.values || '').replace(/\s+/g, ' ')"
            :target-badge="dnsRuleTargetBadge(entry.item)"
            :disabled="!isEntryEnabled(c, 'dns.rules', entry.item, entry.idx)"
            sort-zone="dns.rules"
            :sort-index="entry.idx"
          >
            <template #controls>
              <UiSwitch
                :model-value="isEntryEnabled(c, 'dns.rules', entry.item, entry.idx)"
                label="启用条目"
                @update:model-value="toggleDnsEntry('dns.rules', entry.item, entry.idx, $event)"
              />
              <UiButton
                variant="danger"
                size="xs"
                icon-only
                title="删除"
                aria-label="删除 DNS 规则"
                @click="store.deleteDnsRule(entry.idx)"
              >
                <UiIcon name="trash" :size="14" />
              </UiButton>
            </template>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <UiField
                label="匹配字段"
                :model-value="entry.item.type"
                :options="dnsRuleTypeOptions(entry.item)"
                dropdown
                @update:model-value="entry.item.type = $event"
                @commit="store.save({ markCustom: true })"
              />
              <UiField
                label="动作 · action"
                :model-value="entry.item.action || ''"
                :options="SINGBOX_DNS_ACTIONS"
                dropdown
                clearable
                placeholder="不填（默认转发）"
                @update:model-value="entry.item.action = $event"
                @commit="store.save({ markCustom: true })"
              />
              <UiField
                v-if="(entry.item.action || 'route') === 'route'"
                label="目标 DNS 服务器 · server"
                :model-value="entry.item.server || ''"
                :options="serverTags"
                dropdown
                inline
                wide
                clearable
                placeholder="选择 DNS 服务器"
                @update:model-value="entry.item.server = $event"
                @commit="store.save({ markCustom: true })"
              />
              <UiField
                v-else-if="entry.item.action === 'reject'"
                label="拒绝方式 · method"
                :model-value="entry.item.rejectMethod || ''"
                :options="['default', 'drop', 'reply']"
                omit-value="default"
                inline
                compact
                @update:model-value="entry.item.rejectMethod = $event"
                @commit="store.save({ markCustom: true })"
              />
              <template v-else-if="entry.item.action === 'predefined'">
                <UiField
                  label="响应码 · rcode"
                  :model-value="entry.item.rcode || ''"
                  :options="['NOERROR', 'FORMERR', 'SERVFAIL', 'NXDOMAIN', 'NOTIMP', 'REFUSED']"
                  dropdown
                  clearable
                  placeholder="默认 (NOERROR)"
                  @update:model-value="entry.item.rcode = $event"
                  @commit="store.save({ markCustom: true })"
                />
                <UiField
                  label="静态记录 · answer（每行一条）"
                  :model-value="entry.item.answer"
                  area
                  auto-grow
                  mono
                  wide
                  placeholder="例如 example.com. IN A 127.0.0.1"
                  @update:model-value="entry.item.answer = $event"
                  @typing="store.saveTyping(`sbdr-ans:${entry.item.id}`, { markCustom: true })"
                  @commit="store.endEditGroup()"
                />
              </template>
              <UiField
                v-if="entry.item.type === 'rule_set'"
                label="客户端模式 · clash_mode"
                :model-value="entry.item.nativeRule?.clash_mode || ''"
                placeholder="留空匹配所有模式"
                @update:model-value="(entry.item.nativeRule ??= {}).clash_mode = $event; store.saveTyping(`sbdr-mode:${entry.item.id}`, { markCustom: true })"
                @commit="store.endEditGroup()"
              />
              <UiField
                :label="entry.item.type === 'clash_mode' ? '客户端模式 · clash_mode' : '匹配内容 · 每行一个'"
                :model-value="entry.item.values"
                :area="entry.item.type !== 'clash_mode'"
                auto-grow
                mono
                wide
                @update:model-value="entry.item.values = $event"
                @typing="store.saveTyping(`sbdr-v:${entry.item.id}`, { markCustom: true })"
                @commit="store.endEditGroup()"
              />
            </div>

            <UiToggleRow
              v-if="entry.item.action === 'reject'"
              label="禁用自动丢弃 · no_drop"
              :model-value="Boolean(entry.item.noDrop)"
              @update:model-value="entry.item.noDrop = $event; store.save({ markCustom: true })"
            />
            <UiToggleRow
              label="此规则不缓存 · disable_cache"
              :model-value="Boolean(entry.item.disableCache)"
              @update:model-value="entry.item.disableCache = $event; store.save({ markCustom: true })"
            />
            <UiToggleRow
              label="禁用乐观缓存 · disable_optimistic_cache"
              :model-value="Boolean(entry.item.disableOptimisticCache)"
              @update:model-value="entry.item.disableOptimisticCache = $event; store.save({ markCustom: true })"
            />

            <UiDisclosure :disclosure-key="`dns-rule-more-${entry.item.id}`" title="更多规则参数">
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <UiField
                  label="重写 TTL（秒）· rewrite_ttl"
                  :model-value="entry.item.rewriteTtl"
                  type="number"
                  placeholder="留空不重写"
                  @update:model-value="entry.item.rewriteTtl = $event"
                  @typing="store.saveTyping(`sbdr-ttl:${entry.item.id}`, { markCustom: true })"
                  @commit="store.endEditGroup()"
                />
                <UiField
                  label="客户端子网 · client_subnet"
                  :model-value="entry.item.clientSubnet"
                  placeholder="例如 1.0.1.0/24（可选）"
                  @update:model-value="entry.item.clientSubnet = $event"
                  @typing="store.saveTyping(`sbdr-cs:${entry.item.id}`, { markCustom: true })"
                  @commit="store.endEditGroup()"
                />
              </div>
            </UiDisclosure>
          </UiEntryCard>
          </template>
        </UiEntryList>

        <p class="px-1 pt-0.5 text-xs leading-relaxed text-muted">
          DNS 规则与流量分流分别管理。规则集 tag 可以在生成配置的 rule_set 中查看。
        </p>
      </div>
    </Transition>
  </div>
</template>

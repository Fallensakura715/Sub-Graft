<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { isEntryEnabled } from "@/shared/model.js";
import { withAddRow } from "@/utils/format-label.js";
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

const store = useSubGraft();
const c = computed(() => store.cfg.value);
const d = computed(() => c.value.dns);

const activeTab = computed({
  get: () => store.currentTab("xray-dns", "general"),
  set: (v) => store.setTab("xray-dns", v),
});

const serverAddPos = computed(() =>
  store.addPosition("dns.servers", (d.value.servers || []).length, 0),
);
const serverEntries = computed(() =>
  withAddRow(d.value.servers || [], serverAddPos.value, (s, idx) => s.id ?? idx),
);
</script>

<template>
  <div class="space-y-4">
    <UiTabs
      v-model="activeTab"
      aria-label="Xray DNS 配置"
      :tabs="[
        ['general', '常规与 FakeDNS'],
        ['servers', 'DNS 服务器'],
        ['hosts', 'Hosts 映射'],
      ]"
    />

    <Transition name="subgraft-tab" mode="out-in">
      <!-- Servers tab -->
      <div v-if="activeTab === 'servers'" key="servers" class="flex flex-col gap-2">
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
            :name="String(entry.item.address || '').trim() || 'DNS 服务器'"
            :preview="`${entry.item.port ? `:${entry.item.port} · ` : ''}${entry.item.domains ? entry.item.domains.replace(/\s+/g, ', ') : entry.item.queryStrategy || '默认策略'}`"
            :disabled="!isEntryEnabled(c, 'dns.servers', entry.item, entry.idx)"
            sort-zone="dns.servers"
            :sort-index="entry.idx"
          >
        <template #controls>
          <UiSwitch
            :model-value="isEntryEnabled(c, 'dns.servers', entry.item, entry.idx)"
            label="启用条目"
            @update:model-value="store.toggleEntryEnabled('dns.servers', entry.item, entry.idx, $event)"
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
          <UiField label="服务器地址 · address" :model-value="entry.item.address" placeholder="1.1.1.1 / https+local://... / localhost" @update:model-value="entry.item.address = $event" @typing="store.saveTyping(`xds-a:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="端口（可选）" :model-value="entry.item.port" type="number" placeholder="53" @update:model-value="entry.item.port = $event" @typing="store.saveTyping(`xds-p:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField
            label="独立查询策略 · queryStrategy"
            :model-value="entry.item.queryStrategy || ''"
            :options="['default', 'UseIP', 'UseIPv4', 'UseIPv6']"
            omit-value="default"
            inline
            compact
            @update:model-value="entry.item.queryStrategy = $event"
            @commit="store.save({ markCustom: true })"
          />
          <UiField label="优先匹配域名 · domains（每行一个）" :model-value="entry.item.domains" area :rows="2" placeholder="geosite:cn" @update:model-value="entry.item.domains = $event" @typing="store.saveTyping(`xds-d:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="期望返回 IP · expectIPs（每行一个）" :model-value="entry.item.expectIPs" area :rows="2" placeholder="geoip:cn" @update:model-value="entry.item.expectIPs = $event" @typing="store.saveTyping(`xds-e:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="排除返回 IP · unexpectedIPs（每行一个）" :model-value="entry.item.unexpectedIPs" area :rows="2" placeholder="geoip:private" @update:model-value="entry.item.unexpectedIPs = $event" @typing="store.saveTyping(`xds-u:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="查询超时（毫秒）· timeoutMs" :model-value="entry.item.timeoutMs" type="number" placeholder="4000" @update:model-value="entry.item.timeoutMs = $event" @typing="store.saveTyping(`xds-t:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
        <UiToggleRow label="跳过回退 · skipFallback" :model-value="Boolean(entry.item.skipFallback)" @update:model-value="entry.item.skipFallback = $event; store.save({ markCustom: true })" />
        <UiToggleRow label="最终查询 · finalQuery" :model-value="Boolean(entry.item.finalQuery)" @update:model-value="entry.item.finalQuery = $event; store.save({ markCustom: true })" />
          </UiEntryCard>
        </template>
      </UiEntryList>
    </div>

      <!-- Hosts tab -->
      <UiPanel v-else-if="activeTab === 'hosts'" key="hosts" title="静态 Hosts 映射 · dns.hosts">
        <UiField
          label="域名映射（每行一条）"
          :model-value="d.hosts"
          area
          :rows="5"
          wide
          placeholder="dns.google = 8.8.8.8（支持 domain:、full:、geosite:，多个地址用逗号分隔）"
          @update:model-value="d.hosts = $event"
          @typing="store.saveTyping('xd.hosts', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </UiPanel>

      <!-- General tab -->
      <div v-else key="general" class="space-y-3.5">
        <UiPanel title="DNS 全局设置">
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <UiField
              label="查询策略 · queryStrategy"
              :model-value="d.queryStrategy || 'UseIP'"
              :options="['UseIP', 'UseIPv4', 'UseIPv6']"
              inline
              @update:model-value="d.queryStrategy = $event"
              @commit="store.save({ markCustom: true })"
            />
            <UiField label="DNS 流量标签 · tag" :model-value="d.tag" placeholder="例如 dns-query（可选）" @update:model-value="d.tag = $event" @typing="store.saveTyping('xd.tag', { markCustom: true })" @commit="store.endEditGroup()" />
            <UiField label="客户端子网 · clientIp" :model-value="d.clientIp" placeholder="EDNS IP（可选）" @update:model-value="d.clientIp = $event" @typing="store.saveTyping('xd.cip', { markCustom: true })" @commit="store.endEditGroup()" />
          </div>
          <UiToggleRow label="使用系统 Hosts · useSystemHosts" :model-value="Boolean(d.useSystemHosts)" @update:model-value="d.useSystemHosts = $event; store.save({ markCustom: true })" />
          <UiToggleRow label="禁用 DNS 缓存 · disableCache" :model-value="Boolean(d.disableCache)" @update:model-value="d.disableCache = $event; store.save({ markCustom: true })" />

          <UiDisclosure disclosure-key="xray-dns-more" title="回退与并发选项">
            <UiToggleRow label="禁用回退查询 · disableFallback" :model-value="Boolean(d.disableFallback)" @update:model-value="d.disableFallback = $event; store.save({ markCustom: true })" />
            <UiToggleRow label="匹配域名时禁用回退 · disableFallbackIfMatch" :model-value="Boolean(d.disableFallbackIfMatch)" @update:model-value="d.disableFallbackIfMatch = $event; store.save({ markCustom: true })" />
            <UiToggleRow label="并发查询 · enableParallelQuery" :model-value="Boolean(d.enableParallelQuery)" @update:model-value="d.enableParallelQuery = $event; store.save({ markCustom: true })" />
            <UiToggleRow label="允许过期缓存兜底 · serveStale" :model-value="Boolean(d.serveStale)" @update:model-value="d.serveStale = $event; store.save({ markCustom: true })" />
            <div class="subgraft-collapse" :data-open="d.serveStale ? 'true' : 'false'">
              <div class="subgraft-collapse-inner" :inert="!d.serveStale">
                <div class="px-0.5 pt-1 pb-1">
                  <UiField label="过期保留时长（秒）· serveExpiredTTL" :model-value="d.serveExpiredTTL" type="number" inline wide narrow placeholder="86400" @update:model-value="d.serveExpiredTTL = $event" @typing="store.saveTyping('xd.sttl', { markCustom: true })" @commit="store.endEditGroup()" />
                </div>
              </div>
            </div>
          </UiDisclosure>
        </UiPanel>

        <UiPanel
          title="FakeDNS 虚拟 IP 池 · fakedns"
          collapsible
          :open="Boolean(d.fakeDnsEnabled)"
          note="自动将 fakedns 置于 DNS 服务器首位，配合入站流量嗅探还原真实域名。"
        >
          <template #action>
            <UiSwitch
              :model-value="Boolean(d.fakeDnsEnabled)"
              label="启用 FakeDNS"
              @update:model-value="d.fakeDnsEnabled = $event; store.save({ markCustom: true })"
            />
          </template>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <UiField label="IPv4 虚拟池 · ipPool" :model-value="d.fakeDnsPool4 || '198.18.0.0/15'" placeholder="198.18.0.0/15" @update:model-value="d.fakeDnsPool4 = $event" @typing="store.saveTyping('xd.fp4', { markCustom: true })" @commit="store.endEditGroup()" />
            <UiField label="IPv4 池大小 · poolSize" :model-value="d.fakeDnsSize4 ?? 65535" type="number" placeholder="65535" @update:model-value="d.fakeDnsSize4 = $event" @typing="store.saveTyping('xd.fs4', { markCustom: true })" @commit="store.endEditGroup()" />
            <UiField label="IPv6 虚拟池（可选）" :model-value="d.fakeDnsPool6" placeholder="fc00::/18" @update:model-value="d.fakeDnsPool6 = $event" @typing="store.saveTyping('xd.fp6', { markCustom: true })" @commit="store.endEditGroup()" />
            <UiField label="IPv6 池大小" :model-value="d.fakeDnsSize6 ?? 65535" type="number" placeholder="65535" @update:model-value="d.fakeDnsSize6 = $event" @typing="store.saveTyping('xd.fs6', { markCustom: true })" @commit="store.endEditGroup()" />
          </div>
        </UiPanel>
      </div>
    </Transition>
  </div>
</template>

<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";
import DnsTextServerList from "@/components/subgraft/DnsTextServerList.vue";

const store = useSubGraft();
const { t } = useI18n();
const client = computed(() => store.state.project.client);
const d = computed(() => store.cfg.value.dns);
</script>

<template>
  <div class="space-y-4">
    <!-- Loon -->
    <template v-if="client === 'loon'">
      <UiPanel :title="t('DNS 服务器 · dns-server', 'DNS Servers')" list>
        <DnsTextServerList path="dns.servers" :label="t('DNS 服务器', 'DNS Servers')" />
      </UiPanel>

      <UiPanel :title="t('加密 DNS 与 Hosts', 'Encrypted DNS & Hosts')">
        <div class="grid grid-cols-1 gap-3">
          <UiField :label="t('DoH 地址 · doh-server', 'DoH Server')" :model-value="d.doh" wide @update:model-value="d.doh = $event" @typing="store.saveTyping('ld.doh', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('DoQ 地址 · doq-server', 'DoQ Server')" :model-value="d.doq" wide @update:model-value="d.doq = $event" @typing="store.saveTyping('ld.doq', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('[Host] 域名映射', 'Host Mappings')" :model-value="d.hosts" area wide @update:model-value="d.hosts = $event" @typing="store.saveTyping('ld.hosts', { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
      </UiPanel>
    </template>

    <!-- Quantumult X -->
    <template v-else-if="client === 'quantumultx'">
      <UiPanel :title="t('DNS 服务器 · server', 'DNS Servers')" list>
        <DnsTextServerList path="dns.servers" :label="t('DNS 服务器', 'DNS Servers')" />
      </UiPanel>

      <UiPanel :title="t('Quantumult X · [dns]', 'Quantumult X DNS')">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField :label="t('DoH 地址 · doh-server', 'DoH Server')" :model-value="d.doh" wide @update:model-value="d.doh = $event" @typing="store.saveTyping('qd.doh', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('DoQ 地址 · doq-server', 'DoQ Server')" :model-value="d.doq" wide @update:model-value="d.doq = $event" @typing="store.saveTyping('qd.doq', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('原生 DNS 规则', 'Native DNS Rules')" :model-value="d.policies" area wide :placeholder="t('例如 server = /*.example.cn/223.5.5.5', 'e.g. server = /*.example.cn/223.5.5.5')" @update:model-value="d.policies = $event" @typing="store.saveTyping('qd.pol', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField inline :label="t('过滤 IPv4 污染应答 · circumvent-ipv4-answer', 'Filter Polluted IPv4 Answers')" :model-value="d.circumventIpv4" placeholder="127.0.0.1, 0.0.0.0" @update:model-value="d.circumventIpv4 = $event" @typing="store.saveTyping('qd.c4', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField inline :label="t('过滤 IPv6 污染应答 · circumvent-ipv6-answer', 'Filter Polluted IPv6 Answers')" :model-value="d.circumventIpv6" placeholder="::1" @update:model-value="d.circumventIpv6 = $event" @typing="store.saveTyping('qd.c6', { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
        <UiToggleRow :label="t('忽略系统 DNS · no-system', 'Ignore System DNS')" :model-value="Boolean(d.noSystem)" @update:model-value="d.noSystem = $event; store.save({ markCustom: true })" />
        <UiToggleRow :label="t('不解析 IPv6 · no-ipv6', 'Disable IPv6 Resolution')" :model-value="Boolean(d.noIpv6)" @update:model-value="d.noIpv6 = $event; store.save({ markCustom: true })" />
        <UiToggleRow :label="t('优先 DoH3 · prefer-doh3', 'Prefer DoH3')" :model-value="Boolean(d.preferDoh3)" @update:model-value="d.preferDoh3 = $event; store.save({ markCustom: true })" />
      </UiPanel>
    </template>

    <!-- Shadowrocket -->
    <template v-else>
      <UiPanel :title="t('DNS 服务器 · dns-server', 'DNS Servers')" list>
        <DnsTextServerList path="dns.servers" :label="t('DNS 服务器', 'DNS Servers')" />
      </UiPanel>

      <UiPanel :title="t('回退策略与 Hosts', 'Fallback & Hosts')">
        <div class="grid grid-cols-1 gap-3">
          <UiField :label="t('备用解析 · fallback-dns-server', 'Fallback DNS Server')" :model-value="d.fallback" wide @update:model-value="d.fallback = $event" @typing="store.saveTyping('srd.fb', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('[Host] 域名映射', 'Host Mappings')" :model-value="d.hosts" area wide @update:model-value="d.hosts = $event" @typing="store.saveTyping('srd.hosts', { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
        <UiToggleRow :label="t('回退到系统 DNS · dns-fallback-system', 'Fallback to System DNS')" :model-value="Boolean(d.dnsFallbackSystem)" @update:model-value="d.dnsFallbackSystem = $event; store.save({ markCustom: true })" />
        <UiToggleRow :label="t('直连使用系统 DNS · dns-direct-system', 'Use System DNS for Direct')" :model-value="Boolean(d.dnsDirectSystem)" @update:model-value="d.dnsDirectSystem = $event; store.save({ markCustom: true })" />
        <UiToggleRow :label="t('直连解析失败回退代理 · dns-direct-fallback-proxy', 'Fallback Direct DNS Failures to Proxy')" :model-value="Boolean(d.dnsDirectFallbackProxy)" @update:model-value="d.dnsDirectFallbackProxy = $event; store.save({ markCustom: true })" />
      </UiPanel>
    </template>
  </div>
</template>

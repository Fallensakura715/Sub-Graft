<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";
import DnsTextServerList from "@/components/subgraft/DnsTextServerList.vue";

const store = useSubGraft();
const client = computed(() => store.state.project.client);
const d = computed(() => store.cfg.value.dns);
</script>

<template>
  <div class="space-y-4">
    <!-- Loon -->
    <template v-if="client === 'loon'">
      <UiPanel title="DNS 服务器 · dns-server" list>
        <DnsTextServerList path="dns.servers" label="dns-server" />
      </UiPanel>

      <UiPanel title="加密 DNS 与 Hosts">
        <div class="grid grid-cols-1 gap-3">
          <UiField label="doh-server" :model-value="d.doh" wide @update:model-value="d.doh = $event" @typing="store.saveTyping('ld.doh', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="doq-server" :model-value="d.doq" wide @update:model-value="d.doq = $event" @typing="store.saveTyping('ld.doq', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="[Host] 域名映射" :model-value="d.hosts" area wide @update:model-value="d.hosts = $event" @typing="store.saveTyping('ld.hosts', { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
      </UiPanel>
    </template>

    <!-- Quantumult X -->
    <template v-else-if="client === 'quantumultx'">
      <UiPanel title="DNS 服务器 · server" list>
        <DnsTextServerList path="dns.servers" label="server" />
      </UiPanel>

      <UiPanel title="Quantumult X · [dns]">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField label="doh-server" :model-value="d.doh" wide @update:model-value="d.doh = $event" @typing="store.saveTyping('qd.doh', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="doq-server" :model-value="d.doq" wide @update:model-value="d.doq = $event" @typing="store.saveTyping('qd.doq', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="原生 DNS 规则" :model-value="d.policies" area wide placeholder="例如 server = /*.example.cn/223.5.5.5" @update:model-value="d.policies = $event" @typing="store.saveTyping('qd.pol', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="过滤 IPv4 污染应答 · circumvent-ipv4-answer" :model-value="d.circumventIpv4" placeholder="127.0.0.1, 0.0.0.0" @update:model-value="d.circumventIpv4 = $event" @typing="store.saveTyping('qd.c4', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="过滤 IPv6 污染应答 · circumvent-ipv6-answer" :model-value="d.circumventIpv6" placeholder="::1" @update:model-value="d.circumventIpv6 = $event" @typing="store.saveTyping('qd.c6', { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
        <UiToggleRow label="忽略系统 DNS · no-system" :model-value="Boolean(d.noSystem)" @update:model-value="d.noSystem = $event; store.save({ markCustom: true })" />
        <UiToggleRow label="不解析 IPv6 · no-ipv6" :model-value="Boolean(d.noIpv6)" @update:model-value="d.noIpv6 = $event; store.save({ markCustom: true })" />
        <UiToggleRow label="优先 DoH3 · prefer-doh3" :model-value="Boolean(d.preferDoh3)" @update:model-value="d.preferDoh3 = $event; store.save({ markCustom: true })" />
      </UiPanel>
    </template>

    <!-- Shadowrocket -->
    <template v-else>
      <UiPanel title="DNS 服务器 · dns-server" list>
        <DnsTextServerList path="dns.servers" label="dns-server" />
      </UiPanel>

      <UiPanel title="回退策略与 Hosts">
        <div class="grid grid-cols-1 gap-3">
          <UiField label="fallback-dns-server" :model-value="d.fallback" wide @update:model-value="d.fallback = $event" @typing="store.saveTyping('srd.fb', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="[Host] 域名映射" :model-value="d.hosts" area wide @update:model-value="d.hosts = $event" @typing="store.saveTyping('srd.hosts', { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
        <UiToggleRow label="回退到系统 DNS · dns-fallback-system" :model-value="Boolean(d.dnsFallbackSystem)" @update:model-value="d.dnsFallbackSystem = $event; store.save({ markCustom: true })" />
        <UiToggleRow label="直连使用系统 DNS · dns-direct-system" :model-value="Boolean(d.dnsDirectSystem)" @update:model-value="d.dnsDirectSystem = $event; store.save({ markCustom: true })" />
        <UiToggleRow label="直连解析失败回退代理 · dns-direct-fallback-proxy" :model-value="Boolean(d.dnsDirectFallbackProxy)" @update:model-value="d.dnsDirectFallbackProxy = $event; store.save({ markCustom: true })" />
      </UiPanel>
    </template>
  </div>
</template>

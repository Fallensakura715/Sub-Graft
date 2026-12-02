<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";

const store = useSubGraft();
const i = computed(() => store.cfg.value.inbound);
const order = computed(
  () => store.state.project.uiOrder.xray?.inboundEntries || ["socks", "http", "tun", "dns"],
);
</script>

<template>
  <UiPanel
    title="内置入站 · inbounds"
    note="拖动条目可调整入站顺序。"
    list
  >
    <UiEntryList class="flex flex-col gap-2">
      <template v-for="(entry, idx) in order">
        <!-- SOCKS5 -->
        <UiEntryCard
          v-if="entry === 'socks'"
          key="socks"
          kind="inbound.entries"
          item-id="socks"
          name="SOCKS5 入站"
          type-badge="socks"
          :preview="`${i.socksTag || 'socks-in'} · ${i.socksListen}:${i.socksPort}${i.socks ? '' : ' · 未启用'}`"
          :disabled="!i.socks"
          sort-zone="inbound.entries"
          :sort-index="idx"
        >
          <template #controls>
            <UiSwitch :model-value="Boolean(i.socks)" label="启用 SOCKS5 入站" @update:model-value="i.socks = $event; store.save({ markCustom: true })" />
          </template>
          <p class="text-xs text-muted">本机 SOCKS5 代理端口，支持 TCP 与 UDP 转发。</p>
          <div class="subgraft-collapse" :data-open="i.socks ? 'true' : 'false'">
            <div class="subgraft-collapse-inner" :inert="!i.socks">
              <div class="space-y-2.5 px-0.5 pb-1">
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <UiField label="标签 · tag" :model-value="i.socksTag || 'socks-in'" placeholder="socks-in" @update:model-value="i.socksTag = $event" @typing="store.saveTyping('xi.st', { markCustom: true })" @commit="store.endEditGroup()" />
                  <UiField label="监听地址 · listen" :model-value="i.socksListen" placeholder="127.0.0.1" @update:model-value="i.socksListen = $event" @typing="store.saveTyping('xi.sl', { markCustom: true })" @commit="store.endEditGroup()" />
                  <UiField label="端口 · port" :model-value="i.socksPort" type="number" placeholder="10808" @update:model-value="i.socksPort = $event" @typing="store.saveTyping('xi.sp', { markCustom: true })" @commit="store.endEditGroup()" />
                  <UiField label="认证方式 · auth" :model-value="i.socksAuth || 'noauth'" :options="['noauth', 'password']" inline compact @update:model-value="i.socksAuth = $event" @commit="store.save({ markCustom: true })" />
                </div>
                <div class="subgraft-collapse" :data-open="i.socksAuth === 'password' ? 'true' : 'false'">
                  <div class="subgraft-collapse-inner" :inert="i.socksAuth !== 'password'">
                    <div class="grid grid-cols-1 gap-3 px-0.5 pb-1 sm:grid-cols-2">
                      <UiField label="用户名" :model-value="i.socksUsername" sensitive @update:model-value="i.socksUsername = $event" @typing="store.saveTyping('xi.su', { markCustom: true })" @commit="store.endEditGroup()" />
                      <UiField label="密码" :model-value="i.socksPassword" type="password" sensitive @update:model-value="i.socksPassword = $event" @typing="store.saveTyping('xi.spw', { markCustom: true })" @commit="store.endEditGroup()" />
                    </div>
                  </div>
                </div>
                <UiToggleRow label="允许 UDP 转发 · udp" :model-value="i.socksUdp !== false" @update:model-value="i.socksUdp = $event; store.save({ markCustom: true })" />
              </div>
            </div>
          </div>
        </UiEntryCard>

        <!-- HTTP -->
        <UiEntryCard
          v-else-if="entry === 'http'"
          key="http"
          kind="inbound.entries"
          item-id="http"
          name="HTTP 入站"
          type-badge="http"
          :preview="`${i.httpTag || 'http-in'} · ${i.httpListen}:${i.httpPort}${i.http ? '' : ' · 未启用'}`"
          :disabled="!i.http"
          sort-zone="inbound.entries"
          :sort-index="idx"
        >
          <template #controls>
            <UiSwitch :model-value="Boolean(i.http)" label="启用 HTTP 入站" @update:model-value="i.http = $event; store.save({ markCustom: true })" />
          </template>
          <p class="text-xs text-muted">本机 HTTP / HTTPS 代理端口。</p>
          <div class="subgraft-collapse" :data-open="i.http ? 'true' : 'false'">
            <div class="subgraft-collapse-inner" :inert="!i.http">
              <div class="space-y-2.5 px-0.5 pb-1">
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <UiField label="标签 · tag" :model-value="i.httpTag || 'http-in'" placeholder="http-in" @update:model-value="i.httpTag = $event" @typing="store.saveTyping('xi.ht', { markCustom: true })" @commit="store.endEditGroup()" />
                  <UiField label="监听地址 · listen" :model-value="i.httpListen" placeholder="127.0.0.1" @update:model-value="i.httpListen = $event" @typing="store.saveTyping('xi.hl', { markCustom: true })" @commit="store.endEditGroup()" />
                  <UiField label="端口 · port" :model-value="i.httpPort" type="number" placeholder="10809" @update:model-value="i.httpPort = $event" @typing="store.saveTyping('xi.hp', { markCustom: true })" @commit="store.endEditGroup()" />
                  <UiField label="认证用户名（可选）" :model-value="i.httpUsername" sensitive @update:model-value="i.httpUsername = $event" @typing="store.saveTyping('xi.hu', { markCustom: true })" @commit="store.endEditGroup()" />
                  <UiField label="认证密码" :model-value="i.httpPassword" type="password" sensitive @update:model-value="i.httpPassword = $event" @typing="store.saveTyping('xi.hpw', { markCustom: true })" @commit="store.endEditGroup()" />
                </div>
                <UiToggleRow label="允许透明代理 · allowTransparent" :model-value="Boolean(i.httpAllowTransparent)" @update:model-value="i.httpAllowTransparent = $event; store.save({ markCustom: true })" />
              </div>
            </div>
          </div>
        </UiEntryCard>

        <!-- TUN -->
        <UiEntryCard
          v-else-if="entry === 'tun'"
          key="tun"
          kind="inbound.entries"
          item-id="tun"
          name="TUN 虚拟网卡"
          type-badge="tun"
          :preview="`${i.tunTag || 'tun-in'} · ${i.tunName || 'xray0'}${i.tun ? '' : ' · 未启用'}`"
          :disabled="!i.tun"
          sort-zone="inbound.entries"
          :sort-index="idx"
        >
          <template #controls>
            <UiSwitch :model-value="Boolean(i.tun)" label="启用 TUN 入站" @update:model-value="i.tun = $event; store.save({ markCustom: true })" />
          </template>
          <p class="text-xs text-muted">运行 Xray 客户端时需要管理员 / root 网络权限。</p>
          <div class="subgraft-collapse" :data-open="i.tun ? 'true' : 'false'">
            <div class="subgraft-collapse-inner" :inert="!i.tun">
              <div class="space-y-2.5 px-0.5 pb-1">
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <UiField label="标签 · tag" :model-value="i.tunTag || 'tun-in'" placeholder="tun-in" @update:model-value="i.tunTag = $event" @typing="store.saveTyping('xi.tt', { markCustom: true })" @commit="store.endEditGroup()" />
                  <UiField label="网卡名称 · name" :model-value="i.tunName" placeholder="xray0" @update:model-value="i.tunName = $event" @typing="store.saveTyping('xi.tn', { markCustom: true })" @commit="store.endEditGroup()" />
                  <UiField label="MTU" :model-value="i.tunMtu ?? 1500" type="number" placeholder="1500" @update:model-value="i.tunMtu = $event" @typing="store.saveTyping('xi.tm', { markCustom: true })" @commit="store.endEditGroup()" />
                  <UiField label="网关地址 · gateway（每行一个）" :model-value="i.tunGateway" area :rows="2" placeholder="172.19.0.1/30" @update:model-value="i.tunGateway = $event" @typing="store.saveTyping('xi.tg', { markCustom: true })" @commit="store.endEditGroup()" />
                  <UiField label="网卡 DNS · dns（每行一个）" :model-value="i.tunDns" area :rows="2" placeholder="172.19.0.2" @update:model-value="i.tunDns = $event" @typing="store.saveTyping('xi.td', { markCustom: true })" @commit="store.endEditGroup()" />
                  <UiField label="自动出站网卡 · autoOutboundsInterface" :model-value="i.tunAutoOutboundsInterface" wide placeholder="留空自动选择" @update:model-value="i.tunAutoOutboundsInterface = $event" @typing="store.saveTyping('xi.taoi', { markCustom: true })" @commit="store.endEditGroup()" />
                </div>
                <UiToggleRow label="自动接管系统 DNS · autoSystemDnsToGateway" :model-value="Boolean(i.tunAutoSystemDns)" @update:model-value="i.tunAutoSystemDns = $event; store.save({ markCustom: true })" />
              </div>
            </div>
          </div>
        </UiEntryCard>

        <!-- DNS inbound -->
        <UiEntryCard
          v-else
          key="dns"
          kind="inbound.entries"
          item-id="dns"
          name="本地 DNS 入站"
          type-badge="dokodemo"
          :preview="`${i.dnsTag || 'dns-in'} · ${i.dnsListen}:${i.dnsPort}${i.dnsInbound ? '' : ' · 未启用'}`"
          :disabled="!i.dnsInbound"
          sort-zone="inbound.entries"
          :sort-index="idx"
        >
          <template #controls>
            <UiSwitch :model-value="Boolean(i.dnsInbound)" label="启用本地 DNS 隧道入站" @update:model-value="i.dnsInbound = $event; store.save({ markCustom: true })" />
          </template>
          <p class="text-xs text-muted">将发往本机 DNS 端口的查询转发到 Xray 内置 dns-out（FakeDNS 常用）。</p>
          <div class="subgraft-collapse" :data-open="i.dnsInbound ? 'true' : 'false'">
            <div class="subgraft-collapse-inner" :inert="!i.dnsInbound">
              <div class="grid grid-cols-1 gap-3 px-0.5 pb-1 sm:grid-cols-2">
                <UiField label="标签 · tag" :model-value="i.dnsTag || 'dns-in'" placeholder="dns-in" @update:model-value="i.dnsTag = $event" @typing="store.saveTyping('xi.dt', { markCustom: true })" @commit="store.endEditGroup()" />
                <UiField label="监听地址 · listen" :model-value="i.dnsListen" placeholder="127.0.0.1" @update:model-value="i.dnsListen = $event" @typing="store.saveTyping('xi.dl', { markCustom: true })" @commit="store.endEditGroup()" />
                <UiField label="监听端口 · port" :model-value="i.dnsPort ?? 1053" type="number" placeholder="1053" @update:model-value="i.dnsPort = $event" @typing="store.saveTyping('xi.dp', { markCustom: true })" @commit="store.endEditGroup()" />
                <UiField label="目标 DNS · address" :model-value="i.dnsAddress" placeholder="1.1.1.1" @update:model-value="i.dnsAddress = $event" @typing="store.saveTyping('xi.da', { markCustom: true })" @commit="store.endEditGroup()" />
                <UiField label="目标端口" :model-value="i.dnsTargetPort ?? 53" type="number" placeholder="53" @update:model-value="i.dnsTargetPort = $event" @typing="store.saveTyping('xi.dtp', { markCustom: true })" @commit="store.endEditGroup()" />
                <UiField label="传输协议 · network" :model-value="i.dnsNetwork || 'tcp,udp'" :options="['tcp,udp', 'udp', 'tcp']" inline compact @update:model-value="i.dnsNetwork = $event" @commit="store.save({ markCustom: true })" />
              </div>
            </div>
          </div>
        </UiEntryCard>
      </template>
    </UiEntryList>
  </UiPanel>
</template>

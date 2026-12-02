<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";
import UiDisclosure from "@/components/ui/UiDisclosure.vue";
import MihomoListenersPanel from "./MihomoListenersPanel.vue";

const store = useSubGraft();
const i = computed(() => store.cfg.value.inbound);
</script>

<template>
  <div class="space-y-4">
    <!-- Base ports panel -->
    <UiPanel title="基础端口与访问控制">
      <template #action>
        <UiSwitch
          :model-value="Boolean(i.mixed)"
          label="启用 Mixed 端口"
          @update:model-value="i.mixed = $event; store.save({ markCustom: true })"
        />
      </template>

      <div class="subgraft-collapse" :data-open="i.mixed ? 'true' : 'false'">
        <div class="subgraft-collapse-inner" :inert="!i.mixed">
          <div class="px-0.5 pb-1">
            <UiField
              label="Mixed 端口 · mixed-port"
              :model-value="i.port"
              type="number"
              inline
              wide
              narrow
              placeholder="7890"
              @update:model-value="i.port = $event"
              @typing="store.saveTyping('mi.port', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
          </div>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField label="监听地址 · bind-address" :model-value="i.listen" inline wide placeholder="127.0.0.1 或 *" @update:model-value="i.listen = $event" @typing="store.saveTyping('mi.lis', { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField label="认证用户名（可选）" :model-value="i.username" sensitive @update:model-value="i.username = $event" @typing="store.saveTyping('mi.user', { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField label="认证密码" :model-value="i.password" type="password" sensitive @update:model-value="i.password = $event" @typing="store.saveTyping('mi.pw', { markCustom: true })" @commit="store.endEditGroup()" />
      </div>

      <UiToggleRow label="允许局域网连接 · allow-lan" :model-value="Boolean(i.allowLan)" @update:model-value="i.allowLan = $event; store.save({ markCustom: true })" />

      <UiDisclosure disclosure-key="mihomo-inbound-more" title="独立端口与访问控制">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField label="HTTP 端口 · port" :model-value="i.httpPort" type="number" placeholder="可选" @update:model-value="i.httpPort = $event" @typing="store.saveTyping('mi.hp', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="SOCKS5 端口 · socks-port" :model-value="i.socksPort" type="number" placeholder="可选" @update:model-value="i.socksPort = $event" @typing="store.saveTyping('mi.sp', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="Redir 端口 · redir-port" :model-value="i.redirPort" type="number" placeholder="Linux 可选" @update:model-value="i.redirPort = $event" @typing="store.saveTyping('mi.rp', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="TProxy 端口 · tproxy-port" :model-value="i.tproxyPort" type="number" placeholder="Linux 可选" @update:model-value="i.tproxyPort = $event" @typing="store.saveTyping('mi.tp', { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
        <div class="subgraft-collapse" :data-open="i.allowLan ? 'true' : 'false'">
          <div class="subgraft-collapse-inner" :inert="!i.allowLan">
            <div class="grid grid-cols-1 gap-3 px-0.5 pb-1 sm:grid-cols-2">
              <UiField label="允许局域网网段 · lan-allowed-ips" :model-value="i.lanAllowedIps" area :rows="2" placeholder="0.0.0.0/0" @update:model-value="i.lanAllowedIps = $event" @typing="store.saveTyping('mi.lai', { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="禁止局域网网段 · lan-disallowed-ips" :model-value="i.lanDisallowedIps" area :rows="2" placeholder="192.168.0.3/32" @update:model-value="i.lanDisallowedIps = $event" @typing="store.saveTyping('mi.ldi', { markCustom: true })" @commit="store.endEditGroup()" />
            </div>
          </div>
        </div>
        <UiField label="跳过认证网段 · skip-auth-prefixes" :model-value="i.skipAuthPrefixes" area :rows="2" wide placeholder="127.0.0.1/8" @update:model-value="i.skipAuthPrefixes = $event" @typing="store.saveTyping('mi.sap', { markCustom: true })" @commit="store.endEditGroup()" />
        <UiToggleRow label="入站 TCP Fast Open · inbound-tfo" :model-value="Boolean(i.inboundTfo)" @update:model-value="i.inboundTfo = $event; store.save({ markCustom: true })" />
        <UiToggleRow label="入站 MPTCP · inbound-mptcp" :model-value="Boolean(i.inboundMptcp)" @update:model-value="i.inboundMptcp = $event; store.save({ markCustom: true })" />
      </UiDisclosure>
    </UiPanel>

    <!-- TUN panel -->
    <UiPanel
      title="TUN 虚拟网卡 · tun"
      collapsible
      :open="Boolean(i.tun)"
      note="运行客户端时需要相应的系统网络权限。"
      closed-note="已关闭 TUN 虚拟网卡；开启后可接管系统流量。"
    >
      <template #action>
        <UiSwitch
          :model-value="Boolean(i.tun)"
          label="启用 TUN"
          @update:model-value="i.tun = $event; store.save({ markCustom: true })"
        />
      </template>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField label="设备名称（留空自动选择）" :model-value="i.device" placeholder="例如 Meta" @update:model-value="i.device = $event" @typing="store.saveTyping('mi.dev', { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField label="MTU" :model-value="i.mtu" type="number" placeholder="9000" @update:model-value="i.mtu = $event" @typing="store.saveTyping('mi.mtu', { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField label="协议栈 · stack" :model-value="i.stack" :options="['mixed', 'system', 'gvisor']" inline compact @update:model-value="i.stack = $event" @commit="store.save({ markCustom: true })" />
      </div>
      <UiToggleRow label="自动路由 · auto-route" :model-value="Boolean(i.autoRoute)" @update:model-value="i.autoRoute = $event; store.save({ markCustom: true })" />
      <UiToggleRow label="严格路由 · strict-route" :model-value="Boolean(i.strictRoute)" @update:model-value="i.strictRoute = $event; store.save({ markCustom: true })" />

      <UiDisclosure disclosure-key="mihomo-tun-more" title="更多 TUN 参数">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField label="IPv4 网卡地址 · inet4-address" :model-value="i.inet4Address" placeholder="198.18.0.1/30（可选）" @update:model-value="i.inet4Address = $event" @typing="store.saveTyping('mi.i4', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="IPv6 网卡地址 · inet6-address" :model-value="i.inet6Address" placeholder="fdfe:dcba:9876::1/126（可选）" @update:model-value="i.inet6Address = $event" @typing="store.saveTyping('mi.i6', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="DNS 劫持 · dns-hijack（每行一个）" :model-value="i.dnsHijack ?? 'any:53'" area :rows="2" @update:model-value="i.dnsHijack = $event" @typing="store.saveTyping('mi.dh', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="仅代理路由网段 · route-address" :model-value="i.routeAddress" area :rows="2" placeholder="留空代理全部" @update:model-value="i.routeAddress = $event" @typing="store.saveTyping('mi.ra', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="排除路由网段 · route-exclude-address" :model-value="i.routeExclude" area :rows="2" placeholder="192.168.0.0/16" @update:model-value="i.routeExclude = $event" @typing="store.saveTyping('mi.re', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="UDP 超时（秒）· udp-timeout" :model-value="i.udpTimeout" type="number" placeholder="300" @update:model-value="i.udpTimeout = $event" @typing="store.saveTyping('mi.ut', { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
        <UiToggleRow label="自动检测出站网卡 · auto-detect-interface" :model-value="i.autoDetectInterface !== false" @update:model-value="i.autoDetectInterface = $event; store.save({ markCustom: true })" />
        <UiToggleRow label="自动重定向 · auto-redirect" :model-value="Boolean(i.autoRedirect)" @update:model-value="i.autoRedirect = $event; store.save({ markCustom: true })" />
        <UiToggleRow label="独立端点 NAT · endpoint-independent-nat" :model-value="Boolean(i.endpointIndependentNat)" @update:model-value="i.endpointIndependentNat = $event; store.save({ markCustom: true })" />
        <UiToggleRow label="启用 GSO 聚合 · gso" :model-value="Boolean(i.gso)" @update:model-value="i.gso = $event; store.save({ markCustom: true })" />
      </UiDisclosure>
    </UiPanel>

    <MihomoListenersPanel />
  </div>
</template>

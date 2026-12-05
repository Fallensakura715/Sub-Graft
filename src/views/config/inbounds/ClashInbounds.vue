<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { entryStateKey } from "@/shared/model.js";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";
import UiDisclosure from "@/components/ui/UiDisclosure.vue";
import ClashListenersPanel from "./ClashListenersPanel.vue";

const store = useSubGraft();
const { t } = useI18n();
const i = computed(() => store.cfg.value.inbound);

function setInboundToggle(field, entryName, checked) {
  const next = Boolean(checked);
  i.value[field] = next;
  if (next) {
    const key = entryStateKey("inbound.entries", entryName);
    if (
      store.cfg.value.entryEnabled &&
      Object.hasOwn(store.cfg.value.entryEnabled, key)
    ) {
      delete store.cfg.value.entryEnabled[key];
    }
  }
  store.save({ markCustom: true });
}

const stackOptions = computed(() => [
  ["mixed", t("mixed", "Mixed")],
  ["system", t("system", "System")],
  ["gvisor", t("gvisor", "gVisor")],
]);
</script>

<template>
  <div class="space-y-4">
    <!-- Base ports panel -->
    <UiPanel :title="t('基础端口与访问控制', 'Base Ports & Access Control')">
      <template #action>
        <UiSwitch
          :model-value="Boolean(i.mixed)"
          :label="t('启用 Mixed 端口', 'Enable Mixed Port')"
          @update:model-value="setInboundToggle('mixed', 'mixed', $event)"
        />
      </template>

      <div class="subgraft-collapse" :data-open="i.mixed ? 'true' : 'false'">
        <div class="subgraft-collapse-inner" :inert="!i.mixed">
          <div class="px-0.5 pb-1">
            <UiField
              :label="t('Mixed 端口 · mixed-port', 'Mixed Port')"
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
        <UiField :label="t('监听地址 · bind-address', 'Listen Address')" :model-value="i.listen" inline wide :placeholder="t('127.0.0.1 或 *', '127.0.0.1 or *')" @update:model-value="i.listen = $event" @typing="store.saveTyping('mi.lis', { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField :label="t('认证用户名（可选）', 'Auth Username (Optional)')" :model-value="i.username" sensitive @update:model-value="i.username = $event" @typing="store.saveTyping('mi.user', { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField :label="t('认证密码', 'Auth Password')" :model-value="i.password" type="password" sensitive @update:model-value="i.password = $event" @typing="store.saveTyping('mi.pw', { markCustom: true })" @commit="store.endEditGroup()" />
      </div>

      <UiToggleRow :label="t('允许局域网连接 · allow-lan', 'Allow LAN Connections')" :model-value="Boolean(i.allowLan)" @update:model-value="i.allowLan = $event; store.save({ markCustom: true })" />

      <UiDisclosure disclosure-key="clash-inbound-more" :title="t('独立端口与访问控制', 'Individual Ports & Access Control')">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField :label="t('HTTP 端口 · port', 'HTTP Port')" :model-value="i.httpPort" type="number" :placeholder="t('可选', 'Optional')" @update:model-value="i.httpPort = $event" @typing="store.saveTyping('mi.hp', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('SOCKS5 端口 · socks-port', 'SOCKS5 Port')" :model-value="i.socksPort" type="number" :placeholder="t('可选', 'Optional')" @update:model-value="i.socksPort = $event" @typing="store.saveTyping('mi.sp', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('Redir 端口 · redir-port', 'Redir Port')" :model-value="i.redirPort" type="number" :placeholder="t('Linux 可选', 'Optional (Linux)')" @update:model-value="i.redirPort = $event" @typing="store.saveTyping('mi.rp', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('TProxy 端口 · tproxy-port', 'TProxy Port')" :model-value="i.tproxyPort" type="number" :placeholder="t('Linux 可选', 'Optional (Linux)')" @update:model-value="i.tproxyPort = $event" @typing="store.saveTyping('mi.tp', { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
        <div class="subgraft-collapse" :data-open="i.allowLan ? 'true' : 'false'">
          <div class="subgraft-collapse-inner" :inert="!i.allowLan">
            <div class="grid grid-cols-1 gap-3 px-0.5 pb-1 sm:grid-cols-2">
              <UiField :label="t('允许局域网网段 · lan-allowed-ips', 'Allowed LAN Subnets')" :model-value="i.lanAllowedIps" area :rows="2" placeholder="0.0.0.0/0" @update:model-value="i.lanAllowedIps = $event" @typing="store.saveTyping('mi.lai', { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField :label="t('禁止局域网网段 · lan-disallowed-ips', 'Disallowed LAN Subnets')" :model-value="i.lanDisallowedIps" area :rows="2" placeholder="192.168.0.3/32" @update:model-value="i.lanDisallowedIps = $event" @typing="store.saveTyping('mi.ldi', { markCustom: true })" @commit="store.endEditGroup()" />
            </div>
          </div>
        </div>
        <UiField :label="t('跳过认证网段 · skip-auth-prefixes', 'Skip Auth Subnets')" :model-value="i.skipAuthPrefixes" area :rows="2" wide placeholder="127.0.0.1/8" @update:model-value="i.skipAuthPrefixes = $event" @typing="store.saveTyping('mi.sap', { markCustom: true })" @commit="store.endEditGroup()" />
        <UiToggleRow :label="t('入站 TCP Fast Open · inbound-tfo', 'Inbound TCP Fast Open')" :model-value="Boolean(i.inboundTfo)" @update:model-value="i.inboundTfo = $event; store.save({ markCustom: true })" />
        <UiToggleRow :label="t('入站 MPTCP · inbound-mptcp', 'Inbound MPTCP')" :model-value="Boolean(i.inboundMptcp)" @update:model-value="i.inboundMptcp = $event; store.save({ markCustom: true })" />
      </UiDisclosure>
    </UiPanel>

    <!-- TUN panel -->
    <UiPanel
      :title="t('TUN 虚拟网卡 · tun', 'TUN Virtual Interface')"
      collapsible
      :open="Boolean(i.tun)"
      :note="t('运行客户端时需要相应的系统网络权限。', 'Requires elevated system network permissions when running the client.')"
      :closed-note="t('已关闭 TUN 虚拟网卡；开启后可接管系统流量。', 'TUN virtual interface is disabled. Enable it to capture system traffic.')"
    >
      <template #action>
        <UiSwitch
          :model-value="Boolean(i.tun)"
          :label="t('启用 TUN', 'Enable TUN')"
          @update:model-value="setInboundToggle('tun', 'tun', $event)"
        />
      </template>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField :label="t('设备名称（留空自动选择）', 'Device Name (auto if empty)')" :model-value="i.device" :placeholder="t('例如 Meta', 'e.g. Meta')" @update:model-value="i.device = $event" @typing="store.saveTyping('mi.dev', { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField label="MTU" :model-value="i.mtu" type="number" placeholder="9000" @update:model-value="i.mtu = $event" @typing="store.saveTyping('mi.mtu', { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField :label="t('协议栈 · stack', 'Network Stack')" :model-value="i.stack" :options="stackOptions" inline compact @update:model-value="i.stack = $event" @commit="store.save({ markCustom: true })" />
      </div>
      <UiToggleRow :label="t('自动路由 · auto-route', 'Auto Route')" :model-value="Boolean(i.autoRoute)" @update:model-value="i.autoRoute = $event; store.save({ markCustom: true })" />
      <UiToggleRow :label="t('严格路由 · strict-route', 'Strict Route')" :model-value="Boolean(i.strictRoute)" @update:model-value="i.strictRoute = $event; store.save({ markCustom: true })" />

      <UiDisclosure disclosure-key="clash-tun-more" :title="t('更多 TUN 参数', 'More TUN Settings')">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField :label="t('IPv4 网卡地址 · inet4-address', 'IPv4 Address')" :model-value="i.inet4Address" :placeholder="t('198.18.0.1/30（可选）', '198.18.0.1/30 (optional)')" @update:model-value="i.inet4Address = $event" @typing="store.saveTyping('mi.i4', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('IPv6 网卡地址 · inet6-address', 'IPv6 Address')" :model-value="i.inet6Address" :placeholder="t('fdfe:dcba:9876::1/126（可选）', 'fdfe:dcba:9876::1/126 (optional)')" @update:model-value="i.inet6Address = $event" @typing="store.saveTyping('mi.i6', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('DNS 劫持 · dns-hijack（每行一个）', 'DNS Hijack (one per line)')" :model-value="i.dnsHijack ?? 'any:53'" area :rows="2" @update:model-value="i.dnsHijack = $event" @typing="store.saveTyping('mi.dh', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('仅代理路由网段 · route-address', 'Included Route Subnets')" :model-value="i.routeAddress" area :rows="2" :placeholder="t('留空代理全部', 'Route all traffic if empty')" @update:model-value="i.routeAddress = $event" @typing="store.saveTyping('mi.ra', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('排除路由网段 · route-exclude-address', 'Excluded Route Subnets')" :model-value="i.routeExclude" area :rows="2" placeholder="192.168.0.0/16" @update:model-value="i.routeExclude = $event" @typing="store.saveTyping('mi.re', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('UDP 超时（秒）· udp-timeout', 'UDP Timeout (s)')" :model-value="i.udpTimeout" type="number" placeholder="300" @update:model-value="i.udpTimeout = $event" @typing="store.saveTyping('mi.ut', { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
        <UiToggleRow :label="t('自动检测出站网卡 · auto-detect-interface', 'Auto-Detect Outbound Interface')" :model-value="i.autoDetectInterface !== false" @update:model-value="i.autoDetectInterface = $event; store.save({ markCustom: true })" />
        <UiToggleRow :label="t('自动重定向 · auto-redirect', 'Auto Redirect')" :model-value="Boolean(i.autoRedirect)" @update:model-value="i.autoRedirect = $event; store.save({ markCustom: true })" />
        <UiToggleRow :label="t('独立端点 NAT · endpoint-independent-nat', 'Endpoint-Independent NAT')" :model-value="Boolean(i.endpointIndependentNat)" @update:model-value="i.endpointIndependentNat = $event; store.save({ markCustom: true })" />
        <UiToggleRow :label="t('启用 GSO 聚合 · gso', 'Enable GSO')" :model-value="Boolean(i.gso)" @update:model-value="i.gso = $event; store.save({ markCustom: true })" />
      </UiDisclosure>
    </UiPanel>

    <ClashListenersPanel />
  </div>
</template>

<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";

const store = useSubGraft();
const client = computed(() => store.state.project.client);
const c = computed(() => store.cfg.value);
const g = computed(() => c.value.general || {});

function setGen(key, value) {
  (c.value.general ??= {})[key] = value;
}
</script>

<template>
  <div class="space-y-4">
    <!-- Loon -->
    <template v-if="client === 'loon'">
      <UiPanel title="网络与共享 · [General]">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField
            label="IP 模式 · ip-mode"
            :model-value="c.dns?.ipMode || 'v4-only'"
            :options="['v4-only', 'dual', 'prefer-v4', 'prefer-v6', 'v6-only']"
            inline
            @update:model-value="(c.dns ??= {}).ipMode = $event"
            @commit="store.save({ markCustom: true })"
          />
          <UiField
            label="网卡模式 · interface-mode"
            :model-value="g.interfaceMode || ''"
            :options="[['auto', 'auto'], ['wifi', 'wifi'], ['cellular', 'cellular']]"
            inline
            clearable
            placeholder="默认"
            @update:model-value="setGen('interfaceMode', $event)"
            @commit="store.save({ markCustom: true })"
          />
          <UiField
            label="域名拒绝方式 · domain-reject-mode"
            :model-value="g.domainRejectMode || ''"
            :options="[['DNS', 'DNS'], ['HTTP', 'HTTP'], ['CLOSE', 'CLOSE']]"
            inline
            clearable
            placeholder="默认"
            @update:model-value="setGen('domainRejectMode', $event)"
            @commit="store.save({ markCustom: true })"
          />
          <UiField
            label="DNS 拒绝应答 · dns-reject-mode"
            :model-value="g.dnsRejectMode || ''"
            :options="[['LoopbackIP', 'LoopbackIP'], ['NXDOMAIN', 'NXDOMAIN']]"
            inline
            clearable
            placeholder="默认"
            @update:model-value="setGen('dnsRejectMode', $event)"
            @commit="store.save({ markCustom: true })"
          />
          <UiField
            label="UDP 回退策略 · udp-fallback-mode"
            :model-value="g.udpFallbackMode || ''"
            :options="[['REJECT', 'REJECT'], ['DIRECT', 'DIRECT']]"
            inline
            clearable
            placeholder="默认"
            @update:model-value="setGen('udpFallbackMode', $event)"
            @commit="store.save({ markCustom: true })"
          />
          <UiField
            label="DNS 劫持地址 · hijack-dns"
            :model-value="g.hijackDns"
            placeholder="*:53"
            @update:model-value="setGen('hijackDns', $event)"
            @typing="store.saveTyping('lg.hdns', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
        </div>
        <UiToggleRow
          label="SNI 嗅探 · sni-sniffing"
          :model-value="Boolean(g.sniSniffing)"
          @update:model-value="setGen('sniSniffing', $event); store.save({ markCustom: true })"
        />
        <UiToggleRow
          label="切换策略断开旧连接 · disconnect-on-policy-change"
          :model-value="Boolean(g.disconnectOnPolicyChange)"
          @update:model-value="setGen('disconnectOnPolicyChange', $event); store.save({ markCustom: true })"
        />
        <UiToggleRow
          label="允许 UDP 转发 · allow-udp-proxy"
          :model-value="g.allowUdpProxy !== false"
          @update:model-value="setGen('allowUdpProxy', $event); store.save({ markCustom: true })"
        />
        <UiToggleRow
          label="允许局域网共享 · allow-wifi-access"
          :model-value="Boolean(g.allowWifiAccess)"
          @update:model-value="setGen('allowWifiAccess', $event); store.save({ markCustom: true })"
        />
        <div class="subgraft-collapse" :data-open="g.allowWifiAccess ? 'true' : 'false'">
          <div class="subgraft-collapse-inner" :inert="!g.allowWifiAccess">
            <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 px-0.5 pt-1 pb-1 sm:grid-cols-2">
              <UiField
                label="HTTP 共享端口 · wifi-access-http-port"
                :model-value="g.wifiHttpPort ?? 7222"
                type="number"
                @update:model-value="setGen('wifiHttpPort', $event)"
                @typing="store.saveTyping('lg.whp', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
              <UiField
                label="SOCKS5 共享端口 · wifi-access-socket5-port"
                :model-value="g.wifiSocksPort ?? 7221"
                type="number"
                @update:model-value="setGen('wifiSocksPort', $event)"
                @typing="store.saveTyping('lg.wsp', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
            </div>
          </div>
        </div>
        <UiToggleRow
          label="禁用 STUN · disable-stun"
          :model-value="Boolean(g.disableStun)"
          @update:model-value="setGen('disableStun', $event); store.save({ markCustom: true })"
        />
        <UiToggleRow
          label="启用 DNS 劫持 · enable-dns-hijack"
          :model-value="Boolean(g.enableDnsHijack)"
          @update:model-value="setGen('enableDnsHijack', $event); store.save({ markCustom: true })"
        />
      </UiPanel>

      <UiPanel title="测速与解析器">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField
            label="节点测速地址 · proxy-test-url"
            :model-value="g.proxyTestUrl"
            @update:model-value="setGen('proxyTestUrl', $event)"
            @typing="store.saveTyping('lg.ptu', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="网络检测地址 · internet-test-url"
            :model-value="g.internetTestUrl"
            @update:model-value="setGen('internetTestUrl', $event)"
            @typing="store.saveTyping('lg.itu', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="测速超时（秒）· test-timeout"
            :model-value="g.testTimeout ?? 5"
            type="number"
            @update:model-value="setGen('testTimeout', $event)"
            @typing="store.saveTyping('lg.tto', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="资源解析器 · resource-parser"
            :model-value="g.resourceParser"
            @update:model-value="setGen('resourceParser', $event)"
            @typing="store.saveTyping('lg.rp', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="SSID 触发器 · ssid-trigger"
            :model-value="g.ssidTrigger"
            wide
            placeholder='"HomeWiFi":DIRECT'
            @update:model-value="setGen('ssidTrigger', $event)"
            @typing="store.saveTyping('lg.ssid', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="GeoIP 数据库 · geoip-url"
            :model-value="g.geoipUrl"
            wide
            placeholder="https://raw.githubusercontent.com/..."
            @update:model-value="setGen('geoipUrl', $event)"
            @typing="store.saveTyping('lg.geoip', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="IP ASN 数据库 · ipasn-url"
            :model-value="g.ipasnUrl"
            wide
            placeholder="https://raw.githubusercontent.com/..."
            @update:model-value="setGen('ipasnUrl', $event)"
            @typing="store.saveTyping('lg.ipasn', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
        </div>
      </UiPanel>

      <UiPanel title="跳过与绕过名单">
        <div class="grid grid-cols-1 gap-3">
          <UiField
            label="跳过代理 · skip-proxy"
            :model-value="g.skipProxy"
            area
            :rows="2"
            wide
            placeholder="192.168.0.0/16, 10.0.0.0/8, localhost, *.local"
            @update:model-value="setGen('skipProxy', $event)"
            @typing="store.saveTyping('lg.sp', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="绕过 TUN · bypass-tun"
            :model-value="g.bypassTun"
            area
            :rows="2"
            wide
            placeholder="10.0.0.0/8, 127.0.0.0/8, 192.168.0.0/16"
            @update:model-value="setGen('bypassTun', $event)"
            @typing="store.saveTyping('lg.bt', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="强制真实 IP · real-ip"
            :model-value="g.realIp"
            area
            :rows="2"
            wide
            placeholder="*.srv.nintendo.net, *.stun.playstation.net"
            @update:model-value="setGen('realIp', $event)"
            @typing="store.saveTyping('lg.rip', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
        </div>
      </UiPanel>
    </template>

    <!-- Quantumult X -->
    <template v-else-if="client === 'quantumultx'">
      <UiPanel title="节点检测与资源 · [general]">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField label="节点测速地址 · server_check_url" :model-value="g.serverCheckUrl" @update:model-value="setGen('serverCheckUrl', $event)" @typing="store.saveTyping('qg.scu', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="测速超时（毫秒）· server_check_timeout" :model-value="g.serverCheckTimeout" type="number" placeholder="3000" @update:model-value="setGen('serverCheckTimeout', $event)" @typing="store.saveTyping('qg.sct', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="网络检测地址 · network_check_url" :model-value="g.networkCheckUrl" @update:model-value="setGen('networkCheckUrl', $event)" @typing="store.saveTyping('qg.ncu', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="节点归属地检测 · geo_location_checker" :model-value="g.geoLocationChecker" @update:model-value="setGen('geoLocationChecker', $event)" @typing="store.saveTyping('qg.glc', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="资源解析器 · resource_parser_url" :model-value="g.resourceParserUrl" @update:model-value="setGen('resourceParserUrl', $event)" @typing="store.saveTyping('qg.rpu', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="配置图标 URL · profile_img_url" :model-value="g.profileImgUrl" @update:model-value="setGen('profileImgUrl', $event)" @typing="store.saveTyping('qg.piu', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="测速 User-Agent" :model-value="g.serverCheckUserAgent" @update:model-value="setGen('serverCheckUserAgent', $event)" @typing="store.saveTyping('qg.scua', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="DoH User-Agent" :model-value="g.dohUserAgent" @update:model-value="setGen('dohUserAgent', $event)" @typing="store.saveTyping('qg.dua', { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
      </UiPanel>

      <UiPanel title="行为与回退策略">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField
            label="拒绝域名行为 · dns_reject_domain_behavior"
            :model-value="g.dnsRejectDomainBehavior || 'loopback'"
            :options="[['loopback', 'loopback'], ['nxdomain', 'nxdomain']]"
            inline
            @update:model-value="setGen('dnsRejectDomainBehavior', $event)"
            @commit="store.save({ markCustom: true })"
          />
          <UiField
            label="UDP 不支持行为"
            :model-value="g.udpPolicyNotSupportedBehavior || ''"
            :options="[['REJECT', 'REJECT'], ['DIRECT', 'DIRECT']]"
            inline
            omit-value="REJECT"
            @update:model-value="setGen('udpPolicyNotSupportedBehavior', $event)"
            @commit="store.save({ markCustom: true })"
          />
          <UiField label="UDP 回退策略 · fallback_udp_policy" :model-value="g.fallbackUdpPolicy" @update:model-value="setGen('fallbackUdpPolicy', $event)" @typing="store.saveTyping('qg.fup', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="运行模式触发 · running_mode_trigger" :model-value="g.runningModeTrigger" placeholder="filter, filter, wifi1:all_direct" @update:model-value="setGen('runningModeTrigger', $event)" @typing="store.saveTyping('qg.rmt', { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
        <UiToggleRow
          label="ICMP 自动回复 · icmp_auto_reply"
          :model-value="Boolean(g.icmpAutoReply)"
          @update:model-value="setGen('icmpAutoReply', $event); store.save({ markCustom: true })"
        />
      </UiPanel>

      <UiPanel title="排除列表与名单">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField label="排除 DNS 域名 · dns_exclusion_list" :model-value="g.dnsExclusionList" area :rows="2" wide @update:model-value="setGen('dnsExclusionList', $event)" @typing="store.saveTyping('qg.del', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="排除路由 · excluded_routes" :model-value="g.excludedRoutes" area :rows="2" wide @update:model-value="setGen('excludedRoutes', $event)" @typing="store.saveTyping('qg.er', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="UDP 白名单 · udp_whitelist" :model-value="g.udpWhitelist" placeholder="1-442, 444-65535" @update:model-value="setGen('udpWhitelist', $event)" @typing="store.saveTyping('qg.uw', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="UDP 丢弃列表 · udp_drop_list" :model-value="g.udpDropList" placeholder="STUN" @update:model-value="setGen('udpDropList', $event)" @typing="store.saveTyping('qg.udl', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="暂停代理 SSID" :model-value="g.ssidSuspendedList" @update:model-value="setGen('ssidSuspendedList', $event)" @typing="store.saveTyping('qg.ssl', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="增强兼容 SSID" :model-value="g.enhancedCompatibilitySsidList" @update:model-value="setGen('enhancedCompatibilitySsidList', $event)" @typing="store.saveTyping('qg.ecsl', { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
      </UiPanel>
    </template>

    <!-- Shadowrocket -->
    <template v-else>
      <UiPanel title="核心网络 · [General]">
        <UiToggleRow label="启用 IPv6 · ipv6" :model-value="Boolean(c.ipv6)" @update:model-value="c.ipv6 = $event; store.save({ markCustom: true })" />
        <UiToggleRow label="优先使用 IPv6 · prefer-ipv6" :model-value="Boolean(g.preferIpv6)" @update:model-value="setGen('preferIpv6', $event); store.save({ markCustom: true })" />
        <UiToggleRow label="绕过系统流量 · bypass-system" :model-value="g.bypassSystem !== false" @update:model-value="setGen('bypassSystem', $event); store.save({ markCustom: true })" />
        <UiToggleRow label="ICMP 自动回复 · icmp-auto-reply" :model-value="g.icmpAutoReply !== false" @update:model-value="setGen('icmpAutoReply', $event); store.save({ markCustom: true })" />
        <UiToggleRow label="始终拒绝 URL 重写 · always-reject-url-rewrite" :model-value="Boolean(g.alwaysRejectUrlRewrite)" @update:model-value="setGen('alwaysRejectUrlRewrite', $event); store.save({ markCustom: true })" />
        <UiToggleRow label="代理使用本地 Host · use-local-host-item-for-proxy" :model-value="Boolean(g.useLocalHostItemForProxy)" @update:model-value="setGen('useLocalHostItemForProxy', $event); store.save({ markCustom: true })" />
        <div class="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
          <UiField
            label="屏蔽 QUIC · block-quic"
            :model-value="g.blockQuic || ''"
            :options="[['all', 'all'], ['on', 'on'], ['off', 'off']]"
            inline
            clearable
            placeholder="默认"
            @update:model-value="setGen('blockQuic', $event)"
            @commit="store.save({ markCustom: true })"
          />
          <UiField
            label="UDP 不支持行为 · udp-policy-not-supported-behaviour"
            :model-value="g.udpPolicyNotSupportedBehaviour || ''"
            :options="[['REJECT', 'REJECT'], ['DIRECT', 'DIRECT']]"
            inline
            clearable
            placeholder="默认"
            @update:model-value="setGen('udpPolicyNotSupportedBehaviour', $event)"
            @commit="store.save({ markCustom: true })"
          />
        </div>
      </UiPanel>

      <UiPanel title="测速与更新">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField label="节点测速地址 · proxy-test-url" :model-value="g.proxyTestUrl" @update:model-value="setGen('proxyTestUrl', $event)" @typing="store.saveTyping('sg.ptu', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="网络检测地址 · internet-test-url" :model-value="g.internetTestUrl" @update:model-value="setGen('internetTestUrl', $event)" @typing="store.saveTyping('sg.itu', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="测速超时（秒）· test-timeout" :model-value="g.testTimeout" type="number" @update:model-value="setGen('testTimeout', $event)" @typing="store.saveTyping('sg.tt', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="资源超时（秒）· resource-timeout" :model-value="g.resourceTimeout" type="number" @update:model-value="setGen('resourceTimeout', $event)" @typing="store.saveTyping('sg.rt', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="配置更新地址 · update-url" :model-value="g.updateUrl" wide @update:model-value="setGen('updateUrl', $event)" @typing="store.saveTyping('sg.uu', { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
        <UiToggleRow label="自动更新配置 · auto-update" :model-value="Boolean(g.autoUpdate)" @update:model-value="setGen('autoUpdate', $event); store.save({ markCustom: true })" />
      </UiPanel>

      <UiPanel title="跳过代理与路由">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField label="跳过代理 · skip-proxy" :model-value="g.skipProxy" area :rows="2" wide @update:model-value="setGen('skipProxy', $event)" @typing="store.saveTyping('sg.sp', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="绕过 TUN · bypass-tun" :model-value="g.bypassTun" area :rows="2" wide @update:model-value="setGen('bypassTun', $event)" @typing="store.saveTyping('sg.bt', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="TUN 排除路由 · tun-excluded-routes" :model-value="g.tunExcludedRoutes" area :rows="2" @update:model-value="setGen('tunExcludedRoutes', $event)" @typing="store.saveTyping('sg.ter', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="TUN 包含路由 · tun-included-routes" :model-value="g.tunIncludedRoutes" area :rows="2" @update:model-value="setGen('tunIncludedRoutes', $event)" @typing="store.saveTyping('sg.tir', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="强制真实 IP · always-real-ip" :model-value="g.alwaysRealIp" area :rows="2" wide @update:model-value="setGen('alwaysRealIp', $event)" @typing="store.saveTyping('sg.ari', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="劫持 DNS · hijack-dns" :model-value="g.hijackDns" placeholder="*:53" @update:model-value="setGen('hijackDns', $event)" @typing="store.saveTyping('sg.hd', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="DNS 劫持 · dns-hijack" :model-value="g.dnsHijack" placeholder="8.8.8.8:53, 8.8.4.4:53" @update:model-value="setGen('dnsHijack', $event)" @typing="store.saveTyping('sg.dh', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="私有 IP 应答 · private-ip-answer" :model-value="g.privateIpAnswer" @update:model-value="setGen('privateIpAnswer', $event)" @typing="store.saveTyping('sg.pia', { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
      </UiPanel>
    </template>
  </div>
</template>

<script setup>
import { canonicalChoice, loonFields, qxFields } from "@/shared/model/ios-fields.js";
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";

const store = useSubGraft();
const { t } = useI18n();
const client = computed(() => store.state.project.client);
const c = computed(() => store.cfg.value);
const g = computed(() => c.value.general || {});

function choices(field, value) {
  if (!value || canonicalChoice(field, value)) return field.values;
  return [...field.values, value];
}

function setGen(key, value) {
  (c.value.general ??= {})[key] = value;
}
</script>

<template>
  <div class="space-y-4">
    <!-- Loon -->
    <template v-if="client === 'loon'">
      <UiPanel :title="t('网络与共享 · [General]', 'Network & Sharing')">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField
            :label="t('IP 模式 · ip-mode', 'IP Mode')"
            :model-value="c.dns?.ipMode || 'v4-only'"
            :options="['v4-only', 'dual', 'prefer-v4', 'prefer-v6', 'v6-only']"
            inline
            @update:model-value="(c.dns ??= {}).ipMode = $event"
            @commit="store.save({ markCustom: true })"
          />
          <UiField
            :label="t('网卡模式 · interface-mode', 'Interface Mode')"
            :model-value="g.interfaceMode || ''"
            :options="choices(loonFields.interfaceMode, g.interfaceMode)"
            dropdown
            inline
            clearable
            :placeholder="t('默认', 'Default')"
            @update:model-value="setGen('interfaceMode', $event)"
            @commit="store.save({ markCustom: true })"
          />
          <UiField
            :label="t('域名拒绝方式 · domain-reject-mode', 'Domain Reject Mode')"
            :model-value="g.domainRejectMode || ''"
            :options="choices(loonFields.domainRejectMode, g.domainRejectMode)"
            dropdown
            inline
            clearable
            :placeholder="t('默认', 'Default')"
            @update:model-value="setGen('domainRejectMode', $event)"
            @commit="store.save({ markCustom: true })"
          />
          <UiField
            :label="t('DNS 拒绝应答 · dns-reject-mode', 'DNS Reject Response')"
            :model-value="g.dnsRejectMode || ''"
            :options="choices(loonFields.dnsRejectMode, g.dnsRejectMode)"
            dropdown
            inline
            clearable
            :placeholder="t('默认', 'Default')"
            @update:model-value="setGen('dnsRejectMode', $event)"
            @commit="store.save({ markCustom: true })"
          />
          <UiField
            :label="t('UDP 回退策略 · udp-fallback-mode', 'UDP Fallback Policy')"
            :model-value="g.udpFallbackMode || ''"
            :options="[['REJECT', 'REJECT'], ['DIRECT', 'DIRECT']]"
            dropdown
            inline
            clearable
            :placeholder="t('默认', 'Default')"
            @update:model-value="setGen('udpFallbackMode', $event)"
            @commit="store.save({ markCustom: true })"
          />
          <UiField wide
            :label="t('DNS 劫持地址 · hijack-dns', 'DNS Hijack Targets')"
            :model-value="g.hijackDns"
            placeholder="*:53"
            @update:model-value="setGen('hijackDns', $event)"
            @typing="store.saveTyping('lg.hdns', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
        </div>
        <UiToggleRow
          :label="t('SNI 嗅探 · sni-sniffing', 'SNI Sniffing')"
          :model-value="Boolean(g.sniSniffing)"
          @update:model-value="setGen('sniSniffing', $event); store.save({ markCustom: true })"
        />
        <UiToggleRow
          :label="t('切换策略断开旧连接 · disconnect-on-policy-change', 'Disconnect on Policy Change')"
          :model-value="Boolean(g.disconnectOnPolicyChange)"
          @update:model-value="setGen('disconnectOnPolicyChange', $event); store.save({ markCustom: true })"
        />
        <UiToggleRow
          :label="t('允许 UDP 转发 · allow-udp-proxy', 'Allow UDP Relay')"
          :model-value="g.allowUdpProxy !== false"
          @update:model-value="setGen('allowUdpProxy', $event); store.save({ markCustom: true })"
        />
        <UiToggleRow
          :label="t('允许局域网共享 · allow-wifi-access', 'Allow Wi-Fi Sharing')"
          :model-value="Boolean(g.allowWifiAccess)"
          @update:model-value="setGen('allowWifiAccess', $event); store.save({ markCustom: true })"
        />
        <div class="subgraft-collapse" :data-open="g.allowWifiAccess ? 'true' : 'false'">
          <div class="subgraft-collapse-inner" :inert="!g.allowWifiAccess">
            <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 px-0.5 pt-1 pb-1 sm:grid-cols-2">
              <UiField inline
                :label="t('HTTP 共享端口 · ' + loonFields.wifiHttpPort.key, 'Wi-Fi Sharing HTTP Port')"
                :model-value="g.wifiHttpPort ?? loonFields.wifiHttpPort.defaultValue"
                :min="loonFields.wifiHttpPort.min"
                :max="loonFields.wifiHttpPort.max"
                type="number"
                @update:model-value="setGen('wifiHttpPort', $event)"
                @typing="store.saveTyping('lg.whp', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
              <UiField inline
                :label="t('SOCKS5 共享端口 · ' + loonFields.wifiSocksPort.key, 'Wi-Fi Sharing SOCKS5 Port')"
                :model-value="g.wifiSocksPort ?? loonFields.wifiSocksPort.defaultValue"
                :min="loonFields.wifiSocksPort.min"
                :max="loonFields.wifiSocksPort.max"
                type="number"
                @update:model-value="setGen('wifiSocksPort', $event)"
                @typing="store.saveTyping('lg.wsp', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
            </div>
          </div>
        </div>
        <UiToggleRow
          :label="t('禁用 STUN · disable-stun', 'Disable STUN')"
          :model-value="Boolean(g.disableStun)"
          @update:model-value="setGen('disableStun', $event); store.save({ markCustom: true })"
        />
        <UiToggleRow
          :label="t('启用 DNS 劫持 · enable-dns-hijack', 'Enable DNS Hijack')"
          :model-value="Boolean(g.enableDnsHijack)"
          @update:model-value="setGen('enableDnsHijack', $event); store.save({ markCustom: true })"
        />
      </UiPanel>

      <UiPanel :title="t('测速与解析器', 'Testing & Parsers')">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField
            :label="t('节点测速地址 · proxy-test-url', 'Proxy Test URL')"
            :model-value="g.proxyTestUrl"
            @update:model-value="setGen('proxyTestUrl', $event)"
            @typing="store.saveTyping('lg.ptu', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            :label="t('网络检测地址 · internet-test-url', 'Internet Test URL')"
            :model-value="g.internetTestUrl"
            @update:model-value="setGen('internetTestUrl', $event)"
            @typing="store.saveTyping('lg.itu', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField inline
            :label="t('测速超时（秒）· test-timeout', 'Test Timeout (s)')"
            :model-value="g.testTimeout ?? 5"
            type="number"
            @update:model-value="setGen('testTimeout', $event)"
            @typing="store.saveTyping('lg.tto', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField inline
            :label="t('资源解析器 · resource-parser', 'Resource Parser')"
            :model-value="g.resourceParser"
            @update:model-value="setGen('resourceParser', $event)"
            @typing="store.saveTyping('lg.rp', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            :label="t('SSID 触发器 · ssid-trigger', 'SSID Trigger')"
            :model-value="g.ssidTrigger"
            wide
            placeholder='"HomeWiFi":DIRECT'
            @update:model-value="setGen('ssidTrigger', $event)"
            @typing="store.saveTyping('lg.ssid', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            :label="t('GeoIP 数据库 · geoip-url', 'GeoIP Database URL')"
            :model-value="g.geoipUrl"
            wide
            placeholder="https://raw.githubusercontent.com/..."
            @update:model-value="setGen('geoipUrl', $event)"
            @typing="store.saveTyping('lg.geoip', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            :label="t('IP ASN 数据库 · ipasn-url', 'IP ASN Database URL')"
            :model-value="g.ipasnUrl"
            wide
            placeholder="https://raw.githubusercontent.com/..."
            @update:model-value="setGen('ipasnUrl', $event)"
            @typing="store.saveTyping('lg.ipasn', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
        </div>
      </UiPanel>

      <UiPanel :title="t('跳过与绕过名单', 'Bypass Lists')">
        <div class="grid grid-cols-1 gap-3">
          <UiField
            :label="t('跳过代理 · skip-proxy', 'Skip Proxy')"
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
            :label="t('绕过 TUN · bypass-tun', 'Bypass TUN')"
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
            :label="t('强制真实 IP · real-ip', 'Always Real IP')"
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
      <UiPanel :title="t('节点检测与资源 · [general]', 'Server Checks & Resources')">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField :label="t('节点测速地址 · server_check_url', 'Server Check URL')" :model-value="g.serverCheckUrl" @update:model-value="setGen('serverCheckUrl', $event)" @typing="store.saveTyping('qg.scu', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('测速超时（毫秒）· server_check_timeout', 'Check Timeout (ms)')" :model-value="g.serverCheckTimeout" type="number"
            :min="qxFields.serverCheckTimeout.min" :max="qxFields.serverCheckTimeout.max"
            :help="t('超过 ' + qxFields.serverCheckTimeout.max + ' 毫秒将被忽略。', 'Values above ' + qxFields.serverCheckTimeout.max + ' ms are ignored.')"
            placeholder="3000" @update:model-value="setGen('serverCheckTimeout', $event)" @typing="store.saveTyping('qg.sct', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('网络检测地址 · network_check_url', 'Network Check URL')" :model-value="g.networkCheckUrl" @update:model-value="setGen('networkCheckUrl', $event)" @typing="store.saveTyping('qg.ncu', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('节点归属地检测 · geo_location_checker', 'Geo Location Checker')" :model-value="g.geoLocationChecker" @update:model-value="setGen('geoLocationChecker', $event)" @typing="store.saveTyping('qg.glc', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('资源解析器 · resource_parser_url', 'Resource Parser URL')" :model-value="g.resourceParserUrl" @update:model-value="setGen('resourceParserUrl', $event)" @typing="store.saveTyping('qg.rpu', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('配置图标 URL · profile_img_url', 'Profile Icon URL')" :model-value="g.profileImgUrl" @update:model-value="setGen('profileImgUrl', $event)" @typing="store.saveTyping('qg.piu', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('测速 User-Agent', 'Server Check User-Agent')" :model-value="g.serverCheckUserAgent" @update:model-value="setGen('serverCheckUserAgent', $event)" @typing="store.saveTyping('qg.scua', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="DoH User-Agent" :model-value="g.dohUserAgent" @update:model-value="setGen('dohUserAgent', $event)" @typing="store.saveTyping('qg.dua', { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
      </UiPanel>

      <UiPanel :title="t('行为与回退策略', 'Behavior & Fallback')">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField
            :label="t('拒绝域名行为 · dns_reject_domain_behavior', 'Rejected Domain Behavior')"
            :model-value="g.dnsRejectDomainBehavior || qxFields.dnsRejectDomainBehavior.defaultValue"
            :options="choices(qxFields.dnsRejectDomainBehavior, g.dnsRejectDomainBehavior)"
            dropdown
            @update:model-value="setGen('dnsRejectDomainBehavior', $event)"
            @commit="store.save({ markCustom: true })"
          />
          <UiField
            :label="t('UDP 不支持行为', 'Unsupported UDP Behavior')"
            :model-value="g.udpPolicyNotSupportedBehavior || ''"
            :options="[['REJECT', 'REJECT'], ['DIRECT', 'DIRECT']]"
            omit-value="REJECT"
            @update:model-value="setGen('udpPolicyNotSupportedBehavior', $event)"
            @commit="store.save({ markCustom: true })"
          />
          <UiField inline :label="t('UDP 回退策略 · fallback_udp_policy', 'UDP Fallback Policy')" :model-value="g.fallbackUdpPolicy" @update:model-value="setGen('fallbackUdpPolicy', $event)" @typing="store.saveTyping('qg.fup', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField inline :label="t('运行模式触发 · running_mode_trigger', 'Running Mode Trigger')" :model-value="g.runningModeTrigger" placeholder="filter, filter, wifi1:all_direct" @update:model-value="setGen('runningModeTrigger', $event)" @typing="store.saveTyping('qg.rmt', { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
        <UiToggleRow
          :label="t('ICMP 自动回复 · icmp_auto_reply', 'ICMP Auto Reply')"
          :model-value="Boolean(g.icmpAutoReply)"
          @update:model-value="setGen('icmpAutoReply', $event); store.save({ markCustom: true })"
        />
      </UiPanel>

      <UiPanel :title="t('排除列表与名单', 'Exclusion & Control Lists')">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField :label="t('排除 DNS 域名 · dns_exclusion_list', 'Excluded DNS Domains')" :model-value="g.dnsExclusionList" area :rows="2" wide @update:model-value="setGen('dnsExclusionList', $event)" @typing="store.saveTyping('qg.del', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('排除路由 · excluded_routes', 'Excluded Routes')" :model-value="g.excludedRoutes" area :rows="2" wide @update:model-value="setGen('excludedRoutes', $event)" @typing="store.saveTyping('qg.er', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('UDP 白名单 · udp_whitelist', 'UDP Whitelist')" :model-value="g.udpWhitelist" placeholder="1-442, 444-65535" @update:model-value="setGen('udpWhitelist', $event)" @typing="store.saveTyping('qg.uw', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('UDP 丢弃列表 · udp_drop_list', 'UDP Drop List')" :model-value="g.udpDropList" placeholder="STUN" @update:model-value="setGen('udpDropList', $event)" @typing="store.saveTyping('qg.udl', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('暂停代理 SSID', 'Suspended Proxy SSIDs')" :model-value="g.ssidSuspendedList" @update:model-value="setGen('ssidSuspendedList', $event)" @typing="store.saveTyping('qg.ssl', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('增强兼容 SSID', 'Enhanced Compatibility SSIDs')" :model-value="g.enhancedCompatibilitySsidList" @update:model-value="setGen('enhancedCompatibilitySsidList', $event)" @typing="store.saveTyping('qg.ecsl', { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
      </UiPanel>
    </template>

    <!-- Shadowrocket -->
    <template v-else>
      <UiPanel :title="t('核心网络 · [General]', 'Core Network')">
        <UiToggleRow :label="t('启用 IPv6 · ipv6', 'Enable IPv6')" :model-value="Boolean(c.ipv6)" @update:model-value="c.ipv6 = $event; store.save({ markCustom: true })" />
        <UiToggleRow :label="t('优先使用 IPv6 · prefer-ipv6', 'Prefer IPv6')" :model-value="Boolean(g.preferIpv6)" @update:model-value="setGen('preferIpv6', $event); store.save({ markCustom: true })" />
        <UiToggleRow :label="t('绕过系统流量 · bypass-system', 'Bypass System Traffic')" :model-value="g.bypassSystem !== false" @update:model-value="setGen('bypassSystem', $event); store.save({ markCustom: true })" />
        <UiToggleRow :label="t('ICMP 自动回复 · icmp-auto-reply', 'ICMP Auto Reply')" :model-value="g.icmpAutoReply !== false" @update:model-value="setGen('icmpAutoReply', $event); store.save({ markCustom: true })" />
        <UiToggleRow :label="t('始终拒绝 URL 重写 · always-reject-url-rewrite', 'Always Reject URL Rewrite')" :model-value="Boolean(g.alwaysRejectUrlRewrite)" @update:model-value="setGen('alwaysRejectUrlRewrite', $event); store.save({ markCustom: true })" />
        <UiToggleRow :label="t('代理使用本地 Host · use-local-host-item-for-proxy', 'Use Local Host Entries for Proxy')" :model-value="Boolean(g.useLocalHostItemForProxy)" @update:model-value="setGen('useLocalHostItemForProxy', $event); store.save({ markCustom: true })" />
        <div class="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
          <UiField
            :label="t('屏蔽 QUIC · block-quic', 'Block QUIC')"
            :model-value="g.blockQuic || ''"
            :options="[['all', 'all'], ['on', 'on'], ['off', 'off']]"
            dropdown
            inline
            clearable
            :placeholder="t('默认', 'Default')"
            @update:model-value="setGen('blockQuic', $event)"
            @commit="store.save({ markCustom: true })"
          />
          <UiField
            :label="t('UDP 不支持行为 · udp-policy-not-supported-behaviour', 'Unsupported UDP Behavior')"
            :model-value="g.udpPolicyNotSupportedBehaviour || ''"
            :options="[['REJECT', 'REJECT'], ['DIRECT', 'DIRECT']]"
            dropdown
            inline
            clearable
            :placeholder="t('默认', 'Default')"
            @update:model-value="setGen('udpPolicyNotSupportedBehaviour', $event)"
            @commit="store.save({ markCustom: true })"
          />
        </div>
      </UiPanel>

      <UiPanel :title="t('测速与更新', 'Testing & Updates')">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField :label="t('节点测速地址 · proxy-test-url', 'Proxy Test URL')" :model-value="g.proxyTestUrl" @update:model-value="setGen('proxyTestUrl', $event)" @typing="store.saveTyping('sg.ptu', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('网络检测地址 · internet-test-url', 'Internet Test URL')" :model-value="g.internetTestUrl" @update:model-value="setGen('internetTestUrl', $event)" @typing="store.saveTyping('sg.itu', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField inline :label="t('测速超时（秒）· test-timeout', 'Test Timeout (s)')" :model-value="g.testTimeout" type="number" @update:model-value="setGen('testTimeout', $event)" @typing="store.saveTyping('sg.tt', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField inline :label="t('资源超时（秒）· resource-timeout', 'Resource Timeout (s)')" :model-value="g.resourceTimeout" type="number" @update:model-value="setGen('resourceTimeout', $event)" @typing="store.saveTyping('sg.rt', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('配置更新地址 · update-url', 'Config Update URL')" :model-value="g.updateUrl" wide @update:model-value="setGen('updateUrl', $event)" @typing="store.saveTyping('sg.uu', { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
        <UiToggleRow :label="t('自动更新配置 · auto-update', 'Auto Update Config')" :model-value="Boolean(g.autoUpdate)" @update:model-value="setGen('autoUpdate', $event); store.save({ markCustom: true })" />
      </UiPanel>

      <UiPanel :title="t('跳过代理与路由', 'Bypass & Routing')">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField :label="t('跳过代理 · skip-proxy', 'Skip Proxy')" :model-value="g.skipProxy" area :rows="2" wide @update:model-value="setGen('skipProxy', $event)" @typing="store.saveTyping('sg.sp', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('绕过 TUN · bypass-tun', 'Bypass TUN')" :model-value="g.bypassTun" area :rows="2" wide @update:model-value="setGen('bypassTun', $event)" @typing="store.saveTyping('sg.bt', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('TUN 排除路由 · tun-excluded-routes', 'TUN Excluded Routes')" :model-value="g.tunExcludedRoutes" area :rows="2" @update:model-value="setGen('tunExcludedRoutes', $event)" @typing="store.saveTyping('sg.ter', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('TUN 包含路由 · tun-included-routes', 'TUN Included Routes')" :model-value="g.tunIncludedRoutes" area :rows="2" @update:model-value="setGen('tunIncludedRoutes', $event)" @typing="store.saveTyping('sg.tir', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField :label="t('强制真实 IP · always-real-ip', 'Always Real IP')" :model-value="g.alwaysRealIp" area :rows="2" wide @update:model-value="setGen('alwaysRealIp', $event)" @typing="store.saveTyping('sg.ari', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField inline :label="t('劫持 DNS · hijack-dns', 'Hijack DNS')" :model-value="g.hijackDns" placeholder="*:53" @update:model-value="setGen('hijackDns', $event)" @typing="store.saveTyping('sg.hd', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField inline :label="t('DNS 劫持 · dns-hijack', 'DNS Hijack Targets')" :model-value="g.dnsHijack" placeholder="8.8.8.8:53, 8.8.4.4:53" @update:model-value="setGen('dnsHijack', $event)" @typing="store.saveTyping('sg.dh', { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField inline wide :label="t('私有 IP 应答 · private-ip-answer', 'Private IP Answers')" :model-value="g.privateIpAnswer" @update:model-value="setGen('privateIpAnswer', $event)" @typing="store.saveTyping('sg.pia', { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
      </UiPanel>
    </template>
  </div>
</template>

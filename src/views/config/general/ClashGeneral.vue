<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import UiTabs from "@/components/ui/UiTabs.vue";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";
import UiDisclosure from "@/components/ui/UiDisclosure.vue";

const store = useSubGraft();
const { t } = useI18n();
const c = computed(() => store.cfg.value);
const g = computed(() => c.value.general || {});

function setGen(key, value) {
  (c.value.general ??= {})[key] = value;
}

const activeTab = computed({
  get: () => store.currentTab("clash-general", "core"),
  set: (v) => store.setTab("clash-general", v),
});

const generalTabs = computed(() => [
  ["core", t("核心与连接", "Core & Connection")],
  ["sniffer", t("域名嗅探", "Domain Sniffer")],
  ["geo", t("Geo 与 NTP", "Geo & NTP")],
]);

const modeOptions = computed(() => [
  ["rule", t("rule", "Rule")],
  ["global", t("global", "Global")],
  ["direct", t("direct", "Direct")],
]);

const findProcessOptions = computed(() => [
  ["strict", t("strict", "Strict")],
  ["always", t("always", "Always")],
  ["off", t("off", "Off")],
]);

const logLevelOptions = computed(() => [
  ["debug", t("debug", "Debug")],
  ["info", t("info", "Info")],
  ["warning", t("warning", "Warning")],
  ["error", t("error", "Error")],
  ["silent", t("silent", "Silent")],
]);

const geodataLoaderOptions = computed(() => [
  ["standard", t("standard", "Standard")],
  ["memconservative", t("memconservative", "Low Memory")],
]);

const geositeMatcherOptions = computed(() => [
  ["succinct", t("succinct", "Succinct")],
  ["mph", t("mph", "MPH")],
]);

const fingerprintOptions = computed(() => [
  ["chrome", t("chrome", "Chrome")],
  ["firefox", t("firefox", "Firefox")],
  ["safari", t("safari", "Safari")],
  ["ios", t("ios", "iOS")],
  ["android", t("android", "Android")],
  ["edge", t("edge", "Edge")],
  ["360", "360"],
  ["qq", t("qq", "QQ")],
  ["random", t("random", "Random")],
]);
</script>

<template>
  <div>
    <UiTabs
      v-model="activeTab"
      :aria-label="t('Clash 常规设置', 'Clash general settings')"
      :tabs="generalTabs"
    />

    <Transition name="subgraft-tab" mode="out-in">
      <!-- Sniffer tab -->
      <UiPanel
        v-if="activeTab === 'sniffer'"
        key="sniffer"
        :title="t('域名嗅探 · sniffer', 'Domain Sniffer')"
        collapsible
        :open="Boolean(g.snifferEnable)"
      >
        <template #action>
          <UiSwitch
            :model-value="Boolean(g.snifferEnable)"
            :label="t('启用域名嗅探', 'Enable Domain Sniffer')"
            @update:model-value="setGen('snifferEnable', $event); store.save({ markCustom: true })"
          />
        </template>

        <UiToggleRow
          :label="t('解析纯 IP 流量 · parse-pure-ip', 'Parse Pure IP Traffic')"
          :model-value="g.snifferParsePureIp !== false"
          @update:model-value="setGen('snifferParsePureIp', $event); store.save({ markCustom: true })"
        />
        <UiToggleRow
          :label="t('强制 DNS 映射 · force-dns-mapping', 'Force DNS Mapping')"
          :model-value="g.snifferForceDnsMapping !== false"
          @update:model-value="setGen('snifferForceDnsMapping', $event); store.save({ markCustom: true })"
        />
        <UiToggleRow
          :label="t('覆盖目标地址 · override-destination', 'Override Destination')"
          :model-value="Boolean(g.snifferOverrideDestination)"
          @update:model-value="setGen('snifferOverrideDestination', $event); store.save({ markCustom: true })"
        />
        <UiToggleRow
          :label="t('HTTP 覆盖目标地址 · sniff.HTTP.override-destination', 'Override HTTP Destination')"
          :model-value="Boolean(g.snifferHttpOverrideDestination)"
          @update:model-value="setGen('snifferHttpOverrideDestination', $event); store.save({ markCustom: true })"
        />

        <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 pt-1 sm:grid-cols-2">
          <UiField
            :label="t('HTTP 嗅探端口', 'HTTP Sniff Ports')"
            :model-value="g.snifferHttpPorts"
            placeholder="80, 8080-8880"
            @update:model-value="setGen('snifferHttpPorts', $event)"
            @typing="store.saveTyping('g.sHttp', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            :label="t('TLS 嗅探端口', 'TLS Sniff Ports')"
            :model-value="g.snifferTlsPorts"
            placeholder="443, 8443"
            @update:model-value="setGen('snifferTlsPorts', $event)"
            @typing="store.saveTyping('g.sTls', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            :label="t('QUIC 嗅探端口', 'QUIC Sniff Ports')"
            :model-value="g.snifferQuicPorts"
            placeholder="443, 8443"
            @update:model-value="setGen('snifferQuicPorts', $event)"
            @typing="store.saveTyping('g.sQuic', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            :label="t('强制嗅探域名 · force-domain', 'Force Sniff Domains')"
            :model-value="g.snifferForceDomain"
            area
            :rows="2"
            wide
            placeholder="+.v2ex.com"
            @update:model-value="setGen('snifferForceDomain', $event)"
            @typing="store.saveTyping('g.sForce', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            :label="t('跳过嗅探域名 · skip-domain', 'Skip Sniff Domains')"
            :model-value="g.snifferSkipDomain"
            area
            :rows="2"
            wide
            placeholder="Mijia Cloud"
            @update:model-value="setGen('snifferSkipDomain', $event)"
            @typing="store.saveTyping('g.sSkip', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
        </div>
      </UiPanel>

      <!-- Geo & NTP tab -->
      <div v-else-if="activeTab === 'geo'" key="geo" class="space-y-3.5">
        <UiPanel :title="t('GeoData 数据库', 'GeoData Database')">
          <UiToggleRow
            :label="t('启用 GeoData 模式 · geodata-mode', 'Enable GeoData Mode')"
            :model-value="Boolean(g.geodataMode)"
            @update:model-value="setGen('geodataMode', $event); store.save({ markCustom: true })"
          />
          <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
            <UiField
              :label="t('加载器 · geodata-loader', 'Loader')"
              :model-value="g.geodataLoader || 'standard'"
              :options="geodataLoaderOptions"
              inline
              @update:model-value="setGen('geodataLoader', $event)"
              @commit="store.save({ markCustom: true })"
            />
            <UiField
              :label="t('GeoSite 匹配器', 'GeoSite Matcher')"
              :model-value="g.geositeMatcher || 'succinct'"
              :options="geositeMatcherOptions"
              inline
              @update:model-value="setGen('geositeMatcher', $event)"
              @commit="store.save({ markCustom: true })"
            />
          </div>

          <UiToggleRow
            :label="t('自动更新 Geo 数据库 · geo-auto-update', 'Auto-Update Geo Databases')"
            :model-value="Boolean(g.geoAutoUpdate)"
            @update:model-value="setGen('geoAutoUpdate', $event); store.save({ markCustom: true })"
          />
          <div class="subgraft-collapse" :data-open="g.geoAutoUpdate ? 'true' : 'false'">
            <div class="subgraft-collapse-inner" :inert="!g.geoAutoUpdate">
              <div class="px-0.5 pt-1 pb-1">
                <UiField
                  :label="t('更新间隔（小时）', 'Update Interval (hours)')"
                  :model-value="g.geoUpdateInterval ?? 24"
                  type="number"
                  inline
                  wide
                  narrow
                  placeholder="24"
                  @update:model-value="setGen('geoUpdateInterval', $event)"
                  @typing="store.saveTyping('g.geoInt', { markCustom: true })"
                  @commit="store.endEditGroup()"
                />
              </div>
            </div>
          </div>

          <UiDisclosure
            disclosure-key="clash-geox-url"
            :title="t('自定义 Geo 数据库下载地址 · geox-url', 'Custom Geo Database URLs')"
          >
            <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
              <UiField
                label="GeoIP URL"
                :model-value="g.geoxGeoip"
                placeholder="https://.../geoip.dat"
                @update:model-value="setGen('geoxGeoip', $event)"
                @typing="store.saveTyping('g.geoxIp', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
              <UiField
                label="GeoSite URL"
                :model-value="g.geoxGeosite"
                placeholder="https://.../geosite.dat"
                @update:model-value="setGen('geoxGeosite', $event)"
                @typing="store.saveTyping('g.geoxSite', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
              <UiField
                label="MMDB URL"
                :model-value="g.geoxMmdb"
                placeholder="https://.../country.mmdb"
                @update:model-value="setGen('geoxMmdb', $event)"
                @typing="store.saveTyping('g.geoxMmdb', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
              <UiField
                label="ASN URL"
                :model-value="g.geoxAsn"
                placeholder="https://.../GeoLite2-ASN.mmdb"
                @update:model-value="setGen('geoxAsn', $event)"
                @typing="store.saveTyping('g.geoxAsn', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
            </div>
          </UiDisclosure>
        </UiPanel>

        <UiPanel
          :title="t('NTP 时间同步 · ntp', 'NTP Time Sync')"
          collapsible
          :open="Boolean(g.ntpEnable)"
        >
          <template #action>
            <UiSwitch
              :model-value="Boolean(g.ntpEnable)"
              :label="t('启用 NTP 同步', 'Enable NTP Sync')"
              @update:model-value="setGen('ntpEnable', $event); store.save({ markCustom: true })"
            />
          </template>
          <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
            <UiField
              :label="t('NTP 服务器', 'NTP Server')"
              :model-value="g.ntpServer"
              placeholder="time.apple.com"
              @update:model-value="setGen('ntpServer', $event)"
              @typing="store.saveTyping('g.ntpSrv', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              :label="t('端口', 'Port')"
              :model-value="g.ntpPort ?? 123"
              type="number"
              placeholder="123"
              @update:model-value="setGen('ntpPort', $event)"
              @typing="store.saveTyping('g.ntpPort', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              :label="t('同步间隔（分钟）', 'Sync Interval (min)')"
              :model-value="g.ntpInterval ?? 30"
              type="number"
              @update:model-value="setGen('ntpInterval', $event)"
              @typing="store.saveTyping('g.ntpInt', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              :label="t('出站代理 · dialer-proxy', 'Dialer Proxy')"
              :model-value="g.ntpDialerProxy"
              :placeholder="t('留空直连', 'Direct if empty')"
              @update:model-value="setGen('ntpDialerProxy', $event)"
              @typing="store.saveTyping('g.ntpProxy', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
          </div>
          <UiToggleRow
            :label="t('写入系统时间 · write-to-system', 'Write to System Clock')"
            :model-value="Boolean(g.ntpWriteToSystem)"
            @update:model-value="setGen('ntpWriteToSystem', $event); store.save({ markCustom: true })"
          />
        </UiPanel>
      </div>

      <!-- Core tab -->
      <div v-else key="core" class="space-y-3.5">
        <UiPanel :title="t('运行模式与日志', 'Mode & Logging')">
          <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
            <UiField
              :label="t('运行模式 · mode', 'Mode')"
              :model-value="g.mode || 'rule'"
              :options="modeOptions"
              inline
              @update:model-value="setGen('mode', $event)"
              @commit="store.save({ markCustom: true })"
            />
            <UiField
              :label="t('进程匹配 · find-process-mode', 'Process Matching')"
              :model-value="g.findProcessMode || 'strict'"
              :options="findProcessOptions"
              inline
              @update:model-value="setGen('findProcessMode', $event)"
              @commit="store.save({ markCustom: true })"
            />
            <UiField
              :label="t('日志级别 · log-level', 'Log Level')"
              :model-value="c.logLevel === 'warn' ? 'warning' : c.logLevel || 'info'"
              :options="logLevelOptions"
              inline
              @update:model-value="c.logLevel = $event"
              @commit="store.save({ markCustom: true })"
            />
          </div>
          <UiToggleRow
            :label="t('启用 IPv6 · ipv6', 'Enable IPv6')"
            :model-value="Boolean(c.ipv6)"
            @update:model-value="c.ipv6 = $event; store.save({ markCustom: true })"
          />
          <UiToggleRow
            :label="t('统一延迟测速 · unified-delay', 'Unified Delay Test')"
            :model-value="Boolean(g.unifiedDelay)"
            @update:model-value="setGen('unifiedDelay', $event); store.save({ markCustom: true })"
          />
          <UiToggleRow
            :label="t('TCP 并发连接 · tcp-concurrent', 'TCP Concurrent Connections')"
            :model-value="Boolean(g.tcpConcurrent)"
            @update:model-value="setGen('tcpConcurrent', $event); store.save({ markCustom: true })"
          />
        </UiPanel>

        <UiPanel :title="t('状态持久化 · profile', 'State Persistence')">
          <UiToggleRow
            :label="t('记住手动选择的节点 · store-selected', 'Remember Selected Nodes')"
            :model-value="g.storeSelected !== false"
            @update:model-value="setGen('storeSelected', $event); store.save({ markCustom: true })"
          />
          <UiToggleRow
            :label="t('持久化 FakeIP 映射 · store-fake-ip', 'Persist FakeIP Mappings')"
            :model-value="g.storeFakeIp !== false"
            @update:model-value="setGen('storeFakeIp', $event); store.save({ markCustom: true })"
          />
          <UiToggleRow
            :label="t('外部资源 ETag 缓存 · etag-support', 'ETag Caching for Remote Resources')"
            :model-value="g.etagSupport !== false"
            @update:model-value="setGen('etagSupport', $event); store.save({ markCustom: true })"
          />
        </UiPanel>

        <UiPanel :title="t('连接与指纹', 'Connections & Fingerprint')">
          <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
            <UiField
              :label="t('全局 TLS 指纹 · global-client-fingerprint', 'Global TLS Fingerprint')"
              :model-value="g.globalClientFingerprint || ''"
              :options="fingerprintOptions"
              dropdown
              clearable
              :placeholder="t('不设置 (none)', 'None')"
              @update:model-value="setGen('globalClientFingerprint', $event)"
              @commit="store.save({ markCustom: true })"
            />
            <UiField
              :label="t('全局 User-Agent', 'Global User-Agent')"
              :model-value="g.globalUa"
              placeholder="clash.meta"
              @update:model-value="setGen('globalUa', $event)"
              @typing="store.saveTyping('g.ua', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              :label="t('出站网卡 · interface-name', 'Outbound Interface')"
              :model-value="g.interfaceName"
              :placeholder="t('留空自动检测', 'Auto-detect if empty')"
              @update:model-value="setGen('interfaceName', $event)"
              @typing="store.saveTyping('g.iface', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              :label="t('路由标记 · routing-mark', 'Routing Mark')"
              :model-value="g.routingMark"
              type="number"
              :placeholder="t('Linux 可选', 'Optional (Linux)')"
              @update:model-value="setGen('routingMark', $event)"
              @typing="store.saveTyping('g.mark', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
          </div>

          <UiDisclosure
            disclosure-key="clash-keepalive"
            :title="t('TCP Keep-Alive 参数', 'TCP Keep-Alive Settings')"
          >
            <UiToggleRow
              :label="t('禁用 Keep-Alive · disable-keep-alive', 'Disable Keep-Alive')"
              :model-value="Boolean(g.disableKeepAlive)"
              @update:model-value="setGen('disableKeepAlive', $event); store.save({ markCustom: true })"
            />
            <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
              <UiField
                :label="t('空闲触发（秒）· keep-alive-idle', 'Keep-Alive Idle (s)')"
                :model-value="g.keepAliveIdle"
                type="number"
                placeholder="15"
                @update:model-value="setGen('keepAliveIdle', $event)"
                @typing="store.saveTyping('g.kaIdle', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
              <UiField
                :label="t('探测间隔（秒）· keep-alive-interval', 'Keep-Alive Interval (s)')"
                :model-value="g.keepAliveInterval"
                type="number"
                placeholder="15"
                @update:model-value="setGen('keepAliveInterval', $event)"
                @typing="store.saveTyping('g.kaInt', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
            </div>
          </UiDisclosure>
        </UiPanel>
      </div>
    </Transition>
  </div>
</template>

<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import UiTabs from "@/components/ui/UiTabs.vue";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";
import UiDisclosure from "@/components/ui/UiDisclosure.vue";

const store = useSubGraft();
const c = computed(() => store.cfg.value);
const g = computed(() => c.value.general || {});

function setGen(key, value) {
  (c.value.general ??= {})[key] = value;
}

const activeTab = computed({
  get: () => store.currentTab("mihomo-general", "core"),
  set: (v) => store.setTab("mihomo-general", v),
});
</script>

<template>
  <div>
    <UiTabs
      v-model="activeTab"
      aria-label="Mihomo 常规设置"
      :tabs="[
        ['core', '核心与连接'],
        ['sniffer', '域名嗅探'],
        ['geo', 'Geo 与 NTP'],
      ]"
    />

    <Transition name="subgraft-tab" mode="out-in">
      <!-- Sniffer tab -->
      <UiPanel
        v-if="activeTab === 'sniffer'"
        key="sniffer"
        title="域名嗅探 · sniffer"
        collapsible
        :open="Boolean(g.snifferEnable)"
      >
        <template #action>
          <UiSwitch
            :model-value="Boolean(g.snifferEnable)"
            label="启用域名嗅探"
            @update:model-value="setGen('snifferEnable', $event); store.save({ markCustom: true })"
          />
        </template>

        <UiToggleRow
          label="解析纯 IP 流量 · parse-pure-ip"
          :model-value="g.snifferParsePureIp !== false"
          @update:model-value="setGen('snifferParsePureIp', $event); store.save({ markCustom: true })"
        />
        <UiToggleRow
          label="强制 DNS 映射 · force-dns-mapping"
          :model-value="g.snifferForceDnsMapping !== false"
          @update:model-value="setGen('snifferForceDnsMapping', $event); store.save({ markCustom: true })"
        />
        <UiToggleRow
          label="覆盖目标地址 · override-destination"
          :model-value="Boolean(g.snifferOverrideDestination)"
          @update:model-value="setGen('snifferOverrideDestination', $event); store.save({ markCustom: true })"
        />
        <UiToggleRow
          label="HTTP 覆盖目标地址 · sniff.HTTP.override-destination"
          :model-value="Boolean(g.snifferHttpOverrideDestination)"
          @update:model-value="setGen('snifferHttpOverrideDestination', $event); store.save({ markCustom: true })"
        />

        <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 pt-1 sm:grid-cols-2">
          <UiField
            label="HTTP 嗅探端口"
            :model-value="g.snifferHttpPorts"
            placeholder="80, 8080-8880"
            @update:model-value="setGen('snifferHttpPorts', $event)"
            @typing="store.saveTyping('g.sHttp', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="TLS 嗅探端口"
            :model-value="g.snifferTlsPorts"
            placeholder="443, 8443"
            @update:model-value="setGen('snifferTlsPorts', $event)"
            @typing="store.saveTyping('g.sTls', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="QUIC 嗅探端口"
            :model-value="g.snifferQuicPorts"
            placeholder="443, 8443"
            @update:model-value="setGen('snifferQuicPorts', $event)"
            @typing="store.saveTyping('g.sQuic', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="强制嗅探域名 · force-domain"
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
            label="跳过嗅探域名 · skip-domain"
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
        <UiPanel title="GeoData 数据库">
          <UiToggleRow
            label="启用 GeoData 模式 · geodata-mode"
            :model-value="Boolean(g.geodataMode)"
            @update:model-value="setGen('geodataMode', $event); store.save({ markCustom: true })"
          />
          <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
            <UiField
              label="加载器 · geodata-loader"
              :model-value="g.geodataLoader || 'standard'"
              :options="['standard', 'memconservative']"
              inline
              @update:model-value="setGen('geodataLoader', $event)"
              @commit="store.save({ markCustom: true })"
            />
            <UiField
              label="GeoSite 匹配器"
              :model-value="g.geositeMatcher || 'succinct'"
              :options="['succinct', 'mph']"
              inline
              @update:model-value="setGen('geositeMatcher', $event)"
              @commit="store.save({ markCustom: true })"
            />
          </div>

          <UiToggleRow
            label="自动更新 Geo 数据库 · geo-auto-update"
            :model-value="Boolean(g.geoAutoUpdate)"
            @update:model-value="setGen('geoAutoUpdate', $event); store.save({ markCustom: true })"
          />
          <div class="subgraft-collapse" :data-open="g.geoAutoUpdate ? 'true' : 'false'">
            <div class="subgraft-collapse-inner" :inert="!g.geoAutoUpdate">
              <div class="px-0.5 pt-1 pb-1">
                <UiField
                  label="更新间隔（小时）"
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
            disclosure-key="mihomo-geox-url"
            title="自定义 Geo 数据库下载地址 · geox-url"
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
          title="NTP 时间同步 · ntp"
          collapsible
          :open="Boolean(g.ntpEnable)"
        >
          <template #action>
            <UiSwitch
              :model-value="Boolean(g.ntpEnable)"
              label="启用 NTP 同步"
              @update:model-value="setGen('ntpEnable', $event); store.save({ markCustom: true })"
            />
          </template>
          <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
            <UiField
              label="NTP 服务器"
              :model-value="g.ntpServer"
              placeholder="time.apple.com"
              @update:model-value="setGen('ntpServer', $event)"
              @typing="store.saveTyping('g.ntpSrv', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              label="端口"
              :model-value="g.ntpPort ?? 123"
              type="number"
              placeholder="123"
              @update:model-value="setGen('ntpPort', $event)"
              @typing="store.saveTyping('g.ntpPort', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              label="同步间隔（分钟）"
              :model-value="g.ntpInterval ?? 30"
              type="number"
              @update:model-value="setGen('ntpInterval', $event)"
              @typing="store.saveTyping('g.ntpInt', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              label="出站代理 · dialer-proxy"
              :model-value="g.ntpDialerProxy"
              placeholder="留空直连"
              @update:model-value="setGen('ntpDialerProxy', $event)"
              @typing="store.saveTyping('g.ntpProxy', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
          </div>
          <UiToggleRow
            label="写入系统时间 · write-to-system"
            :model-value="Boolean(g.ntpWriteToSystem)"
            @update:model-value="setGen('ntpWriteToSystem', $event); store.save({ markCustom: true })"
          />
        </UiPanel>
      </div>

      <!-- Core tab -->
      <div v-else key="core" class="space-y-3.5">
        <UiPanel title="运行模式与日志">
          <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
            <UiField
              label="运行模式 · mode"
              :model-value="g.mode || 'rule'"
              :options="['rule', 'global', 'direct']"
              inline
              @update:model-value="setGen('mode', $event)"
              @commit="store.save({ markCustom: true })"
            />
            <UiField
              label="进程匹配 · find-process-mode"
              :model-value="g.findProcessMode || 'strict'"
              :options="['strict', 'always', 'off']"
              inline
              @update:model-value="setGen('findProcessMode', $event)"
              @commit="store.save({ markCustom: true })"
            />
            <UiField
              label="日志级别 · log-level"
              :model-value="c.logLevel === 'warn' ? 'warning' : c.logLevel || 'info'"
              :options="['debug', 'info', 'warning', 'error', 'silent']"
              inline
              @update:model-value="c.logLevel = $event"
              @commit="store.save({ markCustom: true })"
            />
          </div>
          <UiToggleRow
            label="启用 IPv6 · ipv6"
            :model-value="Boolean(c.ipv6)"
            @update:model-value="c.ipv6 = $event; store.save({ markCustom: true })"
          />
          <UiToggleRow
            label="统一延迟测速 · unified-delay"
            :model-value="Boolean(g.unifiedDelay)"
            @update:model-value="setGen('unifiedDelay', $event); store.save({ markCustom: true })"
          />
          <UiToggleRow
            label="TCP 并发连接 · tcp-concurrent"
            :model-value="Boolean(g.tcpConcurrent)"
            @update:model-value="setGen('tcpConcurrent', $event); store.save({ markCustom: true })"
          />
        </UiPanel>

        <UiPanel title="状态持久化 · profile">
          <UiToggleRow
            label="记住手动选择的节点 · store-selected"
            :model-value="g.storeSelected !== false"
            @update:model-value="setGen('storeSelected', $event); store.save({ markCustom: true })"
          />
          <UiToggleRow
            label="持久化 FakeIP 映射 · store-fake-ip"
            :model-value="g.storeFakeIp !== false"
            @update:model-value="setGen('storeFakeIp', $event); store.save({ markCustom: true })"
          />
          <UiToggleRow
            label="外部资源 ETag 缓存 · etag-support"
            :model-value="g.etagSupport !== false"
            @update:model-value="setGen('etagSupport', $event); store.save({ markCustom: true })"
          />
        </UiPanel>

        <UiPanel title="连接与指纹">
          <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
            <UiField
              label="全局 TLS 指纹 · global-client-fingerprint"
              :model-value="g.globalClientFingerprint || ''"
              :options="[
                'chrome',
                'firefox',
                'safari',
                'ios',
                'android',
                'edge',
                '360',
                'qq',
                'random',
              ]"
              dropdown
              clearable
              placeholder="不设置 (none)"
              @update:model-value="setGen('globalClientFingerprint', $event)"
              @commit="store.save({ markCustom: true })"
            />
            <UiField
              label="全局 User-Agent"
              :model-value="g.globalUa"
              placeholder="clash.meta"
              @update:model-value="setGen('globalUa', $event)"
              @typing="store.saveTyping('g.ua', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              label="出站网卡 · interface-name"
              :model-value="g.interfaceName"
              placeholder="留空自动检测"
              @update:model-value="setGen('interfaceName', $event)"
              @typing="store.saveTyping('g.iface', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              label="路由标记 · routing-mark"
              :model-value="g.routingMark"
              type="number"
              placeholder="Linux 可选"
              @update:model-value="setGen('routingMark', $event)"
              @typing="store.saveTyping('g.mark', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
          </div>

          <UiDisclosure disclosure-key="mihomo-keepalive" title="TCP Keep-Alive 参数">
            <UiToggleRow
              label="禁用 Keep-Alive · disable-keep-alive"
              :model-value="Boolean(g.disableKeepAlive)"
              @update:model-value="setGen('disableKeepAlive', $event); store.save({ markCustom: true })"
            />
            <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
              <UiField
                label="空闲触发（秒）· keep-alive-idle"
                :model-value="g.keepAliveIdle"
                type="number"
                placeholder="15"
                @update:model-value="setGen('keepAliveIdle', $event)"
                @typing="store.saveTyping('g.kaIdle', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
              <UiField
                label="探测间隔（秒）· keep-alive-interval"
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

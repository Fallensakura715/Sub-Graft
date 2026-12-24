<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";

const store = useSubGraft();
const { t } = useI18n();
const c = computed(() => store.cfg.value);
const g = computed(() => c.value.general || {});

function setGen(key, value) {
  (c.value.general ??= {})[key] = value;
}
</script>

<template>
  <div class="space-y-4">
    <UiPanel :title="t('日志 · log', 'Logging')">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField
          :label="t('日志级别 · loglevel', 'Log Level')"
          :model-value="c.logLevel === 'warn' ? 'warning' : c.logLevel || 'warning'"
          :options="[
            ['debug', 'debug'],
            ['info', 'info'],
            ['warning', 'warning'],
            ['error', 'error'],
            ['none', 'none'],
          ]"
          inline
          @update:model-value="c.logLevel = $event"
          @commit="store.save({ markCustom: true })"
        />
        <UiField
          :label="t('地址脱敏 · maskAddress', 'Mask Addresses')"
          :model-value="g.maskAddress || ''"
          :options="['none', 'quarter', 'half', 'full']"
          omit-value="none"
          inline
          @update:model-value="setGen('maskAddress', $event)"
          @commit="store.save({ markCustom: true })"
        />
        <UiField inline
          :label="t('访问日志路径 · access', 'Access Log Path')"
          :model-value="g.logAccess"
          :placeholder="t('留空输出到标准输出', 'Leave empty for stdout')"
          @update:model-value="setGen('logAccess', $event)"
          @typing="store.saveTyping('xg.access', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField inline
          :label="t('错误日志路径 · error', 'Error Log Path')"
          :model-value="g.logError"
          :placeholder="t('留空输出到标准错误', 'Leave empty for stderr')"
          @update:model-value="setGen('logError', $event)"
          @typing="store.saveTyping('xg.error', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </div>
      <UiToggleRow
        :label="t('记录 DNS 查询日志 · dnsLog', 'Log DNS Queries')"
        :model-value="Boolean(g.dnsLog)"
        @update:model-value="setGen('dnsLog', $event); store.save({ markCustom: true })"
      />
    </UiPanel>

    <UiPanel :title="t('连接策略 · policy (level 0)', 'Connection Policy')">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField inline
          :label="t('握手超时（秒）· handshake', 'Handshake Timeout (s)')"
          :model-value="g.policyHandshake ?? 4"
          type="number"
          placeholder="4"
          @update:model-value="setGen('policyHandshake', $event)"
          @typing="store.saveTyping('xg.hs', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField inline
          :label="t('空闲超时（秒）· connIdle', 'Idle Timeout (s)')"
          :model-value="g.policyConnIdle ?? 300"
          type="number"
          placeholder="300"
          @update:model-value="setGen('policyConnIdle', $event)"
          @typing="store.saveTyping('xg.idle', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField inline
          :label="t('上行关闭等待（秒）· uplinkOnly', 'Uplink Close Delay (s)')"
          :model-value="g.policyUplinkOnly ?? 2"
          type="number"
          placeholder="2"
          @update:model-value="setGen('policyUplinkOnly', $event)"
          @typing="store.saveTyping('xg.up', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField inline
          :label="t('下行关闭等待（秒）· downlinkOnly', 'Downlink Close Delay (s)')"
          :model-value="g.policyDownlinkOnly ?? 5"
          type="number"
          placeholder="5"
          @update:model-value="setGen('policyDownlinkOnly', $event)"
          @typing="store.saveTyping('xg.down', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          :label="t('连接缓冲区（KB）· bufferSize', 'Connection Buffer Size (KB)')"
          :model-value="g.policyBufferSize"
          type="number"
          inline
          wide
          narrow
          :placeholder="t('留空使用内核默认', 'Leave empty for core default')"
          @update:model-value="setGen('policyBufferSize', $event)"
          @typing="store.saveTyping('xg.buf', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </div>
    </UiPanel>

    <UiPanel
      :title="t('节点连接观测 · observatory', 'Connection Observatory')"
      collapsible
      :open="Boolean(g.observatoryEnabled)"
      :note="t('为 leastPing / leastLoad 负载均衡提供周期测速数据。', 'Provides periodic latency data for leastPing and leastLoad balancers.')"
    >
      <template #action>
        <UiSwitch
          :model-value="Boolean(g.observatoryEnabled)"
          :label="t('启用连接观测', 'Enable Observatory')"
          @update:model-value="setGen('observatoryEnabled', $event); store.save({ markCustom: true })"
        />
      </template>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField
          :label="t('观测模式', 'Observatory Mode')"
          :model-value="g.observatoryMode || 'observatory'"
          :options="['observatory', 'burstObservatory']"
          inline
          @update:model-value="setGen('observatoryMode', $event)"
          @commit="store.save({ markCustom: true })"
        />
        <UiField
          :label="t('探测 URL', 'Probe URL')"
          :model-value="g.observatoryProbeUrl"
          placeholder="https://www.gstatic.com/generate_204"
          @update:model-value="setGen('observatoryProbeUrl', $event)"
          @typing="store.saveTyping('xg.pUrl', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          :label="t('探测间隔', 'Probe Interval')"
          :model-value="g.observatoryProbeInterval"
          placeholder="1m"
          @update:model-value="setGen('observatoryProbeInterval', $event)"
          @typing="store.saveTyping('xg.pInt', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </div>

      <div
        class="subgraft-collapse"
        :data-open="g.observatoryMode === 'burstObservatory' ? 'true' : 'false'"
      >
        <div
          class="subgraft-collapse-inner"
          :inert="g.observatoryMode !== 'burstObservatory'"
        >
          <div class="grid grid-cols-1 gap-3 px-0.5 pt-0.5 pb-1 sm:grid-cols-2">
            <UiField inline
              :label="t('采样次数 · sampling', 'Sampling Count')"
              :model-value="g.burstSamplingCount ?? 3"
              type="number"
              @update:model-value="setGen('burstSamplingCount', $event)"
              @typing="store.saveTyping('xg.bCnt', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
            <UiField inline
              :label="t('单次超时 · timeout', 'Probe Timeout')"
              :model-value="g.burstTimeout"
              placeholder="5s"
              @update:model-value="setGen('burstTimeout', $event)"
              @typing="store.saveTyping('xg.bTo', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              :label="t('本地连通性检测地址 · connectivity', 'Local Connectivity Check URL')"
              :model-value="g.burstConnectivity"
              wide
              :placeholder="t('留空不检测', 'Leave empty to disable')"
              @update:model-value="setGen('burstConnectivity', $event)"
              @typing="store.saveTyping('xg.bConn', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              :label="t('探测方法 · httpMethod', 'HTTP Method')"
              :model-value="g.burstHttpMethod || ''"
              :options="['default', 'HEAD', 'GET']"
              omit-value="default"
              inline
              @update:model-value="setGen('burstHttpMethod', $event)"
              @commit="store.save({ markCustom: true })"
            />
          </div>
        </div>
      </div>

      <UiField
        :label="t('观测出站前缀 · subjectSelector', 'Observed Outbound Prefixes')"
        :model-value="g.observatorySubjectSelector"
        area
        :rows="2"
        wide
        :placeholder="t('例如 proxy', 'e.g. proxy')"
        @update:model-value="setGen('observatorySubjectSelector', $event)"
        @typing="store.saveTyping('xg.subSel', { markCustom: true })"
        @commit="store.endEditGroup()"
      />

      <div
        class="subgraft-collapse"
        :data-open="g.observatoryMode !== 'burstObservatory' ? 'true' : 'false'"
      >
        <div
          class="subgraft-collapse-inner"
          :inert="g.observatoryMode === 'burstObservatory'"
        >
          <div class="px-0.5 pb-0.5">
            <UiToggleRow
              :label="t('并发测速 · enableConcurrency', 'Concurrent Probing')"
              :model-value="Boolean(g.observatoryConcurrency)"
              @update:model-value="setGen('observatoryConcurrency', $event); store.save({ markCustom: true })"
            />
          </div>
        </div>
      </div>
    </UiPanel>
  </div>
</template>

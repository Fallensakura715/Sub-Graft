<script setup>
import { computed } from "vue";
import { useStudio } from "@/stores";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";

const store = useStudio();
const c = computed(() => store.cfg.value);
const g = computed(() => (c.value.general ??= {}));
</script>

<template>
  <div class="space-y-4">
    <UiPanel title="日志 · log">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField
          label="日志级别 · loglevel"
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
          label="地址脱敏 · maskAddress"
          :model-value="g.maskAddress || ''"
          :options="['none', 'quarter', 'half', 'full']"
          omit-value="none"
          inline
          @update:model-value="g.maskAddress = $event"
          @commit="store.save({ markCustom: true })"
        />
        <UiField
          label="访问日志路径 · access"
          :model-value="g.logAccess"
          placeholder="留空输出到标准输出"
          @update:model-value="g.logAccess = $event"
          @typing="store.saveTyping('xg.access', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="错误日志路径 · error"
          :model-value="g.logError"
          placeholder="留空输出到标准错误"
          @update:model-value="g.logError = $event"
          @typing="store.saveTyping('xg.error', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </div>
      <UiToggleRow
        label="记录 DNS 查询日志 · dnsLog"
        :model-value="Boolean(g.dnsLog)"
        @update:model-value="g.dnsLog = $event; store.save({ markCustom: true })"
      />
    </UiPanel>

    <UiPanel title="连接策略 · policy (level 0)">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField
          label="握手超时（秒）· handshake"
          :model-value="g.policyHandshake ?? 4"
          type="number"
          placeholder="4"
          @update:model-value="g.policyHandshake = $event"
          @typing="store.saveTyping('xg.hs', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="空闲超时（秒）· connIdle"
          :model-value="g.policyConnIdle ?? 300"
          type="number"
          placeholder="300"
          @update:model-value="g.policyConnIdle = $event"
          @typing="store.saveTyping('xg.idle', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="上行关闭等待（秒）· uplinkOnly"
          :model-value="g.policyUplinkOnly ?? 2"
          type="number"
          placeholder="2"
          @update:model-value="g.policyUplinkOnly = $event"
          @typing="store.saveTyping('xg.up', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="下行关闭等待（秒）· downlinkOnly"
          :model-value="g.policyDownlinkOnly ?? 5"
          type="number"
          placeholder="5"
          @update:model-value="g.policyDownlinkOnly = $event"
          @typing="store.saveTyping('xg.down', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="连接缓冲区（KB）· bufferSize"
          :model-value="g.policyBufferSize"
          type="number"
          inline
          wide
          narrow
          placeholder="留空使用内核默认"
          @update:model-value="g.policyBufferSize = $event"
          @typing="store.saveTyping('xg.buf', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </div>
    </UiPanel>

    <UiPanel
      title="节点连接观测 · observatory"
      collapsible
      :open="Boolean(g.observatoryEnabled)"
      note="为 leastPing / leastLoad 负载均衡提供周期测速数据。"
    >
      <template #action>
        <UiSwitch
          :model-value="Boolean(g.observatoryEnabled)"
          label="启用连接观测"
          @update:model-value="g.observatoryEnabled = $event; store.save({ markCustom: true })"
        />
      </template>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField
          label="观测模式"
          :model-value="g.observatoryMode || 'observatory'"
          :options="['observatory', 'burstObservatory']"
          inline
          @update:model-value="g.observatoryMode = $event"
          @commit="store.save({ markCustom: true })"
        />
        <UiField
          label="探测 URL"
          :model-value="g.observatoryProbeUrl"
          placeholder="https://www.gstatic.com/generate_204"
          @update:model-value="g.observatoryProbeUrl = $event"
          @typing="store.saveTyping('xg.pUrl', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="探测间隔"
          :model-value="g.observatoryProbeInterval"
          placeholder="1m"
          @update:model-value="g.observatoryProbeInterval = $event"
          @typing="store.saveTyping('xg.pInt', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <template v-if="g.observatoryMode === 'burstObservatory'">
          <UiField
            label="采样次数 · samplingCount"
            :model-value="g.burstSamplingCount ?? 3"
            type="number"
            @update:model-value="g.burstSamplingCount = $event"
            @typing="store.saveTyping('xg.bCnt', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="单次超时 · timeout"
            :model-value="g.burstTimeout"
            placeholder="5s"
            @update:model-value="g.burstTimeout = $event"
            @typing="store.saveTyping('xg.bTo', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
        </template>
        <UiField
          label="观测出站前缀 · subjectSelector（每行一个）"
          :model-value="g.observatorySubjectSelector"
          area
          :rows="2"
          wide
          placeholder="例如 proxy"
          @update:model-value="g.observatorySubjectSelector = $event"
          @typing="store.saveTyping('xg.subSel', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </div>
      <UiToggleRow
        v-if="g.observatoryMode !== 'burstObservatory'"
        label="并发测速 · enableConcurrency"
        :model-value="Boolean(g.observatoryConcurrency)"
        @update:model-value="g.observatoryConcurrency = $event; store.save({ markCustom: true })"
      />
    </UiPanel>
  </div>
</template>

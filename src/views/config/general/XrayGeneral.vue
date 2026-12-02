<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";

const store = useSubGraft();
const c = computed(() => store.cfg.value);
const g = computed(() => c.value.general || {});

function setGen(key, value) {
  (c.value.general ??= {})[key] = value;
}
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
          @update:model-value="setGen('maskAddress', $event)"
          @commit="store.save({ markCustom: true })"
        />
        <UiField
          label="访问日志路径 · access"
          :model-value="g.logAccess"
          placeholder="留空输出到标准输出"
          @update:model-value="setGen('logAccess', $event)"
          @typing="store.saveTyping('xg.access', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="错误日志路径 · error"
          :model-value="g.logError"
          placeholder="留空输出到标准错误"
          @update:model-value="setGen('logError', $event)"
          @typing="store.saveTyping('xg.error', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </div>
      <UiToggleRow
        label="记录 DNS 查询日志 · dnsLog"
        :model-value="Boolean(g.dnsLog)"
        @update:model-value="setGen('dnsLog', $event); store.save({ markCustom: true })"
      />
    </UiPanel>

    <UiPanel title="连接策略 · policy (level 0)">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField
          label="握手超时（秒）· handshake"
          :model-value="g.policyHandshake ?? 4"
          type="number"
          placeholder="4"
          @update:model-value="setGen('policyHandshake', $event)"
          @typing="store.saveTyping('xg.hs', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="空闲超时（秒）· connIdle"
          :model-value="g.policyConnIdle ?? 300"
          type="number"
          placeholder="300"
          @update:model-value="setGen('policyConnIdle', $event)"
          @typing="store.saveTyping('xg.idle', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="上行关闭等待（秒）· uplinkOnly"
          :model-value="g.policyUplinkOnly ?? 2"
          type="number"
          placeholder="2"
          @update:model-value="setGen('policyUplinkOnly', $event)"
          @typing="store.saveTyping('xg.up', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="下行关闭等待（秒）· downlinkOnly"
          :model-value="g.policyDownlinkOnly ?? 5"
          type="number"
          placeholder="5"
          @update:model-value="setGen('policyDownlinkOnly', $event)"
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
          @update:model-value="setGen('policyBufferSize', $event)"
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
          @update:model-value="setGen('observatoryEnabled', $event); store.save({ markCustom: true })"
        />
      </template>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField
          label="观测模式"
          :model-value="g.observatoryMode || 'observatory'"
          :options="['observatory', 'burstObservatory']"
          inline
          @update:model-value="setGen('observatoryMode', $event)"
          @commit="store.save({ markCustom: true })"
        />
        <UiField
          label="探测 URL"
          :model-value="g.observatoryProbeUrl"
          placeholder="https://www.gstatic.com/generate_204"
          @update:model-value="setGen('observatoryProbeUrl', $event)"
          @typing="store.saveTyping('xg.pUrl', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="探测间隔"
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
            <UiField
              label="采样次数 · samplingCount"
              :model-value="g.burstSamplingCount ?? 3"
              type="number"
              @update:model-value="setGen('burstSamplingCount', $event)"
              @typing="store.saveTyping('xg.bCnt', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              label="单次超时 · timeout"
              :model-value="g.burstTimeout"
              placeholder="5s"
              @update:model-value="setGen('burstTimeout', $event)"
              @typing="store.saveTyping('xg.bTo', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
          </div>
        </div>
      </div>

      <UiField
        label="观测出站前缀 · subjectSelector（每行一个）"
        :model-value="g.observatorySubjectSelector"
        area
        :rows="2"
        wide
        placeholder="例如 proxy"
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
              label="并发测速 · enableConcurrency"
              :model-value="Boolean(g.observatoryConcurrency)"
              @update:model-value="setGen('observatoryConcurrency', $event); store.save({ markCustom: true })"
            />
          </div>
        </div>
      </div>
    </UiPanel>
  </div>
</template>

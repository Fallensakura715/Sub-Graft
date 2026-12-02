<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";
import UiSegmented from "@/components/ui/UiSegmented.vue";
import UiDisclosure from "@/components/ui/UiDisclosure.vue";

const store = useSubGraft();
const c = computed(() => store.cfg.value);
const g = computed(() => c.value.general || {});

function setGen(key, value) {
  (c.value.general ??= {})[key] = value;
}

const detourOptions = computed(() =>
  store.policies({ excludeReject: true }).filter((x) => x !== "DIRECT"),
);

const resolverOptions = computed(() =>
  (c.value.dns?.servers || [])
    .filter((s) => s.type !== "fakeip")
    .map((s) => s.tag),
);
</script>

<template>
  <div class="space-y-4">
    <UiPanel title="日志 · log">
      <UiToggleRow
        label="禁用日志 · disabled"
        :model-value="Boolean(g.logDisabled)"
        @update:model-value="setGen('logDisabled', $event); store.save({ markCustom: true })"
      />
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField
          label="日志级别 · level"
          :model-value="c.logLevel || 'info'"
          :options="['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'panic']"
          dropdown
          @update:model-value="c.logLevel = $event"
          @commit="store.save({ markCustom: true })"
        />
        <UiField
          label="日志输出文件 · output"
          :model-value="g.logOutput"
          placeholder="留空输出到控制台"
          @update:model-value="setGen('logOutput', $event)"
          @typing="store.saveTyping('g.logOut', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </div>
      <UiToggleRow
        label="日志时间戳 · timestamp"
        :model-value="g.logTimestamp !== false"
        @update:model-value="setGen('logTimestamp', $event); store.save({ markCustom: true })"
      />
    </UiPanel>

    <UiPanel
      title="缓存文件 · experimental.cache_file"
      collapsible
      :open="g.cacheEnabled !== false"
      closed-note="已禁用持久化缓存文件（cache.db）；内存 DNS 缓存仍可在「DNS」页面单独控制。"
    >
      <template #action>
        <UiSwitch
          :model-value="g.cacheEnabled !== false"
          label="启用缓存文件"
          @update:model-value="setGen('cacheEnabled', $event); store.save({ markCustom: true })"
        />
      </template>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField
          label="缓存文件路径 · path"
          :model-value="g.cachePath"
          placeholder="cache.db"
          @update:model-value="setGen('cachePath', $event)"
          @typing="store.saveTyping('g.cPath', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="缓存 ID · cache_id"
          :model-value="g.cacheId"
          placeholder="多实例隔离标识（可选）"
          @update:model-value="setGen('cacheId', $event)"
          @typing="store.saveTyping('g.cId', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </div>
      <UiToggleRow
        label="持久化 DNS 缓存 · store_dns"
        :model-value="Boolean(g.storeDns)"
        @update:model-value="setGen('storeDns', $event); store.save({ markCustom: true })"
      />
      <UiToggleRow
        label="持久化 FakeIP 缓存 · store_fakeip"
        :model-value="Boolean(g.storeFakeIp)"
        @update:model-value="setGen('storeFakeIp', $event); store.save({ markCustom: true })"
      />
      <UiDisclosure disclosure-key="singbox-cache-more" title="更多缓存文件参数">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField
            label="缓冲区大小 · buffer_size"
            :model-value="g.cacheBufferSize"
            placeholder="例如 64k（可选）"
            @update:model-value="setGen('cacheBufferSize', $event)"
            @typing="store.saveTyping('g.cBuf', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="刷盘间隔 · flush_interval"
            :model-value="g.cacheFlushInterval"
            placeholder="例如 1m（可选）"
            @update:model-value="setGen('cacheFlushInterval', $event)"
            @typing="store.saveTyping('g.cFlush', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
        </div>
      </UiDisclosure>
    </UiPanel>

    <UiPanel title="根证书存储 · certificate.store" header-only>
      <template #action>
        <UiSegmented
          :model-value="g.certStore || ''"
          :options="[
            ['system', 'system'],
            ['mozilla', 'mozilla'],
            ['chrome', 'chrome'],
            ['none', 'none'],
          ]"
          omit-value="system"
          label="证书来源 · store"
          @update:model-value="setGen('certStore', $event); store.save({ markCustom: true })"
        />
      </template>
    </UiPanel>

    <UiPanel
      title="NTP 时间同步 · ntp"
      collapsible
      :open="Boolean(g.ntpEnabled)"
    >
      <template #action>
        <UiSwitch
          :model-value="Boolean(g.ntpEnabled)"
          label="启用 NTP 同步"
          @update:model-value="setGen('ntpEnabled', $event); store.save({ markCustom: true })"
        />
      </template>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField
          label="服务器地址 · server"
          :model-value="g.ntpServer"
          placeholder="time.apple.com"
          @update:model-value="setGen('ntpServer', $event)"
          @typing="store.saveTyping('g.sbNtpSrv', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="端口 · server_port"
          :model-value="g.ntpPort ?? 123"
          type="number"
          placeholder="123"
          @update:model-value="setGen('ntpPort', $event)"
          @typing="store.saveTyping('g.sbNtpPort', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="同步间隔 · interval"
          :model-value="g.ntpInterval"
          placeholder="30m"
          @update:model-value="setGen('ntpInterval', $event)"
          @typing="store.saveTyping('g.sbNtpInt', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="出站 · detour"
          :model-value="g.ntpDetour === 'DIRECT' ? '' : g.ntpDetour || ''"
          :options="detourOptions"
          dropdown
          clearable
          placeholder="DIRECT"
          @update:model-value="setGen('ntpDetour', $event)"
          @commit="store.save({ markCustom: true })"
        />
        <UiField
          label="域名解析器 · domain_resolver"
          :model-value="g.ntpDomainResolver || ''"
          :options="resolverOptions"
          dropdown
          clearable
          inline
          wide
          placeholder="跟随路由默认"
          @update:model-value="setGen('ntpDomainResolver', $event)"
          @commit="store.save({ markCustom: true })"
        />
      </div>
      <UiToggleRow
        label="同步写入系统时间 · write_to_system"
        :model-value="Boolean(g.ntpWriteToSystem)"
        @update:model-value="setGen('ntpWriteToSystem', $event); store.save({ markCustom: true })"
      />
    </UiPanel>
  </div>
</template>

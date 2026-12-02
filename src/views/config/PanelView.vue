<script setup>
import { computed, ref, useId } from "vue";
import { useSubGraft } from "@/stores";
import { CLIENTS } from "@/shared/model.js";
import SectionHeader from "@/components/subgraft/SectionHeader.vue";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";
import UiDisclosure from "@/components/ui/UiDisclosure.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import FormattedLabel from "@/components/ui/FormattedLabel.vue";
import NativeExtensionsPanel from "@/components/subgraft/NativeExtensionsPanel.vue";

const store = useSubGraft();
const showSecret = ref(false);
const secretId = useId();
const client = computed(() => store.state.project.client);
const p = computed(() => store.cfg.value.panel || {});
const isSingbox = computed(() => client.value === "singbox");

function setPanel(key, value) {
  (store.cfg.value.panel ??= {})[key] = value;
}

function handleGenerateToken() {
  store.cfg.value.panel ??= {};
  store.generatePanelToken();
}

const detourOptions = computed(() =>
  store.policies({ excludeReject: true }).filter((x) => x !== "DIRECT"),
);
</script>

<template>
  <div class="space-y-4">
    <SectionHeader title="面板与 API" />

    <!-- Xray -->
    <template v-if="client === 'xray'">
      <UiPanel
        title="控制 API · api"
        collapsible
        :open="Boolean(p.enabled)"
        note="提供 gRPC 管理接口供客户端界面或脚本查询状态与流量。"
      >
        <template #action>
          <UiSwitch
            :model-value="Boolean(p.enabled)"
            label="启用 Xray 控制 API"
            @update:model-value="
              setPanel('enabled', $event);
              store.save({ markCustom: true });
            "
          />
        </template>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField
            label="API 标签 · tag"
            :model-value="p.apiTag || 'api'"
            placeholder="api"
            @update:model-value="setPanel('apiTag', $event)"
            @typing="store.saveTyping('panel.apiTag', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="监听地址 · listen"
            :model-value="p.listen || '127.0.0.1:10085'"
            placeholder="127.0.0.1:10085"
            @update:model-value="setPanel('listen', $event)"
            @typing="store.saveTyping('panel.listen', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="启用服务 · services（每行一个）"
            :model-value="p.services"
            area
            auto-grow
            :rows="3"
            wide
            placeholder="HandlerService&#10;LoggerService&#10;StatsService&#10;RoutingService"
            @update:model-value="setPanel('services', $event)"
            @typing="store.saveTyping('panel.services', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
        </div>
      </UiPanel>

      <UiPanel title="流量统计 · stats & policy.system">
        <UiToggleRow
          label="启用流量统计模块 · stats"
          :model-value="Boolean(p.statsEnabled)"
          @update:model-value="setPanel('statsEnabled', $event); store.save({ markCustom: true })"
        />
        <UiToggleRow
          label="统计入站上行 · statsInboundUplink"
          :model-value="Boolean(p.statsInboundUplink)"
          @update:model-value="setPanel('statsInboundUplink', $event); store.save({ markCustom: true })"
        />
        <UiToggleRow
          label="统计入站下行 · statsInboundDownlink"
          :model-value="Boolean(p.statsInboundDownlink)"
          @update:model-value="setPanel('statsInboundDownlink', $event); store.save({ markCustom: true })"
        />
        <UiToggleRow
          label="统计出站上行 · statsOutboundUplink"
          :model-value="Boolean(p.statsOutboundUplink)"
          @update:model-value="setPanel('statsOutboundUplink', $event); store.save({ markCustom: true })"
        />
        <UiToggleRow
          label="统计出站下行 · statsOutboundDownlink"
          :model-value="Boolean(p.statsOutboundDownlink)"
          @update:model-value="setPanel('statsOutboundDownlink', $event); store.save({ markCustom: true })"
        />
      </UiPanel>

      <UiPanel
        title="Prometheus 指标 · metrics"
        collapsible
        :open="Boolean(p.metricsEnabled)"
      >
        <template #action>
          <UiSwitch
            :model-value="Boolean(p.metricsEnabled)"
            label="启用指标导出 · metrics"
            @update:model-value="setPanel('metricsEnabled', $event); store.save({ markCustom: true })"
          />
        </template>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField
            label="指标标签 · tag"
            :model-value="p.metricsTag || 'metrics'"
            placeholder="metrics"
            @update:model-value="setPanel('metricsTag', $event)"
            @typing="store.saveTyping('panel.metricsTag', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="监听地址 · listen"
            :model-value="p.metricsListen || '127.0.0.1:11111'"
            placeholder="127.0.0.1:11111"
            @update:model-value="setPanel('metricsListen', $event)"
            @typing="store.saveTyping('panel.metricsListen', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
        </div>
      </UiPanel>
    </template>

    <!-- Mihomo & sing-box -->
    <template v-else-if="['mihomo', 'singbox'].includes(client)">
      <UiPanel
        :title="isSingbox ? 'Clash API 兼容面板' : '外部控制器与面板'"
        collapsible
        :open="Boolean(p.enabled)"
      >
        <template #action>
          <UiSwitch
            :model-value="Boolean(p.enabled)"
            label="启用面板 API"
            @update:model-value="setPanel('enabled', $event); store.save({ markCustom: true })"
          />
        </template>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField
            label="监听地址"
            :model-value="p.listen"
            placeholder="127.0.0.1:9090"
            @update:model-value="setPanel('listen', $event)"
            @typing="store.saveTyping('panel.listen', { markCustom: true })"
            @commit="store.endEditGroup()"
          />

          <div class="flex min-w-0 flex-col gap-1.5">
            <label :for="secretId" class="text-sm font-medium text-ink">
              <FormattedLabel text="访问令牌 · secret" />
            </label>
            <form class="flex items-center gap-2" @submit.prevent>
              <input
                type="text"
                name="username"
                autocomplete="username"
                tabindex="-1"
                aria-hidden="true"
                class="hidden"
              />
              <div class="relative flex min-w-0 flex-1 items-center">
                <input
                  :id="secretId"
                  :name="secretId"
                  :type="showSecret ? 'text' : 'password'"
                  :value="p.secret || ''"
                  placeholder="仅当前会话保留，完整配置会包含"
                  autocomplete="new-password"
                  aria-label="面板 Token"
                  class="subgraft-input pr-9"
                  @input="
                    setPanel('secret', $event.target.value);
                    store.saveTyping('panel.secret', { markCustom: true });
                  "
                  @blur="store.endEditGroup()"
                />
                <button
                  type="button"
                  :aria-label="showSecret ? '隐藏 Token' : '显示 Token'"
                  :title="showSecret ? '隐藏 Token' : '显示 Token'"
                  class="absolute right-1 inline-flex size-7 items-center justify-center rounded-sm text-muted transition-colors duration-150 ease-subgraft hover:bg-hover hover:text-ink-strong"
                  @click="showSecret = !showSecret"
                >
                  <UiIcon :name="showSecret ? 'eyeOff' : 'eye'" :size="15" />
                </button>
              </div>
              <UiButton variant="soft-primary" @click="handleGenerateToken">
                生成
              </UiButton>
            </form>
          </div>

          <UiField
            label="面板目录 · external-ui"
            :model-value="p.ui"
            placeholder="ui"
            @update:model-value="setPanel('ui', $event)"
            @typing="store.saveTyping('panel.ui', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="面板下载地址（可选）"
            :model-value="p.url"
            placeholder="填写你信任的面板压缩包地址"
            @update:model-value="setPanel('url', $event)"
            @typing="store.saveTyping('panel.url', { markCustom: true })"
            @commit="store.endEditGroup()"
          />

          <template v-if="isSingbox">
            <UiField
              label="面板下载出站 · external_ui_download_detour"
              :model-value="p.downloadDetour === 'DIRECT' ? '' : p.downloadDetour || ''"
              :options="detourOptions"
              dropdown
              clearable
              inline
              wide
              placeholder="DIRECT"
              @update:model-value="setPanel('downloadDetour', $event)"
              @commit="store.save({ markCustom: true })"
            />
            <UiField
              label="默认模式 · default_mode"
              :model-value="p.defaultMode || ''"
              :options="[['rule', 'rule'], ['global', 'global'], ['direct', 'direct']]"
              inline
              omit-value="rule"
              @update:model-value="setPanel('defaultMode', $event)"
              @commit="store.save({ markCustom: true })"
            />
          </template>
          <UiField
            v-else
            label="面板子目录名 · external-ui-name"
            :model-value="p.uiName"
            inline
            wide
            placeholder="例如 xd"
            @update:model-value="setPanel('uiName', $event)"
            @typing="store.saveTyping('panel.uiName', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
        </div>

        <UiDisclosure :disclosure-key="`panel-more-${client}`" title="CORS 与扩展监听">
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <template v-if="!isSingbox">
              <UiField
                label="TLS 监听地址 · external-controller-tls"
                :model-value="p.tlsListen"
                placeholder="127.0.0.1:9443"
                @update:model-value="setPanel('tlsListen', $event)"
                @typing="store.saveTyping('panel.tlsListen', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
              <UiField
                label="Unix Socket · external-controller-unix"
                :model-value="p.unix"
                placeholder="mihomo.sock"
                @update:model-value="setPanel('unix', $event)"
                @typing="store.saveTyping('panel.unix', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
              <UiField
                label="外部 DoH · external-doh-server"
                :model-value="p.dohServer"
                placeholder="/dns-query"
                @update:model-value="setPanel('dohServer', $event)"
                @typing="store.saveTyping('panel.dohServer', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
            </template>
            <UiField
              label="CORS 允许来源（每行一个）"
              :model-value="p.corsOrigins"
              area
              auto-grow
              :rows="2"
              wide
              placeholder="*"
              @update:model-value="setPanel('corsOrigins', $event)"
              @typing="store.saveTyping('panel.corsOrigins', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
          </div>
          <UiToggleRow
            label="允许私网 CORS 访问"
            :model-value="Boolean(p.corsPrivateNetwork)"
            @update:model-value="setPanel('corsPrivateNetwork', $event); store.save({ markCustom: true })"
          />
        </UiDisclosure>
      </UiPanel>

      <UiPanel
        v-if="isSingbox"
        title="V2Ray 统计 API · v2ray_api"
        collapsible
        :open="Boolean(p.v2rayApiEnabled)"
      >
        <template #action>
          <UiSwitch
            :model-value="Boolean(p.v2rayApiEnabled)"
            label="启用 V2Ray API"
            @update:model-value="setPanel('v2rayApiEnabled', $event); store.save({ markCustom: true })"
          />
        </template>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField
            label="监听地址 · listen"
            :model-value="p.v2rayListen || '127.0.0.1:10085'"
            inline
            wide
            placeholder="127.0.0.1:10085"
            @update:model-value="setPanel('v2rayListen', $event)"
            @typing="store.saveTyping('panel.v2rayListen', { markCustom: true })"
            @commit="store.endEditGroup()"
          />
        </div>
        <UiToggleRow
          label="启用流量统计 · stats.enabled"
          :model-value="p.v2rayStatsEnabled !== false"
          @update:model-value="setPanel('v2rayStatsEnabled', $event); store.save({ markCustom: true })"
        />
      </UiPanel>
    </template>

    <!-- iOS Clients -->
    <UiPanel v-else title="客户端内置面板">
      <p class="text-sm text-muted">
        {{ CLIENTS[client].name }} 不使用 Clash external-controller / secret。本版本不为它生成面板 API 字段。
      </p>
    </UiPanel>

    <NativeExtensionsPanel
      v-if="p.enabled || client === 'xray'"
      section-key="panel"
      title="面板"
    />
  </div>
</template>

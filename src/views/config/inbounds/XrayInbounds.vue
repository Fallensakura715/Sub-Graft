<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { XRAY_SNIFF_PROTOCOLS } from "@/shared/model.js";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";
import UiMultiSelect from "@/components/ui/UiMultiSelect.vue";
import FormattedLabel from "@/components/ui/FormattedLabel.vue";
import XrayBuiltinInbounds from "./XrayBuiltinInbounds.vue";
import XrayExtraInbounds from "./XrayExtraInbounds.vue";

const store = useSubGraft();
const i = computed(() => store.cfg.value.inbound);

const sniffDestList = computed({
  get: () =>
    String(i.value.sniffDestOverride || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  set: (next) => {
    i.value.sniffDestOverride = (next || []).join(",");
    store.save({ markCustom: true });
  },
});
</script>

<template>
  <div class="space-y-4">
    <XrayBuiltinInbounds />

    <XrayExtraInbounds />

    <!-- Sniffing panel -->
    <UiPanel
      title="入站流量嗅探 · sniffing"
      collapsible
      :open="i.sniffEnabled !== false"
      note="自动应用于 SOCKS、HTTP 与 TUN 入站，识别真实目标域名。"
    >
      <template #action>
        <UiSwitch
          :model-value="i.sniffEnabled !== false"
          label="启用流量嗅探"
          @update:model-value="i.sniffEnabled = $event; store.save({ markCustom: true })"
        />
      </template>
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div
          class="col-span-full flex min-w-0 flex-col gap-1.5 py-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-x-4"
        >
          <div class="inline-flex flex-wrap items-baseline gap-x-1 text-sm leading-snug font-medium text-ink-strong">
            <FormattedLabel text="嗅探协议 · destOverride" />
          </div>
          <div class="w-full min-w-0 sm:max-w-sm">
            <UiMultiSelect
              v-model="sniffDestList"
              :options="XRAY_SNIFF_PROTOCOLS"
              placeholder="留空默认 http / tls / quic（开启 FakeDNS 时为 fakedns+others）"
              aria-label="嗅探协议"
            />
          </div>
        </div>
        <UiField
          label="排除嗅探域名 · domainsExcluded（每行一个）"
          :model-value="i.sniffDomainsExcluded"
          area
          auto-grow
          :rows="2"
          wide
          @update:model-value="i.sniffDomainsExcluded = $event"
          @typing="store.saveTyping('xi.sde', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </div>
      <UiToggleRow label="仅用于路由分流 · routeOnly" :model-value="Boolean(i.sniffRouteOnly)" @update:model-value="i.sniffRouteOnly = $event; store.save({ markCustom: true })" />
      <UiToggleRow label="仅使用元数据 · metadataOnly" :model-value="Boolean(i.sniffMetadataOnly)" @update:model-value="i.sniffMetadataOnly = $event; store.save({ markCustom: true })" />
    </UiPanel>
  </div>
</template>

<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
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
const { t } = useI18n();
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
      :title="t('入站流量嗅探 · sniffing', 'Inbound Traffic Sniffing')"
      collapsible
      :open="i.sniffEnabled !== false"
      :note="t('自动应用于 SOCKS、HTTP 与 TUN 入站，识别真实目标域名。', 'Automatically applied to SOCKS, HTTP, and TUN inbounds to detect the real destination domain.')"
    >
      <template #action>
        <UiSwitch
          :model-value="i.sniffEnabled !== false"
          :label="t('启用流量嗅探', 'Enable Traffic Sniffing')"
          @update:model-value="i.sniffEnabled = $event; store.save({ markCustom: true })"
        />
      </template>
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div
          class="col-span-full flex min-w-0 flex-col gap-1.5 py-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-x-4"
        >
          <div class="inline-flex flex-wrap items-baseline gap-x-1 text-sm leading-snug font-medium text-ink-strong">
            <FormattedLabel :text="t('嗅探协议 · destOverride', 'Sniffing Protocols')" />
          </div>
          <div class="w-full min-w-0 sm:max-w-sm">
            <UiMultiSelect
              v-model="sniffDestList"
              :options="XRAY_SNIFF_PROTOCOLS"
              :placeholder="t('留空默认 http / tls / quic（开启 FakeDNS 时为 fakedns+others）', 'Defaults to http / tls / quic (fakedns+others when FakeDNS is enabled)')"
              :aria-label="t('嗅探协议', 'Sniffing Protocols')"
            />
          </div>
        </div>
        <UiField
          :label="t('排除嗅探域名 · domainsExcluded（每行一个）', 'Excluded Domains (one per line)')"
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
      <UiToggleRow :label="t('仅用于路由分流 · routeOnly', 'Route Only')" :model-value="Boolean(i.sniffRouteOnly)" @update:model-value="i.sniffRouteOnly = $event; store.save({ markCustom: true })" />
      <UiToggleRow :label="t('仅使用元数据 · metadataOnly', 'Metadata Only')" :model-value="Boolean(i.sniffMetadataOnly)" @update:model-value="i.sniffMetadataOnly = $event; store.save({ markCustom: true })" />
    </UiPanel>
  </div>
</template>

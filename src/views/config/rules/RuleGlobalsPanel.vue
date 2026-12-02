<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import UiField from "@/components/ui/UiField.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiDisclosure from "@/components/ui/UiDisclosure.vue";

const store = useSubGraft();
const client = computed(() => store.state.project.client);
const c = computed(() => store.cfg.value);
const rt = computed(() => c.value.route || {});

function updateRoute(key, value) {
  (c.value.route ??= {})[key] = value;
}

const finalPolicyOptions = computed(() =>
  store.policies({ excludeReject: client.value === "singbox" }),
);

const ruleDownloadOptions = computed(() =>
  store.policies({ excludeReject: true }),
);

const defaultDomainResolverOptions = computed(() =>
  (c.value.dns?.servers || [])
    .filter((s) => s.type !== "fakeip")
    .map((s) => s.tag),
);
</script>

<template>
  <section class="subgraft-panel p-3.5">
    <div class="flex flex-wrap items-center gap-x-5 gap-y-2.5">
      <div class="min-w-[260px] flex-1 sm:max-w-xs">
        <UiField
          :label="client === 'xray' ? '默认出站 · final' : '未命中以上规则'"
          :model-value="c.final"
          :options="finalPolicyOptions"
          dropdown
          inline
          @update:model-value="c.final = $event"
          @commit="store.save({ markCustom: true })"
        />
      </div>

      <div v-if="client === 'singbox'" class="min-w-[260px] flex-1 sm:max-w-xs">
        <UiField
          label="规则集下载"
          :model-value="c.ruleDownload || 'PROXY'"
          :options="ruleDownloadOptions"
          dropdown
          inline
          @update:model-value="c.ruleDownload = $event"
          @commit="store.save({ markCustom: true })"
        />
      </div>

      <UiField
        v-if="client === 'xray'"
        label="域名策略 · domainStrategy"
        :model-value="c.routing?.domainStrategy || 'AsIs'"
        :options="['AsIs', 'IPIfNonMatch', 'IPOnDemand']"
        inline
        compact
        @update:model-value="(c.routing ??= {}).domainStrategy = $event"
        @commit="store.save({ markCustom: true })"
      />
    </div>

    <UiDisclosure
      v-if="client === 'singbox'"
      disclosure-key="singbox-route-options"
      title="路由全局选项 · route"
    >
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField
          label="默认域名解析器 · default_domain_resolver"
          :model-value="rt.defaultDomainResolver || ''"
          :options="defaultDomainResolverOptions"
          dropdown
          clearable
          placeholder="自动选择首个非 FakeIP 服务器"
          @update:model-value="updateRoute('defaultDomainResolver', $event)"
          @commit="store.save({ markCustom: true })"
        />
        <UiField
          label="默认出站网卡 · default_interface"
          :model-value="rt.defaultInterface"
          placeholder="留空自动检测"
          @update:model-value="updateRoute('defaultInterface', $event)"
          @typing="store.saveTyping('route.defaultInterface', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="默认网络策略 · default_network_strategy"
          :model-value="rt.defaultNetworkStrategy || ''"
          :options="[
            ['default', 'default'],
            ['fallback', 'fallback'],
            ['hybrid', 'hybrid'],
          ]"
          inline
          omit-value="default"
          @update:model-value="updateRoute('defaultNetworkStrategy', $event)"
          @commit="store.save({ markCustom: true })"
        />
      </div>
      <UiToggleRow
        label="自动检测网卡 · auto_detect_interface"
        :model-value="rt.autoDetectInterface !== false"
        @update:model-value="updateRoute('autoDetectInterface', $event); store.save({ markCustom: true })"
      />
      <UiToggleRow
        label="匹配进程 · find_process"
        :model-value="Boolean(rt.findProcess)"
        @update:model-value="updateRoute('findProcess', $event); store.save({ markCustom: true })"
      />
      <UiToggleRow
        label="覆盖 Android VPN · override_android_vpn"
        :model-value="Boolean(rt.overrideAndroidVpn)"
        @update:model-value="updateRoute('overrideAndroidVpn', $event); store.save({ markCustom: true })"
      />
    </UiDisclosure>
  </section>
</template>

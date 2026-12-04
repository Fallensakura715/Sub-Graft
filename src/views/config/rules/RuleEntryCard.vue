<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import {
  SINGBOX_ROUTE_ACTIONS,
  SINGBOX_SNIFF_PROTOCOLS,
  lines,
  ruleTypeLabel,
  ruleTypesFor,
} from "@/shared/model.js";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiField from "@/components/ui/UiField.vue";
import UiMultiSelect from "@/components/ui/UiMultiSelect.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import FormattedLabel from "@/components/ui/FormattedLabel.vue";
import RuleSourcesEditor from "@/components/subgraft/RuleSourcesEditor.vue";

const props = defineProps({
  entry: { type: Object, required: true },
  singboxOutboundOptions: { type: Array, default: () => [] },
  singboxDnsServerOptions: { type: Array, default: () => [] },
});

const store = useSubGraft();
const client = computed(() => store.state.project.client);
const c = computed(() => store.cfg.value);
const types = computed(() => ruleTypesFor(client.value));

const typeOptions = computed(() => {
  const rule = props.entry.item;
  const base =
    client.value === "singbox"
      ? [...types.value, ["all", ruleTypeLabel("all", "singbox")]]
      : types.value;
  return base.some(([t]) => t === rule.type)
    ? base
    : [[rule.type, ruleTypeLabel(rule.type, client.value)], ...base];
});

function setRuleAction(rule, nextAction) {
  rule.action = nextAction || "";
  if (rule.nativeRule && "action" in rule.nativeRule) {
    delete rule.nativeRule.action;
  }
  if (!rule.action || rule.action === "route") {
    const allowed = props.singboxOutboundOptions;
    if (!rule.policy || rule.policy === "REJECT" || !allowed.includes(rule.policy)) {
      rule.policy = c.value.final || allowed[0] || "DIRECT";
    }
  } else if (rule.action === "bypass") {
    if (rule.policy === "REJECT") rule.policy = "";
  }
  store.save({ markCustom: true });
}

function setRuleClashMode(rule, value) {
  (rule.nativeRule ??= {}).clash_mode = value;
  store.saveTyping(`rule-mode:${rule.id}`, { markCustom: true });
}
</script>

<template>
  <UiEntryCard
    kind="rules"
    :item-id="entry.item.id"
    :name="entry.displayName"
    :name-badge="entry.nameBadge"
    :type-badge="entry.typeField"
    :preview="entry.summary"
    :target-badge="entry.targetBadge"
    :disabled="!entry.enabled"
    sort-zone="rules"
    :sort-index="entry.idx"
  >
    <template #controls>
      <UiSwitch
        :model-value="entry.enabled"
        label="启用规则"
        @update:model-value="store.toggleItemEnabled('rules', entry.item, entry.idx, $event)"
      />
      <UiButton
        variant="danger"
        size="xs"
        icon-only
        title="删除"
        aria-label="删除规则"
        @click="store.deleteRule(entry.item.id)"
      >
        <UiIcon name="trash" :size="14" />
      </UiButton>
    </template>

    <!-- sing-box: type + action + action-specific controls -->
    <template v-if="client === 'singbox'">
      <div class="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
        <UiField
          label="匹配类型"
          :model-value="entry.item.type"
          :options="typeOptions"
          dropdown
          @update:model-value="entry.item.type = $event"
          @commit="store.save({ markCustom: true })"
        />
        <UiField
          label="动作 · action"
          :model-value="entry.actionValue"
          :options="SINGBOX_ROUTE_ACTIONS"
          dropdown
          clearable
          placeholder="不填（默认路由）"
          @update:model-value="setRuleAction(entry.item, $event)"
        />

        <UiField
          v-if="entry.action === 'route' || entry.action === 'bypass'"
          :label="entry.action === 'bypass' ? '绕过出站 · outbound' : '目标策略 · outbound'"
          :model-value="entry.item.policy === 'REJECT' ? '' : entry.item.policy || ''"
          :options="singboxOutboundOptions"
          dropdown
          inline
          wide
          :clearable="entry.action === 'bypass'"
          :placeholder="entry.action === 'bypass' ? '不指定（默认）' : '选择目标策略'"
          @update:model-value="entry.item.policy = $event"
          @commit="store.save({ markCustom: true })"
        />

        <UiField
          v-else-if="entry.action === 'reject'"
          label="拒绝方式 · method"
          :model-value="entry.item.rejectMethod || ''"
          :options="['default', 'drop', 'reply']"
          omit-value="default"
          inline
          compact
          @update:model-value="entry.item.rejectMethod = $event"
          @commit="store.save({ markCustom: true })"
        />

        <template v-else-if="entry.action === 'sniff'">
          <div class="flex min-w-0 flex-col gap-1.5">
            <div class="inline-flex flex-wrap items-baseline gap-x-1 text-sm leading-snug font-medium text-ink">
              <FormattedLabel text="嗅探协议 · sniffer" />
            </div>
            <UiMultiSelect
              :model-value="lines(entry.item.sniffer)"
              :options="SINGBOX_SNIFF_PROTOCOLS"
              placeholder="留空嗅探全部协议"
              aria-label="嗅探协议"
              @update:model-value="entry.item.sniffer = ($event || []).join('\n'); store.save({ markCustom: true })"
            />
          </div>
          <UiField
            label="嗅探超时 · timeout"
            :model-value="entry.item.actionTimeout"
            placeholder="例如 300ms（可选）"
            @update:model-value="entry.item.actionTimeout = $event"
            @typing="store.saveTyping(`rule-to:${entry.item.id}`, { markCustom: true })"
            @commit="store.endEditGroup()"
          />
        </template>

        <template v-else-if="entry.action === 'resolve'">
          <UiField
            label="DNS 服务器 · server"
            :model-value="entry.item.resolveServer || ''"
            :options="singboxDnsServerOptions"
            dropdown
            clearable
            placeholder="使用默认解析器"
            @update:model-value="entry.item.resolveServer = $event"
            @commit="store.save({ markCustom: true })"
          />
          <UiField
            label="解析策略 · strategy"
            :model-value="entry.item.resolveStrategy || ''"
            :options="['as_is', 'prefer_ipv4', 'prefer_ipv6', 'ipv4_only', 'ipv6_only']"
            dropdown
            clearable
            placeholder="默认 (as_is)"
            @update:model-value="entry.item.resolveStrategy = $event"
            @commit="store.save({ markCustom: true })"
          />
        </template>

        <template v-else-if="entry.action === 'route-options'">
          <UiField
            label="目标覆盖地址 · override_address"
            :model-value="entry.item.overrideAddress"
            placeholder="例如 1.1.1.1（可选）"
            @update:model-value="entry.item.overrideAddress = $event"
            @typing="store.saveTyping(`rule-oa:${entry.item.id}`, { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="目标覆盖端口 · override_port"
            :model-value="entry.item.overridePort"
            type="number"
            placeholder="例如 53（可选）"
            @update:model-value="entry.item.overridePort = $event"
            @typing="store.saveTyping(`rule-op:${entry.item.id}`, { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="网络策略 · network_strategy"
            :model-value="entry.item.networkStrategy || ''"
            :options="['default', 'fallback', 'hybrid']"
            dropdown
            clearable
            placeholder="默认 (default)"
            @update:model-value="entry.item.networkStrategy = $event"
            @commit="store.save({ markCustom: true })"
          />
          <UiField
            label="回退延迟 · fallback_delay"
            :model-value="entry.item.fallbackDelay"
            placeholder="例如 300ms（可选）"
            @update:model-value="entry.item.fallbackDelay = $event"
            @typing="store.saveTyping(`rule-fd:${entry.item.id}`, { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <UiField
            label="UDP 超时 · udp_timeout"
            :model-value="entry.item.udpTimeout"
            placeholder="例如 5m（可选）"
            @update:model-value="entry.item.udpTimeout = $event"
            @typing="store.saveTyping(`rule-ut:${entry.item.id}`, { markCustom: true })"
            @commit="store.endEditGroup()"
          />
        </template>
      </div>

      <UiField
        v-if="entry.item.type === 'ruleset'"
        label="客户端模式 · clash_mode"
        :model-value="entry.item.nativeRule?.clash_mode || ''"
        placeholder="留空匹配所有模式"
        @update:model-value="setRuleClashMode(entry.item, $event)"
        @commit="store.endEditGroup()"
      />

      <UiToggleRow
        v-if="entry.action === 'reject'"
        label="禁用自动丢弃 · no_drop"
        :model-value="Boolean(entry.item.noDrop)"
        @update:model-value="entry.item.noDrop = $event; store.save({ markCustom: true })"
      />
    </template>

    <!-- Other clients: type + policy -->
    <div v-else class="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
      <UiField
        label="匹配类型"
        :model-value="entry.item.type"
        :options="typeOptions"
        dropdown
        @update:model-value="entry.item.type = $event"
        @commit="store.save({ markCustom: true })"
      />
      <UiField
        label="目标策略"
        :model-value="entry.item.policy"
        :options="store.policies()"
        dropdown
        @update:model-value="entry.item.policy = $event"
        @commit="store.save({ markCustom: true })"
      />
    </div>

    <template v-if="entry.item.type === 'ruleset'">
      <RuleSourcesEditor :rule="entry.item" />
      <UiToggleRow
        v-if="['clash', 'shadowrocket'].includes(client)"
        label="不解析 IP · no-resolve"
        :model-value="Boolean(entry.item.noResolve)"
        @update:model-value="entry.item.noResolve = $event; store.save({ markCustom: true })"
      />
    </template>

    <p v-else-if="entry.item.type === 'all'" class="text-xs text-muted">
      不限定匹配条件，对所有经过此位置的流量执行选定动作（常用于 sniff / resolve）。
    </p>

    <UiField
      v-else-if="entry.item.type !== 'native'"
      :label="client === 'singbox' && entry.item.type === 'clash_mode' ? '客户端模式 · clash_mode' : '匹配值（每行一个）'"
      :model-value="entry.item.values"
      :area="client !== 'singbox' || entry.item.type !== 'clash_mode'"
      auto-grow
      mono
      :rows="2"
      wide
      @update:model-value="entry.item.values = $event"
      @typing="store.saveTyping(`rule-val:${entry.item.id}`, { markCustom: true })"
      @commit="store.endEditGroup()"
    />
  </UiEntryCard>
</template>

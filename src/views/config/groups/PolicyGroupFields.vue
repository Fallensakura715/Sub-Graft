<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { groupIncludedSubscriptions } from "@/shared/model.js";
import { matchGroupNodes } from "@/shared/compiler.js";
import UiField from "@/components/ui/UiField.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiDisclosure from "@/components/ui/UiDisclosure.vue";
import GroupSubscriptionsEditor from "@/components/subgraft/GroupSubscriptionsEditor.vue";
import PolicyMembersEditor from "@/components/subgraft/PolicyMembersEditor.vue";

const props = defineProps({
  item: { type: Object, required: true },
  index: { type: Number, required: true },
});

const store = useSubGraft();
const { t } = useI18n();
const client = computed(() => store.state.project.client);
const c = computed(() => store.cfg.value);

const strategyOptions = computed(() => [
  ["consistent-hashing", t("consistent-hashing", "Consistent Hashing")],
  ["round-robin", t("round-robin", "Round Robin")],
  ["sticky-sessions", t("sticky-sessions", "Sticky Sessions")],
]);

const defaultMemberOptions = computed(() => {
  if (client.value !== "singbox" || props.item.type !== "select") return [];
  const g = props.item;
  const selfName = String(g.name || "").trim();
  const seen = new Set();
  const out = [];
  const push = (val) => {
    const name = String(val || "").trim();
    if (!name || name === "REJECT" || name === selfName || seen.has(name)) return;
    seen.add(name);
    out.push(name);
  };
  for (const m of g.members || []) push(m);
  if (groupIncludedSubscriptions(g).length > 0) {
    try {
      for (const name of matchGroupNodes(g, c.value.nodes || [])) push(name);
    } catch {
      for (const n of c.value.nodes || []) push(n?.name || n?.tag);
    }
  }
  if (g.defaultMember) push(g.defaultMember);
  return out;
});

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getMeta(key) {
  const re = new RegExp("^" + escapeRegExp(key) + "\\s*=\\s*(.*)$", "i");
  const entry = (props.item.sourceMeta || []).find((item) => re.test(item));
  return entry ? entry.replace(re, "$1").trim() : "";
}

function setMeta(key, value) {
  const list = [...(props.item.sourceMeta || [])];
  const re = new RegExp("^" + escapeRegExp(key) + "\\s*=", "i");
  const idx = list.findIndex((item) => re.test(item));
  const trimmed = String(value ?? "").trim();
  if (!trimmed) {
    if (idx >= 0) list.splice(idx, 1);
  } else if (idx >= 0) {
    list[idx] = key + "=" + trimmed;
  } else {
    list.push(key + "=" + trimmed);
  }
  props.item.sourceMeta = list;
}
</script>

<template>
  <!-- Subscription node sources + regex filters -->
  <GroupSubscriptionsEditor :group="item" :group-index="index" />

  <!-- Draggable member tags + searchable picker + text mode toggle -->
  <PolicyMembersEditor :group="item" :group-index="index" />

  <div v-if="item.type !== 'select'" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <UiField
      v-if="client !== 'quantumultx'"
      :label="t('测速 URL', 'Test URL')"
      :model-value="item.url"
      @update:model-value="item.url = $event"
      @typing="store.saveTyping(`group-url:${item.id}`, { markCustom: true })"
      @commit="store.endEditGroup()"
    />
    <UiField
      :label="client === 'singbox' ? t('测速间隔（秒或时长）', 'Test Interval (seconds or duration)') : t('测速间隔（秒）', 'Test Interval (s)')"
      :model-value="item.interval"
      @update:model-value="item.interval = $event"
      @typing="store.saveTyping(`group-int:${item.id}`, { markCustom: true })"
      @commit="store.endEditGroup()"
    />
  </div>

  <!-- Clash extras -->
  <template v-if="client === 'clash'">
    <UiField
      v-if="item.type === 'load-balance'"
      :label="t('负载均衡策略 · strategy', 'Load Balance Strategy')"
      :model-value="item.strategy || 'consistent-hashing'"
      :options="strategyOptions"
      inline
      compact
      @update:model-value="item.strategy = $event"
      @commit="store.save({ markCustom: true })"
    />
    <UiDisclosure :disclosure-key="`group-more-${item.id}`" :title="t('更多策略组参数', 'More Group Settings')">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField
          v-if="item.type === 'url-test'"
          :label="t('延迟容差（ms）· tolerance', 'Latency Tolerance (ms)')"
          :model-value="item.tolerance"
          type="number"
          placeholder="150"
          @update:model-value="item.tolerance = $event"
          @typing="store.saveTyping(`group-tol:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          v-if="item.type !== 'select'"
          :label="t('测速超时（ms）· timeout', 'Test Timeout (ms)')"
          :model-value="item.timeout"
          type="number"
          placeholder="5000"
          @update:model-value="item.timeout = $event"
          @typing="store.saveTyping(`group-to:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          :label="t('策略组图标 · icon', 'Group Icon URL')"
          :model-value="item.icon"
          wide
          :placeholder="t('https://...（可选）', 'https://... (optional)')"
          @update:model-value="item.icon = $event"
          @typing="store.saveTyping(`group-icon:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          :label="t('引用远程代理集 · use（每行一个）', 'Remote Proxy Providers (one per line)')"
          :model-value="item.use"
          area
          auto-grow
          :rows="2"
          wide
          :placeholder="t('填写额外自定义 proxy-providers 名称（已选订阅会自动引用）', 'Extra custom provider names (selected subscriptions are referenced automatically)')"
          @update:model-value="item.use = $event"
          @typing="store.saveTyping(`group-use:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </div>
      <UiToggleRow
        v-if="item.type !== 'select'"
        :label="t('惰性测速 · lazy', 'Lazy Testing')"
        :model-value="item.lazy !== false"
        @update:model-value="item.lazy = $event; store.save({ markCustom: true })"
      />
      <UiToggleRow
        :label="t('面板隐藏 · hidden', 'Hide from Panel')"
        :model-value="Boolean(item.hidden)"
        @update:model-value="item.hidden = $event; store.save({ markCustom: true })"
      />
      <UiToggleRow
        :label="t('禁用 UDP · disable-udp', 'Disable UDP')"
        :model-value="Boolean(item.disableUdp)"
        @update:model-value="item.disableUdp = $event; store.save({ markCustom: true })"
      />
    </UiDisclosure>
  </template>

  <!-- sing-box selector / urltest extras -->
  <UiDisclosure
    v-else-if="client === 'singbox'"
    :disclosure-key="`group-more-${item.id}`"
    :title="t('更多出站组参数', 'More Outbound Group Settings')"
  >
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <UiField
        v-if="item.type === 'select'"
        :label="t('默认选中成员 · default', 'Default Member')"
        :model-value="item.defaultMember || ''"
        :options="defaultMemberOptions"
        dropdown
        clearable
        inline
        wide
        :placeholder="t('默认首个成员', 'First member by default')"
        @update:model-value="item.defaultMember = $event"
        @commit="store.save({ markCustom: true })"
      />
      <template v-else>
        <UiField
          :label="t('延迟容差（ms）· tolerance', 'Latency Tolerance (ms)')"
          :model-value="item.tolerance"
          type="number"
          placeholder="50"
          @update:model-value="item.tolerance = $event"
          @typing="store.saveTyping(`group-tol:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          :label="t('空闲超时 · idle_timeout', 'Idle Timeout')"
          :model-value="item.idleTimeout"
          placeholder="30m"
          @update:model-value="item.idleTimeout = $event"
          @typing="store.saveTyping(`group-idle:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </template>
    </div>
    <UiToggleRow
      :label="t('切换时断开已有连接 · interrupt_exist_connections', 'Interrupt Existing Connections on Switch')"
      :model-value="Boolean(item.interruptExistConnections)"
      @update:model-value="item.interruptExistConnections = $event; store.save({ markCustom: true })"
    />
  </UiDisclosure>

  <!-- iOS extras -->
  <UiDisclosure
    v-else-if="['loon', 'shadowrocket', 'quantumultx'].includes(client)"
    :disclosure-key="`group-more-${item.id}`"
    :title="t('更多策略组参数', 'More Group Settings')"
  >
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <UiField
        v-if="item.type === 'url-test'"
        :label="t('延迟容差（ms）· tolerance', 'Latency Tolerance (ms)')"
        :model-value="item.tolerance"
        type="number"
        placeholder="100"
        @update:model-value="item.tolerance = $event"
        @typing="store.saveTyping(`group-tol:${item.id}`, { markCustom: true })"
        @commit="store.endEditGroup()"
      />
      <UiField
        v-if="client === 'loon'"
        :label="t('远程过滤器名称 · Remote Filter', 'Remote Filter Name')"
        :model-value="item.filterTag"
        :placeholder="t('留空自动生成', 'Auto-generated if empty')"
        @update:model-value="item.filterTag = $event"
        @typing="store.saveTyping(`group-ftag:${item.id}`, { markCustom: true })"
        @commit="store.endEditGroup()"
      />
      <template v-if="client === 'shadowrocket'">
        <UiField
          v-if="item.type !== 'select'"
          :label="t('测速超时（秒）· timeout', 'Test Timeout (s)')"
          :model-value="getMeta('timeout')"
          type="number"
          placeholder="3"
          @update:model-value="setMeta('timeout', $event)"
          @typing="store.saveTyping(`group-srto:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          v-if="item.type === 'select'"
          :label="t('默认选中索引 · select', 'Default Selected Index')"
          :model-value="getMeta('select')"
          type="number"
          placeholder="0"
          @update:model-value="setMeta('select', $event)"
          @typing="store.saveTyping(`group-srsel:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </template>
      <UiField
        :label="t('策略组图标 · img-url', 'Group Icon URL')"
        :model-value="getMeta('img-url')"
        wide
        :placeholder="t('https://...（可选）', 'https://... (optional)')"
        @update:model-value="setMeta('img-url', $event)"
        @typing="store.saveTyping(`group-img:${item.id}`, { markCustom: true })"
        @commit="store.endEditGroup()"
      />
    </div>
  </UiDisclosure>
</template>

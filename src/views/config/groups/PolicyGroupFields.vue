<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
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
const client = computed(() => store.state.project.client);
const c = computed(() => store.cfg.value);

const defaultMemberOptions = computed(() => {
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
  for (const p of store.policies({ excludeReject: true })) push(p);
  const includesNodes = Array.isArray(g.includeSubscriptions)
    ? g.includeSubscriptions.length > 0
    : Boolean(g.includeNodes);
  if (includesNodes) {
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
      label="测速 URL"
      :model-value="item.url"
      @update:model-value="item.url = $event"
      @typing="store.saveTyping(`group-url:${item.id}`, { markCustom: true })"
      @commit="store.endEditGroup()"
    />
    <UiField
      :label="client === 'singbox' ? '测速间隔（秒或时长）' : '测速间隔（秒）'"
      :model-value="item.interval"
      @update:model-value="item.interval = $event"
      @typing="store.saveTyping(`group-int:${item.id}`, { markCustom: true })"
      @commit="store.endEditGroup()"
    />
  </div>

  <!-- Mihomo extras -->
  <template v-if="client === 'mihomo'">
    <UiField
      v-if="item.type === 'load-balance'"
      label="负载均衡策略 · strategy"
      :model-value="item.strategy || 'consistent-hashing'"
      :options="['consistent-hashing', 'round-robin', 'sticky-sessions']"
      inline
      compact
      @update:model-value="item.strategy = $event"
      @commit="store.save({ markCustom: true })"
    />
    <UiDisclosure :disclosure-key="`group-more-${item.id}`" title="更多策略组参数">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField
          v-if="item.type === 'url-test'"
          label="延迟容差（ms）· tolerance"
          :model-value="item.tolerance"
          type="number"
          placeholder="150"
          @update:model-value="item.tolerance = $event"
          @typing="store.saveTyping(`group-tol:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          v-if="item.type !== 'select'"
          label="测速超时（ms）· timeout"
          :model-value="item.timeout"
          type="number"
          placeholder="5000"
          @update:model-value="item.timeout = $event"
          @typing="store.saveTyping(`group-to:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="策略组图标 · icon"
          :model-value="item.icon"
          wide
          placeholder="https://...（可选）"
          @update:model-value="item.icon = $event"
          @typing="store.saveTyping(`group-icon:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="引用远程代理集 · use（每行一个）"
          :model-value="item.use"
          area
          auto-grow
          :rows="2"
          wide
          placeholder="填写额外自定义 proxy-providers 名称（已选订阅会自动引用）"
          @update:model-value="item.use = $event"
          @typing="store.saveTyping(`group-use:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </div>
      <UiToggleRow
        v-if="item.type !== 'select'"
        label="惰性测速 · lazy"
        :model-value="item.lazy !== false"
        @update:model-value="item.lazy = $event; store.save({ markCustom: true })"
      />
      <UiToggleRow
        label="面板隐藏 · hidden"
        :model-value="Boolean(item.hidden)"
        @update:model-value="item.hidden = $event; store.save({ markCustom: true })"
      />
      <UiToggleRow
        label="禁用 UDP · disable-udp"
        :model-value="Boolean(item.disableUdp)"
        @update:model-value="item.disableUdp = $event; store.save({ markCustom: true })"
      />
    </UiDisclosure>
  </template>

  <!-- sing-box selector / urltest extras -->
  <UiDisclosure
    v-else-if="client === 'singbox'"
    :disclosure-key="`group-more-${item.id}`"
    title="更多出站组参数"
  >
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <UiField
        v-if="item.type === 'select'"
        label="默认选中成员 · default"
        :model-value="item.defaultMember || ''"
        :options="defaultMemberOptions"
        dropdown
        clearable
        inline
        wide
        placeholder="默认首个成员"
        @update:model-value="item.defaultMember = $event"
        @commit="store.save({ markCustom: true })"
      />
      <template v-else>
        <UiField
          label="延迟容差（ms）· tolerance"
          :model-value="item.tolerance"
          type="number"
          placeholder="50"
          @update:model-value="item.tolerance = $event"
          @typing="store.saveTyping(`group-tol:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="空闲超时 · idle_timeout"
          :model-value="item.idleTimeout"
          placeholder="30m"
          @update:model-value="item.idleTimeout = $event"
          @typing="store.saveTyping(`group-idle:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </template>
    </div>
    <UiToggleRow
      label="切换时断开已有连接 · interrupt_exist_connections"
      :model-value="Boolean(item.interruptExistConnections)"
      @update:model-value="item.interruptExistConnections = $event; store.save({ markCustom: true })"
    />
  </UiDisclosure>

  <!-- iOS extras -->
  <UiDisclosure
    v-else-if="['loon', 'shadowrocket', 'quantumultx'].includes(client)"
    :disclosure-key="`group-more-${item.id}`"
    title="更多策略组参数"
  >
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <UiField
        v-if="item.type === 'url-test'"
        label="延迟容差（ms）· tolerance"
        :model-value="item.tolerance"
        type="number"
        placeholder="100"
        @update:model-value="item.tolerance = $event"
        @typing="store.saveTyping(`group-tol:${item.id}`, { markCustom: true })"
        @commit="store.endEditGroup()"
      />
      <UiField
        v-if="client === 'loon'"
        label="远程过滤器名称 · Remote Filter"
        :model-value="item.filterTag"
        placeholder="留空自动生成"
        @update:model-value="item.filterTag = $event"
        @typing="store.saveTyping(`group-ftag:${item.id}`, { markCustom: true })"
        @commit="store.endEditGroup()"
      />
      <template v-if="client === 'shadowrocket'">
        <UiField
          label="测速超时（秒）· timeout"
          :model-value="getMeta('timeout')"
          type="number"
          placeholder="3"
          @update:model-value="setMeta('timeout', $event)"
          @typing="store.saveTyping(`group-srto:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="默认选中索引 · select"
          :model-value="getMeta('select')"
          type="number"
          placeholder="0"
          @update:model-value="setMeta('select', $event)"
          @typing="store.saveTyping(`group-srsel:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </template>
      <UiField
        label="策略组图标 · img-url"
        :model-value="getMeta('img-url')"
        wide
        placeholder="https://...（可选）"
        @update:model-value="setMeta('img-url', $event)"
        @typing="store.saveTyping(`group-img:${item.id}`, { markCustom: true })"
        @commit="store.endEditGroup()"
      />
    </div>
  </UiDisclosure>
</template>

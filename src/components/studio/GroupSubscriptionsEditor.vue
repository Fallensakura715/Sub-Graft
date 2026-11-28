<script setup>
import { computed, ref, useId } from "vue";
import { useStudio } from "@/stores";
import {
  SUBSCRIPTION_ALL_ID,
  SUBSCRIPTION_MANUAL_ID,
} from "@/shared/model.js";
import UiButton from "@/components/ui/UiButton.vue";
import UiDropdown from "@/components/ui/UiDropdown.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiField from "@/components/ui/UiField.vue";
import UiIcon from "@/components/ui/UiIcon.vue";

const props = defineProps({
  group: { type: Object, required: true },
  groupIndex: { type: Number, required: true },
});

const store = useStudio();
const search = ref("");
const searchId = useId();

const client = computed(() => store.state.project.client);
const groupKey = computed(() => String(props.group.id ?? props.groupIndex));
const subscriptions = computed(() => store.state.project.subscriptions || []);

const selectedSubs = computed(() =>
  Array.isArray(props.group.includeSubscriptions)
    ? props.group.includeSubscriptions
    : props.group.includeNodes
      ? [SUBSCRIPTION_ALL_ID]
      : [],
);

const selectedSet = computed(() => new Set(selectedSubs.value));

const subById = computed(
  () => new Map(subscriptions.value.map((s) => [s.id, s])),
);

const manualNodeCount = computed(() => {
  const nodes = store.cfg.value.nodes || [];
  if (!nodes.length) return 0;
  const subIds = new Set(subscriptions.value.map((s) => s.id));
  const hasTagged = nodes.some((n) => n && (n._subId || n.subId));
  if (hasTagged) {
    return nodes.filter((n) => {
      const sid = n?._subId || n?.subId;
      return !sid || sid === SUBSCRIPTION_MANUAL_ID || !subIds.has(sid);
    }).length;
  }
  const subNodeNames = new Set();
  for (const s of subscriptions.value) {
    for (const n of s.nodesByClient?.[client.value] || []) {
      const name = String(n?.name || n?.tag || "").trim();
      if (name) subNodeNames.add(name);
    }
  }
  return nodes.filter((n) => {
    const name = String(n?.name || n?.tag || "").trim();
    return name && !subNodeNames.has(name);
  }).length;
});

const showManualOption = computed(
  () =>
    manualNodeCount.value > 0 || selectedSet.value.has(SUBSCRIPTION_MANUAL_ID),
);

const totalNodeCount = computed(() => (store.cfg.value.nodes || []).length);

const query = computed(() => search.value.trim().toLowerCase());

const showAllOption = computed(
  () => !query.value || "全部订阅".includes(query.value) || "all".includes(query.value),
);

const filteredSubscriptions = computed(() =>
  subscriptions.value.filter(
    (s) =>
      !query.value ||
      String(s.name || "")
        .toLowerCase()
        .includes(query.value),
  ),
);

const filteredManual = computed(
  () =>
    showManualOption.value &&
    (!query.value ||
      "手动导入节点".includes(query.value) ||
      "manual".includes(query.value)),
);

function subNodeCount(s) {
  const count =
    s.nodeCounts?.[client.value] ?? s.nodesByClient?.[client.value]?.length;
  return typeof count === "number" ? count : null;
}

function isValidSub(id) {
  return (
    id === SUBSCRIPTION_ALL_ID ||
    id === SUBSCRIPTION_MANUAL_ID ||
    subById.value.has(id)
  );
}

function subLabel(id) {
  if (id === SUBSCRIPTION_ALL_ID) return "全部订阅";
  if (id === SUBSCRIPTION_MANUAL_ID) return "手动导入节点";
  const found = subById.value.get(id);
  return found ? String(found.name || "").trim() || "未命名订阅" : "已删除订阅";
}

function subChipCount(id) {
  if (id === SUBSCRIPTION_ALL_ID)
    return totalNodeCount.value ? `${totalNodeCount.value}` : "";
  if (id === SUBSCRIPTION_MANUAL_ID)
    return manualNodeCount.value ? `${manualNodeCount.value}` : "";
  const found = subById.value.get(id);
  if (!found) return "";
  const count = subNodeCount(found);
  return count !== null ? `${count}` : "";
}

function setSelected(next) {
  props.group.includeSubscriptions = next;
  props.group.includeNodes = next.length > 0;
  store.save({ markCustom: true });
}

function toggleAll() {
  if (selectedSet.value.has(SUBSCRIPTION_ALL_ID)) {
    setSelected([]);
  } else {
    setSelected([SUBSCRIPTION_ALL_ID]);
  }
}

function toggleSub(id) {
  const withoutAll = selectedSubs.value.filter(
    (item) => item !== SUBSCRIPTION_ALL_ID,
  );
  const idx = withoutAll.indexOf(id);
  if (idx >= 0) withoutAll.splice(idx, 1);
  else withoutAll.push(id);
  setSelected(withoutAll);
}

function removeSub(id) {
  setSelected(selectedSubs.value.filter((item) => item !== id));
}
</script>

<template>
  <div class="flex min-w-0 flex-col gap-2">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="inline-flex items-center gap-1.5 text-sm font-medium text-ink">
        <span>订阅节点来源</span>
        <span
          v-if="selectedSubs.length"
          class="rounded-sm bg-badge-bg px-1.5 py-0.5 text-xs leading-none font-semibold text-badge-ink tabular-nums"
        >
          {{ selectedSet.has(SUBSCRIPTION_ALL_ID) ? "全部" : selectedSubs.length }}
        </span>
      </div>

      <div class="flex flex-none items-center gap-1.5">
        <UiDropdown align="right" :min-width="260">
          <template #trigger="{ toggle, open }">
            <UiButton
              variant="default"
              size="xs"
              :aria-expanded="open"
              @click="toggle"
            >
              <UiIcon name="plus" :size="13" />
              <span>选择订阅</span>
              <UiIcon
                name="chevron"
                :size="11"
                :class="[
                  'text-muted transition-transform duration-200 ease-studio',
                  open ? 'rotate-180' : '',
                ]"
              />
            </UiButton>
          </template>

          <template #menu>
            <div class="p-1 pb-1.5">
              <input
                :id="searchId"
                :name="searchId"
                v-model="search"
                type="text"
                placeholder="搜索订阅来源…"
                aria-label="搜索订阅来源"
                class="studio-input min-h-8 text-xs"
              />
            </div>

            <div class="max-h-64 space-y-1 overflow-y-auto">
              <!-- All subscriptions shortcut -->
              <template v-if="showAllOption">
                <div class="studio-menu-heading">快捷范围</div>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  :aria-checked="selectedSet.has(SUBSCRIPTION_ALL_ID)"
                  :class="[
                    'studio-menu-item',
                    selectedSet.has(SUBSCRIPTION_ALL_ID)
                      ? 'bg-accent-soft font-semibold text-accent'
                      : '',
                  ]"
                  @click="toggleAll"
                >
                  <span class="flex min-w-0 flex-1 items-center justify-between gap-2">
                    <span class="truncate">全部订阅</span>
                    <small
                      v-if="totalNodeCount"
                      class="flex-none text-xs font-normal text-muted tabular-nums"
                    >
                      {{ totalNodeCount }} 节点
                    </small>
                  </span>
                  <UiIcon
                    v-if="selectedSet.has(SUBSCRIPTION_ALL_ID)"
                    name="check"
                    :size="14"
                    class="shrink-0 text-accent"
                  />
                </button>
              </template>

              <!-- Individual subscriptions -->
              <template v-if="filteredSubscriptions.length">
                <div class="studio-menu-heading">
                  已配置订阅（{{ subscriptions.length }}）
                </div>
                <button
                  v-for="s in filteredSubscriptions"
                  :key="s.id"
                  type="button"
                  role="menuitemcheckbox"
                  :aria-checked="selectedSet.has(s.id)"
                  :class="[
                    'studio-menu-item',
                    selectedSet.has(s.id)
                      ? 'bg-accent-soft font-semibold text-accent'
                      : '',
                  ]"
                  @click="toggleSub(s.id)"
                >
                  <span class="flex min-w-0 flex-1 items-center justify-between gap-2">
                    <span class="truncate">{{ s.name || "未命名订阅" }}</span>
                    <small
                      v-if="subNodeCount(s) !== null"
                      class="flex-none text-xs font-normal text-muted tabular-nums"
                    >
                      {{ subNodeCount(s) }} 节点
                    </small>
                  </span>
                  <UiIcon
                    v-if="selectedSet.has(s.id)"
                    name="check"
                    :size="14"
                    class="shrink-0 text-accent"
                  />
                </button>
              </template>

              <!-- Manual imported nodes -->
              <template v-if="filteredManual">
                <div class="studio-menu-heading">本地导入</div>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  :aria-checked="selectedSet.has(SUBSCRIPTION_MANUAL_ID)"
                  :class="[
                    'studio-menu-item',
                    selectedSet.has(SUBSCRIPTION_MANUAL_ID)
                      ? 'bg-accent-soft font-semibold text-accent'
                      : '',
                  ]"
                  @click="toggleSub(SUBSCRIPTION_MANUAL_ID)"
                >
                  <span class="flex min-w-0 flex-1 items-center justify-between gap-2">
                    <span class="truncate">手动导入节点</span>
                    <small
                      v-if="manualNodeCount"
                      class="flex-none text-xs font-normal text-muted tabular-nums"
                    >
                      {{ manualNodeCount }} 节点
                    </small>
                  </span>
                  <UiIcon
                    v-if="selectedSet.has(SUBSCRIPTION_MANUAL_ID)"
                    name="check"
                    :size="14"
                    class="shrink-0 text-accent"
                  />
                </button>
              </template>

              <p
                v-if="!showAllOption && !filteredSubscriptions.length && !filteredManual"
                class="px-2.5 py-3 text-center text-xs text-muted"
              >
                没有匹配的订阅来源
              </p>
              <p
                v-else-if="!subscriptions.length && !showManualOption"
                class="px-2.5 py-2 text-xs text-muted"
              >
                尚未添加订阅链接；选择「全部订阅」后，新增订阅节点将自动加入此策略组。
              </p>
            </div>
          </template>
        </UiDropdown>
      </div>
    </div>

    <!-- Selected subscription chips -->
    <UiEntryList v-if="selectedSubs.length" class="flex flex-wrap gap-1.5">
      <span
        v-for="id in selectedSubs"
        :key="id"
        :title="isValidSub(id) ? subLabel(id) : '该订阅已被删除，建议移除'"
        :class="[
          'inline-flex min-h-7 max-w-full items-center gap-1 rounded-md border py-0.5 pr-1 pl-2.5 text-xs font-medium select-none transition-colors duration-150 ease-studio',
          isValidSub(id)
            ? 'border-line/85 bg-canvas/75 text-ink-strong hover:border-line-control dark:bg-control/80'
            : 'border-danger/30 bg-danger-soft text-danger',
        ]"
      >
        <span class="truncate">{{ subLabel(id) }}</span>
        <span
          v-if="subChipCount(id)"
          class="flex-none rounded-sm bg-surface/80 px-1 py-0.25 font-mono text-[11px] leading-none text-muted tabular-nums"
        >
          {{ subChipCount(id) }}
        </span>
        <button
          type="button"
          :aria-label="`移除订阅来源 ${subLabel(id)}`"
          class="inline-flex size-5 flex-none items-center justify-center rounded-sm text-muted transition-colors duration-150 ease-studio hover:bg-danger-soft hover:text-danger"
          @click="removeSub(id)"
        >
          <UiIcon name="close" :size="12" />
        </button>
      </span>
    </UiEntryList>
    <p v-else class="text-xs text-muted">
      不引入订阅节点；点击右侧「选择订阅」按订阅筛选节点。
    </p>

    <!-- Node regex filters (compiled natively by Mihomo, applied by compiler for sing-box / iOS) -->
    <div class="grid grid-cols-1 gap-x-3 gap-y-2 pt-0.5 sm:grid-cols-2">
      <UiField
        label="节点筛选正则 · filter"
        :model-value="group.filter"
        placeholder="例如 (?i)香港|HK，留空不过滤"
        @update:model-value="group.filter = $event"
        @typing="store.saveTyping(`group-f:${groupKey}`, { markCustom: true })"
        @commit="store.endEditGroup()"
      />
      <UiField
        label="排除节点正则 · exclude-filter"
        :model-value="group.excludeFilter"
        placeholder="例如 过期|剩余流量，留空不排除"
        @update:model-value="group.excludeFilter = $event"
        @typing="store.saveTyping(`group-ef:${groupKey}`, { markCustom: true })"
        @commit="store.endEditGroup()"
      />
    </div>
  </div>
</template>

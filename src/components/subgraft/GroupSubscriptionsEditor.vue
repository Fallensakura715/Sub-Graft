<script setup>
import { computed, ref, useId } from "vue";
import { useSubGraft } from "@/stores";
import { subscriptionNodes } from "@/stores/subgraft/subscriptions.js";
import {
  SUBSCRIPTION_ALL_ID,
  SUBSCRIPTION_MANUAL_ID,
} from "@/shared/model.js";
import UiButton from "@/components/ui/UiButton.vue";
import UiDropdown from "@/components/ui/UiDropdown.vue";
import UiField from "@/components/ui/UiField.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiTagListEditor from "@/components/ui/UiTagListEditor.vue";

const props = defineProps({
  group: { type: Object, required: true },
  groupIndex: { type: Number, required: true },
});

const store = useSubGraft();
const search = ref("");
const searchId = useId();

const client = computed(() => store.state.project.client);
const groupKey = computed(() => String(props.group.id ?? props.groupIndex));
const sortZone = computed(() => `group-subscriptions:${groupKey.value}`);
const subscriptions = computed(() => store.state.project.subscriptions || []);

const selectedSubs = computed(() =>
  Array.isArray(props.group.includeSubscriptions)
    ? props.group.includeSubscriptions
    : props.group.includeNodes
      ? [SUBSCRIPTION_ALL_ID]
      : [],
);

const selectedSet = computed(() => new Set(selectedSubs.value));
const isAllSelected = computed(() => selectedSet.value.has(SUBSCRIPTION_ALL_ID));

const subById = computed(
  () => new Map(subscriptions.value.map((s) => [s.id, s])),
);

function nodeSubIds(n) {
  if (!n || typeof n !== "object") return [];
  if (Array.isArray(n._subIds) && n._subIds.length) return n._subIds;
  const legacy = n._subId || n.subId;
  return legacy ? [legacy] : [];
}

const manualNodeCount = computed(() => {
  const nodes = store.cfg.value.nodes || [];
  if (!nodes.length) return 0;
  const subIds = new Set(subscriptions.value.map((s) => s.id));
  const hasTagged = nodes.some(
    (n) =>
      n &&
      (Array.isArray(n._subIds)
        ? n._subIds.length > 0
        : Boolean(n._subId || n.subId)),
  );
  if (hasTagged) {
    return nodes.filter((n) => {
      const ids = nodeSubIds(n);
      return (
        !ids.length ||
        ids.includes(SUBSCRIPTION_MANUAL_ID) ||
        ids.every((sid) => !subIds.has(sid))
      );
    }).length;
  }
  const subNodeNames = new Set();
  for (const s of subscriptions.value) {
    for (const n of subscriptionNodes(s, client.value) || []) {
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

const totalNodeCount = computed(() => {
  const nodes = store.cfg.value.nodes || [];
  let extra = 0;
  for (const s of subscriptions.value) {
    if (Array.isArray(subscriptionNodes(s, client.value))) continue;
    const hasInNodes = nodes.some((n) => nodeSubIds(n).includes(s.id));
    if (!hasInNodes && typeof s.nodeCounts?.[client.value] === "number") {
      extra += s.nodeCounts[client.value];
    }
  }
  return nodes.length + extra;
});

const query = computed(() => search.value.trim().toLowerCase());

const showAllOption = computed(
  () =>
    !query.value ||
    "全部节点".includes(query.value) ||
    "全部订阅".includes(query.value) ||
    "all".includes(query.value),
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
    s.nodeCounts?.[client.value] ?? subscriptionNodes(s, client.value)?.length;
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
  if (id === SUBSCRIPTION_ALL_ID) return "全部节点";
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

const textOptions = computed(() => {
  const ids = new Set([
    SUBSCRIPTION_ALL_ID,
    SUBSCRIPTION_MANUAL_ID,
    ...subscriptions.value.map((sub) => sub.id),
    ...selectedSubs.value,
  ]);
  const labels = [...ids].map((id) => [id, subLabel(id).replace(/[\t\r\n]+/g, " ")]);
  const counts = new Map();
  for (const [, label] of labels) counts.set(label, (counts.get(label) || 0) + 1);
  return new Map(labels.map(([id, label]) => [
    id, counts.get(label) > 1 ? `${label}\t${id}` : label,
  ]));
});
const subscriptionText = computed(() =>
  selectedSubs.value.map((id) => textOptions.value.get(id)).join("\n"),
);
const subscriptionItems = computed(() => selectedSubs.value.map((id) => ({
  key: id,
  label: subLabel(id),
  detail: subChipCount(id),
  invalid: !isValidSub(id),
  title:
    id === SUBSCRIPTION_ALL_ID
      ? "包含全部订阅与手动导入节点（新增节点将自动加入）"
      : isValidSub(id)
        ? ""
        : "该订阅已被删除，建议移除",
})));

function parseText(value) {
  const idsByLabel = new Map([...textOptions.value].map(([id, label]) => [label, id]));
  if (!idsByLabel.has("全部订阅")) idsByLabel.set("全部订阅", SUBSCRIPTION_ALL_ID);
  const ids = new Set();
  for (const [index, raw] of value.split(/\r?\n/).entries()) {
    const label = raw.trim();
    if (!label) continue;
    const id = idsByLabel.get(label);
    if (!id) throw Error(`第 ${index + 1} 行没有匹配的节点来源。`);
    ids.add(id);
  }
  if (ids.has(SUBSCRIPTION_ALL_ID) && ids.size > 1) {
    throw Error("选择「全部节点」时，请只保留这一行。");
  }
  return [...ids];
}

function setSelected(next, typing = false) {
  const previous = selectedSubs.value;
  if (next.length === previous.length && next.every((id, i) => id === previous[i])) return;
  props.group.includeSubscriptions = next;
  props.group.includeNodes = next.length > 0;
  if (typing) store.saveTyping(sortZone.value, { markCustom: true });
  else store.save({ markCustom: true });
}

function allConcreteSubIds() {
  const ids = subscriptions.value.map((s) => s.id);
  if (showManualOption.value) ids.push(SUBSCRIPTION_MANUAL_ID);
  return ids;
}

function toggleAll() {
  if (isAllSelected.value) {
    setSelected([]);
  } else {
    setSelected([SUBSCRIPTION_ALL_ID]);
  }
}

function toggleSub(id) {
  if (isAllSelected.value) {
    setSelected(allConcreteSubIds().filter((item) => item !== id));
    return;
  }
  const next = [...selectedSubs.value];
  const idx = next.indexOf(id);
  if (idx >= 0) next.splice(idx, 1);
  else next.push(id);
  setSelected(next);
}

function removeSub(id) {
  setSelected(selectedSubs.value.filter((item) => item !== id));
}

function editFilter(key, value) {
  props.group[key] = value;
  store.saveTyping(`${sortZone.value}:${key}`, { markCustom: true });
}
</script>

<template>
  <UiTagListEditor
    label="节点来源"
    :items="subscriptionItems"
    :sort-zone="sortZone"
    :count-label="isAllSelected ? '全部' : ''"
    empty-label="选择订阅或手动导入节点作为筛选来源。"
    :text="subscriptionText"
    text-hint="每行一个节点来源。同名时保留名称后的 ID。"
    :parse-text="parseText"
    @edit="setSelected($event, true)"
    @commit="store.endEditGroup()"
    @remove="removeSub(selectedSubs[$event])"
  >
    <template #actions>
        <UiDropdown align="right" :min-width="260">
          <template #trigger="{ toggle, open }">
            <UiButton
              variant="soft-primary"
              size="xs"
              :aria-expanded="open"
              @click="toggle"
            >
              <UiIcon name="plus" :size="13" />
              <span>选择来源</span>
              <UiIcon
                name="chevron"
                :size="11"
                :class="[
                  'opacity-75 transition-transform duration-200 ease-subgraft',
                  open ? 'rotate-180' : '',
                ]"
              />
            </UiButton>
          </template>

          <template #menu>
            <div class="sticky -top-1.5 z-10 -mx-1.5 -mt-1.5 mb-1 border-b border-line-subtle bg-popover px-2 pt-2 pb-1.5">
              <input
                :id="searchId"
                :name="searchId"
                v-model="search"
                type="text"
                placeholder="搜索节点来源…"
                aria-label="搜索节点来源"
                class="subgraft-input min-h-8 text-xs"
              />
            </div>
            <div class="space-y-0.5">
              <!-- All nodes shortcut -->
              <template v-if="showAllOption">
                <div class="subgraft-menu-heading">快捷范围</div>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  :aria-checked="isAllSelected"
                  class="subgraft-menu-item"
                  @click="toggleAll"
                >
                  <span class="flex min-w-0 flex-1 items-center gap-2">
                    <span class="min-w-0 flex-1 truncate">全部节点</span>
                    <small
                      v-if="totalNodeCount"
                      class="flex-none text-xs font-normal text-muted tabular-nums"
                    >
                      {{ totalNodeCount }} 节点
                    </small>
                  </span>
                  <UiIcon v-if="isAllSelected" name="check" :size="14" class="shrink-0 text-accent" />
                </button>
              </template>

              <!-- Individual subscriptions -->
              <template v-if="filteredSubscriptions.length">
                <div class="subgraft-menu-heading">
                  已配置订阅（{{ subscriptions.length }}）
                </div>
                <button
                  v-for="s in filteredSubscriptions"
                  :key="s.id"
                  type="button"
                  role="menuitemcheckbox"
                  :aria-checked="isAllSelected || selectedSet.has(s.id)"
                  class="subgraft-menu-item"
                  @click="toggleSub(s.id)"
                >
                  <span class="flex min-w-0 flex-1 items-center gap-2">
                    <span class="min-w-0 flex-1 truncate">{{ s.name || "未命名订阅" }}</span>
                    <small
                      v-if="subNodeCount(s) !== null"
                      class="flex-none text-xs font-normal text-muted tabular-nums"
                    >
                      {{ subNodeCount(s) }} 节点
                    </small>
                  </span>
                  <UiIcon v-if="isAllSelected || selectedSet.has(s.id)" name="check" :size="14" class="shrink-0 text-accent" />
                </button>
              </template>

              <!-- Manual imported nodes -->
              <template v-if="filteredManual">
                <div class="subgraft-menu-heading">本地导入</div>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  :aria-checked="isAllSelected || selectedSet.has(SUBSCRIPTION_MANUAL_ID)"
                  class="subgraft-menu-item"
                  @click="toggleSub(SUBSCRIPTION_MANUAL_ID)"
                >
                  <span class="flex min-w-0 flex-1 items-center gap-2">
                    <span class="min-w-0 flex-1 truncate">手动导入节点</span>
                    <small
                      v-if="manualNodeCount"
                      class="flex-none text-xs font-normal text-muted tabular-nums"
                    >
                      {{ manualNodeCount }} 节点
                    </small>
                  </span>
                  <UiIcon v-if="isAllSelected || selectedSet.has(SUBSCRIPTION_MANUAL_ID)" name="check" :size="14" class="shrink-0 text-accent" />
                </button>
              </template>

              <p
                v-if="!showAllOption && !filteredSubscriptions.length && !filteredManual"
                class="px-2.5 py-3 text-center text-xs text-muted"
              >
                没有匹配的节点来源
              </p>
              <p
                v-else-if="!subscriptions.length && !showManualOption"
                class="px-2.5 py-2 text-xs text-muted"
              >
                尚未添加订阅链接；选择「全部节点」后，新增订阅和手动导入节点将自动加入此策略组。
              </p>
            </div>
          </template>
        </UiDropdown>
    </template>
  </UiTagListEditor>
  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <UiField
      label="节点名包含正则"
      placeholder="例如 香港|HK"
      :model-value="group.filter"
      mono
      @update:model-value="editFilter('filter', $event)"
      @commit="store.endEditGroup()"
    />
    <UiField
      label="节点名排除正则"
      placeholder="例如 过期|Expire"
      :model-value="group.excludeFilter"
      mono
      @update:model-value="editFilter('excludeFilter', $event)"
      @commit="store.endEditGroup()"
    />
  </div>
</template>

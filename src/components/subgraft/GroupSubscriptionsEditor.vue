<script setup>
import { computed, ref, useId } from "vue";
import { subscriptionNodes, useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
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
const { t, isEn } = useI18n();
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

const manualNodeCount = computed(() => store.manualNodes(client.value).length);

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
    "all nodes".includes(query.value) ||
    "all subscriptions".includes(query.value),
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
      "manually imported nodes".includes(query.value)),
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
  if (id === SUBSCRIPTION_ALL_ID) return t("全部节点", "All Nodes");
  if (id === SUBSCRIPTION_MANUAL_ID) return t("手动导入节点", "Manually Imported Nodes");
  const found = subById.value.get(id);
  return found
    ? String(found.name || "").trim() || t("未命名订阅", "Untitled Subscription")
    : t("已删除订阅", "Deleted Subscription");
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
      ? t("包含全部订阅与手动导入节点（新增节点将自动加入）", "Includes all subscriptions and manually imported nodes (new nodes are added automatically)")
      : isValidSub(id)
        ? ""
        : t("该订阅已被删除，建议移除", "This subscription was deleted and should be removed"),
})));

function parseText(value) {
  const idsByLabel = new Map([...textOptions.value].map(([id, label]) => [label, id]));
  for (const alias of ["全部订阅", "全部节点", "All Nodes", "All Subscriptions"]) {
    if (!idsByLabel.has(alias)) idsByLabel.set(alias, SUBSCRIPTION_ALL_ID);
  }
  for (const alias of ["手动导入节点", "Manually Imported Nodes"]) {
    if (!idsByLabel.has(alias)) idsByLabel.set(alias, SUBSCRIPTION_MANUAL_ID);
  }
  const ids = new Set();
  for (const [index, raw] of value.split(/\r?\n/).entries()) {
    const label = raw.trim();
    if (!label) continue;
    const id = idsByLabel.get(label);
    if (!id) {
      throw Error(
        isEn.value
          ? `Line ${index + 1} does not match any node source.`
          : `第 ${index + 1} 行没有匹配的节点来源。`,
      );
    }
    ids.add(id);
  }
  if (ids.has(SUBSCRIPTION_ALL_ID) && ids.size > 1) {
    throw Error(
      t("选择「全部节点」时，请只保留这一行。", 'When selecting "All Nodes", keep only this single line.'),
    );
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
    :label="t('节点来源', 'Node Sources')"
    :items="subscriptionItems"
    :sort-zone="sortZone"
    :count-label="isAllSelected ? t('全部', 'All') : ''"
    :empty-label="t('选择订阅或手动导入节点作为筛选来源。', 'Select subscriptions or manually imported nodes to include.')"
    :text="subscriptionText"
    :text-hint="t('每行一个节点来源。同名时保留名称后的 ID。', 'One node source per line. Keep the trailing ID when names collide.')"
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
              <span>{{ t("选择来源", "Select Sources") }}</span>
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
                :placeholder="t('搜索节点来源…', 'Search node sources...')"
                :aria-label="t('搜索节点来源', 'Search node sources')"
                class="subgraft-input min-h-8 text-xs"
              />
            </div>
            <div class="space-y-0.5">
              <!-- All nodes shortcut -->
              <template v-if="showAllOption">
                <div class="subgraft-menu-heading">{{ t("快捷范围", "Quick Scope") }}</div>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  :aria-checked="isAllSelected"
                  class="subgraft-menu-item"
                  @click="toggleAll"
                >
                  <span class="flex min-w-0 flex-1 items-center gap-2">
                    <span class="min-w-0 flex-1 truncate">{{ t("全部节点", "All Nodes") }}</span>
                    <small
                      v-if="totalNodeCount"
                      class="flex-none text-xs font-normal text-muted tabular-nums"
                    >
                      {{ isEn ? `${totalNodeCount} ${totalNodeCount === 1 ? 'node' : 'nodes'}` : `${totalNodeCount} 节点` }}
                    </small>
                  </span>
                  <UiIcon v-if="isAllSelected" name="check" :size="14" class="shrink-0 text-accent" />
                </button>
              </template>

              <!-- Individual subscriptions -->
              <template v-if="filteredSubscriptions.length">
                <div class="subgraft-menu-heading">
                  {{ isEn ? `Configured Subscriptions (${subscriptions.length})` : `已配置订阅（${subscriptions.length}）` }}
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
                    <span class="min-w-0 flex-1 truncate">{{ s.name || t("未命名订阅", "Untitled Subscription") }}</span>
                    <small
                      v-if="subNodeCount(s) !== null"
                      class="flex-none text-xs font-normal text-muted tabular-nums"
                    >
                      {{ isEn ? `${subNodeCount(s)} ${subNodeCount(s) === 1 ? 'node' : 'nodes'}` : `${subNodeCount(s)} 节点` }}
                    </small>
                  </span>
                  <UiIcon v-if="isAllSelected || selectedSet.has(s.id)" name="check" :size="14" class="shrink-0 text-accent" />
                </button>
              </template>

              <!-- Manual imported nodes -->
              <template v-if="filteredManual">
                <div class="subgraft-menu-heading">{{ t("本地导入", "Local Imports") }}</div>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  :aria-checked="isAllSelected || selectedSet.has(SUBSCRIPTION_MANUAL_ID)"
                  class="subgraft-menu-item"
                  @click="toggleSub(SUBSCRIPTION_MANUAL_ID)"
                >
                  <span class="flex min-w-0 flex-1 items-center gap-2">
                    <span class="min-w-0 flex-1 truncate">{{ t("手动导入节点", "Manually Imported Nodes") }}</span>
                    <small
                      v-if="manualNodeCount"
                      class="flex-none text-xs font-normal text-muted tabular-nums"
                    >
                      {{ isEn ? `${manualNodeCount} ${manualNodeCount === 1 ? 'node' : 'nodes'}` : `${manualNodeCount} 节点` }}
                    </small>
                  </span>
                  <UiIcon v-if="isAllSelected || selectedSet.has(SUBSCRIPTION_MANUAL_ID)" name="check" :size="14" class="shrink-0 text-accent" />
                </button>
              </template>

              <p
                v-if="!showAllOption && !filteredSubscriptions.length && !filteredManual"
                class="px-2.5 py-3 text-center text-xs text-muted"
              >
                {{ t("没有匹配的节点来源", "No matching node sources") }}
              </p>
              <p
                v-else-if="!subscriptions.length && !showManualOption"
                class="px-2.5 py-2 text-xs text-muted"
              >
                {{ t("尚未添加订阅链接；选择「全部节点」后，新增订阅和手动导入节点将自动加入此策略组。", 'No subscriptions added yet. Selecting "All Nodes" automatically includes future subscriptions and manually imported nodes.') }}
              </p>
            </div>
          </template>
        </UiDropdown>
    </template>
  </UiTagListEditor>
  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <UiField
      :label="t('节点名包含正则', 'Include Regex')"
      :placeholder="t('例如 香港|HK', 'e.g. HK|Hong Kong')"
      :model-value="group.filter"
      mono
      @update:model-value="editFilter('filter', $event)"
      @commit="store.endEditGroup()"
    />
    <UiField
      :label="t('节点名排除正则', 'Exclude Regex')"
      :placeholder="t('例如 过期|Expire', 'e.g. Expired|Traffic')"
      :model-value="group.excludeFilter"
      mono
      @update:model-value="editFilter('excludeFilter', $event)"
      @commit="store.endEditGroup()"
    />
  </div>
</template>

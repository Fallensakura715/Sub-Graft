<script setup>
import { computed, ref, useId } from "vue";
import { useStudio } from "@/stores";
import { lines } from "@/shared/model.js";
import UiButton from "@/components/ui/UiButton.vue";
import UiDropdown from "@/components/ui/UiDropdown.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiIcon from "@/components/ui/UiIcon.vue";

const props = defineProps({
  group: { type: Object, required: true },
  groupIndex: { type: Number, required: true },
});

const store = useStudio();
const textMode = ref(false);
const search = ref("");
const searchId = useId();
const textId = useId();

const client = computed(() => store.state.project.client);
const groupKey = computed(() => String(props.group.id ?? props.groupIndex));
const sortZone = computed(() => `group-members:${groupKey.value}`);
const members = computed(() => props.group.members || []);
const memberItems = computed(() => {
  const seen = new Map();
  return members.value.map((name, idx) => {
    const occ = seen.get(name) || 0;
    seen.set(name, occ + 1);
    return { name, idx, key: `${name}:${occ}` };
  });
});
const memberSet = computed(() => new Set(members.value));

const hasSingboxDirectGroup = computed(
  () =>
    client.value === "singbox" &&
    (store.cfg.value.groups || []).some(
      (g, idx) =>
        String(g.id ?? idx) !== groupKey.value &&
        (g.type === "direct" ||
          String(g.name || "").trim() === "DIRECT" ||
          String(g.name || "").trim() === "🟢 DIRECT"),
    ),
);

const builtinPolicies = computed(() => {
  if (client.value === "singbox") {
    return hasSingboxDirectGroup.value ? [] : ["DIRECT"];
  }
  return ["DIRECT", "REJECT"];
});

const otherGroups = computed(() =>
  (store.cfg.value.groups || [])
    .filter(
      (g, idx) =>
        String(g.id ?? idx) !== groupKey.value && String(g.name || "").trim(),
    )
    .map((g) => String(g.name).trim()),
);

const nodeNames = computed(() => {
  const seen = new Set();
  const out = [];
  for (const n of store.cfg.value.nodes || []) {
    const name = String(n?.name || n?.tag || "").trim();
    if (name && !seen.has(name)) {
      seen.add(name);
      out.push(name);
    }
  }
  return out;
});

const validSet = computed(
  () =>
    new Set([
      ...builtinPolicies.value,
      ...(client.value === "singbox" ? ["DIRECT"] : []),
      ...otherGroups.value,
      ...nodeNames.value,
    ]),
);

const query = computed(() => search.value.trim().toLowerCase());

const filteredBuiltin = computed(() =>
  builtinPolicies.value.filter(
    (name) => !query.value || name.toLowerCase().includes(query.value),
  ),
);

const filteredGroups = computed(() =>
  otherGroups.value.filter(
    (name) => !query.value || name.toLowerCase().includes(query.value),
  ),
);

const filteredNodes = computed(() =>
  nodeNames.value
    .filter((name) => !query.value || name.toLowerCase().includes(query.value))
    .slice(0, 80),
);

const canAddCustomSearch = computed(() => {
  const raw = search.value.trim();
  return Boolean(raw) && !memberSet.value.has(raw) && !validSet.value.has(raw);
});

const placeholderText = computed(() =>
  client.value === "singbox"
    ? "每行一个成员（DIRECT、策略组或节点名称；sing-box 1.13+ 不支持 REJECT）"
    : "每行一个成员（DIRECT、REJECT、策略组或节点名称）",
);

function toggleMember(name) {
  const next = [...members.value];
  const idx = next.indexOf(name);
  if (idx >= 0) next.splice(idx, 1);
  else next.push(name);
  props.group.members = next;
  store.save({ markCustom: true });
}

function addCustomMember() {
  const raw = search.value.trim();
  if (!raw || memberSet.value.has(raw)) return;
  props.group.members = [...members.value, raw];
  search.value = "";
  store.save({ markCustom: true });
}

function removeMember(index) {
  const next = [...members.value];
  next.splice(index, 1);
  props.group.members = next;
  store.save({ markCustom: true });
}

function onTextInput(event) {
  props.group.members = lines(event.target.value);
  store.saveTyping(`group-mem:${groupKey.value}`, { markCustom: true });
}
</script>

<template>
  <div class="flex min-w-0 flex-col gap-2">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="inline-flex items-center gap-1.5 text-sm font-medium text-ink">
        <span>额外成员</span>
        <span
          v-if="members.length"
          class="rounded-sm bg-badge-bg px-1.5 py-0.5 text-xs leading-none font-semibold text-badge-ink tabular-nums"
        >
          {{ members.length }}
        </span>
        <span
          v-if="!textMode && members.length > 1"
          class="hidden text-xs font-normal text-muted sm:inline"
        >
          · 拖动可排序
        </span>
      </div>

      <div class="flex flex-none items-center gap-1.5">
        <UiDropdown align="right" :min-width="270">
          <template #trigger="{ toggle, open }">
            <UiButton
              variant="default"
              size="xs"
              :aria-expanded="open"
              @click="toggle"
            >
              <UiIcon name="plus" :size="13" />
              <span>勾选成员</span>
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
                placeholder="搜索策略组或节点…"
                aria-label="搜索成员"
                class="studio-input min-h-8 text-xs"
                @keydown.enter.prevent="canAddCustomSearch && addCustomMember()"
              />
            </div>

            <div class="max-h-64 space-y-1 overflow-y-auto">
              <!-- Built-in policies -->
              <template v-if="filteredBuiltin.length">
                <div class="studio-menu-heading">内置策略</div>
                <button
                  v-for="name in filteredBuiltin"
                  :key="'bi:' + name"
                  type="button"
                  role="menuitemcheckbox"
                  :aria-checked="memberSet.has(name)"
                  :class="[
                    'studio-menu-item',
                    memberSet.has(name) ? 'bg-accent-soft font-semibold text-accent' : '',
                  ]"
                  @click="toggleMember(name)"
                >
                  <span class="truncate">{{ name }}</span>
                  <UiIcon
                    v-if="memberSet.has(name)"
                    name="check"
                    :size="14"
                    class="shrink-0 text-accent"
                  />
                </button>
              </template>

              <!-- Other policy groups / outbounds -->
              <template v-if="filteredGroups.length">
                <div class="studio-menu-heading">
                  {{ client === "singbox" ? "其他出站与策略组" : "其他策略组" }}
                </div>
                <button
                  v-for="name in filteredGroups"
                  :key="'grp:' + name"
                  type="button"
                  role="menuitemcheckbox"
                  :aria-checked="memberSet.has(name)"
                  :class="[
                    'studio-menu-item',
                    memberSet.has(name) ? 'bg-accent-soft font-semibold text-accent' : '',
                  ]"
                  @click="toggleMember(name)"
                >
                  <span class="truncate">{{ name }}</span>
                  <UiIcon
                    v-if="memberSet.has(name)"
                    name="check"
                    :size="14"
                    class="shrink-0 text-accent"
                  />
                </button>
              </template>

              <!-- Individual nodes -->
              <template v-if="filteredNodes.length">
                <div class="studio-menu-heading">
                  订阅节点（{{ nodeNames.length }}）
                </div>
                <button
                  v-for="name in filteredNodes"
                  :key="'nd:' + name"
                  type="button"
                  role="menuitemcheckbox"
                  :aria-checked="memberSet.has(name)"
                  :class="[
                    'studio-menu-item',
                    memberSet.has(name) ? 'bg-accent-soft font-semibold text-accent' : '',
                  ]"
                  @click="toggleMember(name)"
                >
                  <span class="truncate">{{ name }}</span>
                  <UiIcon
                    v-if="memberSet.has(name)"
                    name="check"
                    :size="14"
                    class="shrink-0 text-accent"
                  />
                </button>
              </template>

              <!-- Quick add custom name -->
              <button
                v-if="canAddCustomSearch"
                type="button"
                class="studio-menu-item mt-1 justify-start text-accent"
                @click="addCustomMember"
              >
                <UiIcon name="plus" :size="14" />
                <span class="truncate">添加自定义「{{ search.trim() }}」</span>
              </button>

              <p
                v-if="!filteredBuiltin.length && !filteredGroups.length && !filteredNodes.length && !canAddCustomSearch"
                class="px-2.5 py-3 text-center text-xs text-muted"
              >
                没有匹配的策略组或节点
              </p>
            </div>
          </template>
        </UiDropdown>

        <UiButton
          variant="ghost"
          size="xs"
          @click="textMode = !textMode"
        >
          <UiIcon :name="textMode ? 'layers' : 'code'" :size="13" />
          <span>{{ textMode ? "标签模式" : "文本模式" }}</span>
        </UiButton>
      </div>
    </div>

    <!-- Text mode for power users -->
    <textarea
      v-if="textMode"
      :id="textId"
      :name="textId"
      :value="members.join('\n')"
      :rows="Math.min(8, Math.max(3, members.length + 1))"
      :placeholder="placeholderText"
      aria-label="额外成员（每行一个）"
      class="studio-input resize-y font-mono"
      @input="onTextInput"
      @blur="store.endEditGroup()"
    />

    <!-- Draggable Tag List (directly on card, no enclosing box) -->
    <UiEntryList
      v-else-if="memberItems.length"
      class="flex flex-wrap gap-1.5"
    >
      <span
        v-for="{ name, idx, key } in memberItems"
        :key="key"
        :data-sort-zone="memberItems.length > 1 ? sortZone : undefined"
        :data-sort-index="memberItems.length > 1 ? idx : undefined"
        :data-drag-grid="memberItems.length > 1 ? 'true' : undefined"
        :title="
          validSet.has(name)
            ? memberItems.length > 1
              ? '拖动可调整顺序'
              : name
            : '未在当前策略组或节点中找到此名称'
        "
        :class="[
          'inline-flex min-h-7 max-w-full items-center gap-1 rounded-md border py-0.5 pr-1 pl-2 text-xs font-medium select-none transition-colors duration-150 ease-studio',
          memberItems.length > 1 ? 'cursor-grab active:cursor-grabbing' : '',
          validSet.has(name)
            ? 'border-line/85 bg-canvas/75 text-ink-strong hover:border-line-control dark:bg-control/80'
            : 'border-danger/30 bg-danger-soft text-danger',
        ]"
      >
        <span class="truncate">{{ name }}</span>
        <button
          type="button"
          data-no-drag
          :aria-label="`移除成员 ${name}`"
          class="inline-flex size-5 flex-none items-center justify-center rounded-sm text-muted transition-colors duration-150 ease-studio hover:bg-danger-soft hover:text-danger"
          @click="removeMember(idx)"
        >
          <UiIcon name="close" :size="12" />
        </button>
      </span>
    </UiEntryList>
    <p v-else class="text-xs text-muted">
      暂无额外成员，可点击右侧「勾选成员」添加。
    </p>
  </div>
</template>

<script setup>
import { computed, onMounted } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { CLIENTS, isEntryEnabled } from "@/shared/model.js";
import { isObjectConfig, isRemoteFragment } from "@/shared/section-meta.js";
import { fragmentDisplayName, withAddRow } from "@/utils/format-label.js";
import { extractIniFragmentMeta } from "@/utils/mitm-entry.js";
import { getCodeEditorComponent } from "@/utils/preload.js";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiAddRow from "@/components/ui/UiAddRow.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiField from "@/components/ui/UiField.vue";

const CodeEditor = getCodeEditorComponent();

const props = defineProps({
  sectionKey: { type: String, required: true },
  title: { type: String, required: true },
  sortZone: { type: String, default: "" },
  addRow: { type: Boolean, default: false },
  // Omit for a shared list, or select the local / remote tab explicitly.
  remote: { type: Boolean, default: undefined },
  addAriaLabel: { type: String, default: "" },
  emptyText: { type: String, default: "" },
  defaultTemplate: { type: String, default: "" },
  importAccept: { type: String, default: "" },
  cardMeta: { type: Function, default: null },
});

const store = useSubGraft();
const { t, locale, isEn } = useI18n();

const client = computed(() => store.state.project.client);
const format = computed(() => CLIENTS[client.value].ext);
const isFilteredSort = computed(() => props.remote !== undefined);
const resolvedSortZone = computed(() => {
  if (props.sortZone) return props.sortZone;
  if (!isFilteredSort.value) return `extensions:${props.sectionKey}`;
  return `extensions-${props.remote ? "remote" : "local"}:${props.sectionKey}`;
});

function defaultFragmentMeta(item) {
  const raw = String(item?.values || "").trim();
  if (!raw) return { typeBadge: "", preview: "" };
  if (!isObjectConfig(client.value)) {
    const meta = extractIniFragmentMeta(raw);
    return {
      typeBadge: meta.section,
      preview: meta.firstLine,
    };
  }
  const firstLine =
    raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !/^[#/{]/.test(l)) || "";
  return {
    typeBadge: format.value.toUpperCase(),
    preview: firstLine,
  };
}

const entries = computed(() => {
  const all = store.cfg.value.nativeExtensionEntries?.[props.sectionKey] || [];
  const filtered = all
    .map((item, originalIndex) => ({ item, originalIndex }))
    .filter(({ item }) => !isFilteredSort.value || isRemoteFragment(item, props.sectionKey) === props.remote);
  const disabledText = t("已停用", "Disabled");
  return filtered.map(({ item, originalIndex }, filteredIndex) => {
    const enabled = isEntryEnabled(
      store.cfg.value,
      `extensions:${props.sectionKey}`,
      item,
      originalIndex,
    );
    const customMeta = props.cardMeta ? props.cardMeta(item) : null;
    const baseMeta = customMeta ? null : defaultFragmentMeta(item);
    const displayName =
      customMeta?.name || fragmentDisplayName(item, locale.value);
    const typeBadge = customMeta?.typeBadge ?? baseMeta?.typeBadge ?? "";
    const targetBadge = customMeta?.targetBadge ?? "";
    const sourceUrl = customMeta?.sourceUrl ?? "";
    const rawPreview = customMeta?.preview ?? baseMeta?.preview ?? "";
    const content = rawPreview && rawPreview !== displayName ? rawPreview : "";
    const preview = !enabled
      ? content
        ? `${content} · ${disabledText}`
        : disabledText
      : content;
    return {
      item,
      originalIndex,
      filteredIndex,
      enabled,
      displayName,
      typeBadge,
      targetBadge,
      sourceUrl,
      preview,
      meta: customMeta,
    };
  });
});

const addPos = computed(() =>
  store.addPosition(resolvedSortZone.value, entries.value.length, 0),
);

const displayRows = computed(() =>
  props.addRow
    ? withAddRow(entries.value, addPos.value, (row) => row.item.id)
    : entries.value.map((row) => ({ isAdd: false, item: row, key: row.item.id })),
);

// Section snippets can sit far below the add row. Leave existing cards alone on navigation.
let mounted = false;
onMounted(() => { mounted = true; });
const vRevealNew = {
  mounted(el) {
    if (mounted && !props.addRow) el.scrollIntoView({ block: "nearest" });
  },
};

function addFragment(values = props.defaultTemplate) {
  if (isFilteredSort.value) {
    store.addFilteredNativeExtension(
      props.sectionKey,
      props.remote,
      addPos.value,
      values,
      "",
    );
  } else {
    store.addNativeExtension(props.sectionKey, values, "", addPos.value, props.remote);
  }
}

function removeEntry(row) {
  store.deleteNativeExtension(
    props.sectionKey,
    row.item.id,
    isFilteredSort.value
      ? { filteredZone: resolvedSortZone.value, filteredIndex: row.filteredIndex }
      : {},
  );
}
</script>

<template>
  <UiEntryList
    v-if="addRow || entries.length"
    :aria-label="isEn ? `${title} custom config` : `${title} 自定义配置`"
    class="flex flex-col gap-2"
  >
    <template v-for="row in displayRows" :key="row.key">
      <UiAddRow
        v-if="row.isAdd"
        :sort-zone="resolvedSortZone"
        :add-index="addPos"
        :aria-label="addAriaLabel || t('在此添加片段', 'Add snippet here')"
        :import-accept="importAccept"
        @add="addFragment()"
        @fragment="addFragment"
      />

      <UiEntryCard
        v-else
        v-reveal-new
        class="scroll-mb-20 md:scroll-mb-4"
        :kind="`extensions:${sectionKey}`"
        :item-id="row.item.item.id"
        :name="row.item.displayName"
        :type-badge="row.item.typeBadge"
        :preview="row.item.preview"
        :target-badge="row.item.targetBadge"
        :source-url="row.item.sourceUrl"
        :disabled="!row.item.enabled"
        :sort-zone="resolvedSortZone"
        :sort-index="isFilteredSort ? row.item.filteredIndex : row.item.originalIndex"
      >
        <template #controls>
          <UiSwitch
            :model-value="row.item.enabled"
            :label="t('启用条目', 'Enable entry')"
            @update:model-value="
              store.toggleEntryEnabled(
                `extensions:${sectionKey}`,
                row.item.item,
                row.item.originalIndex,
                $event,
              )
            "
          />
          <UiButton
            variant="danger"
            size="xs"
            icon-only
            :title="t('删除', 'Delete')"
            :aria-label="t('删除自定义片段', 'Delete custom snippet')"
            @click="removeEntry(row.item)"
          >
            <UiIcon name="trash" :size="14" />
          </UiButton>
        </template>

        <slot
          v-if="row.item.meta?.useCustomBody"
          name="custom"
          :item="row.item.item"
          :meta="row.item.meta"
        />

        <template v-else>
          <UiField inline
            :label="t('条目名称', 'Name')"
            :model-value="row.item.item.name"
            @update:model-value="row.item.item.name = $event"
            @typing="store.saveTyping(`ext-name:${row.item.item.id}`, { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <div class="space-y-1.5">
            <span class="block text-sm font-medium text-ink">{{ t("配置片段", "Config Snippet") }}</span>
            <CodeEditor
              :model-value="row.item.item.values"
              :format="format"
              scope="fragment"
              :section="sectionKey"
              :rows="4"
              @update:model-value="row.item.item.values = $event"
              @typing="store.saveTyping(`ext-val:${row.item.item.id}`, { markCustom: true })"
            />
          </div>
        </template>
      </UiEntryCard>
    </template>

    <div
      v-if="addRow && emptyText && !entries.length"
      key="empty"
      class="py-6 text-center text-sm text-muted"
    >
      {{ emptyText }}
    </div>
  </UiEntryList>
</template>

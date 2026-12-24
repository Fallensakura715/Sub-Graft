<script setup>
import { computed } from "vue";
import { useI18n } from "@/composables/use-i18n.js";
import { useSubGraft } from "@/stores";
import { CLIENTS } from "@/shared/model.js";
import { readFragmentUpload } from "@/utils/backup.js";
import UiIcon from "./UiIcon.vue";
import UiDropdown from "./UiDropdown.vue";

const props = defineProps({
  label: { type: String, default: "" },
  ariaLabel: { type: String, default: "" },
  importAccept: { type: String, default: "" },
  sortZone: { type: String, default: "" },
  addIndex: { type: Number, default: 0 },
});

const emit = defineEmits(["add", "fragment"]);
const store = useSubGraft();
const { t } = useI18n();
const resolvedLabel = computed(() => props.label || t("在此添加", "Add here"));
const resolvedAriaLabel = computed(() => props.ariaLabel || t("在此添加条目", "Add item here"));

async function importFragment() {
  const client = store.state.project.client;
  const text = await readFragmentUpload(CLIENTS[client].ext, props.importAccept);
  if (text !== null && client === store.state.project.client) emit("fragment", text);
}
</script>

<template>
  <div
    :data-sort-zone="sortZone || undefined"
    :data-sort-index="sortZone ? addIndex : undefined"
    :data-sort-add="sortZone ? 'true' : undefined"
    class="relative flex min-w-0 items-stretch rounded-lg border border-dashed border-accent-border/65 bg-accent-soft/65 transition-[border-color,background-color] duration-150 ease-subgraft hover:border-accent/80"
  >
    <button
      type="button"
      :data-drag-handle="sortZone ? '' : undefined"
      :aria-label="resolvedAriaLabel"
      :class="[
        'flex min-h-9 flex-1 items-center justify-start gap-2 rounded-l-lg rounded-r-none border-0 bg-transparent px-3 py-1.5 text-left text-sm font-medium text-accent transition-colors duration-150 ease-subgraft select-none hover:bg-accent-soft',
        sortZone ? 'cursor-grab touch-pan-y active:cursor-grabbing' : '',
      ]"
      @click="emit('add')"
    >
      <span
        class="inline-flex min-h-6 items-center justify-center"
        aria-hidden="true"
      >
        <UiIcon name="plus" :size="15" />
      </span>
      <span>{{ resolvedLabel }}</span>
    </button>

    <UiDropdown
      align="right"
      :min-width="190"
      data-no-drag
    >
      <template #trigger="{ toggle, open }">
        <button
          type="button"
          data-no-drag
          aria-haspopup="menu"
          :aria-expanded="open"
          :aria-label="t('自定义或导入片段', 'Custom or import snippet')"
          :title="t('自定义或导入片段', 'Custom or import snippet')"
          :class="[
            'flex min-h-9 flex-none items-center gap-1 rounded-l-none rounded-r-lg border-0 border-l border-dashed border-accent-border/45 bg-transparent px-2.5 text-xs font-medium text-accent transition-colors duration-150 ease-subgraft hover:bg-accent-soft',
            open ? 'bg-accent-soft' : '',
          ]"
          @click="toggle"
        >
          <UiIcon name="code" :size="14" />
          <span>{{ t("片段", "Snippet") }}</span>
          <UiIcon
            name="chevron"
            :size="12"
            :class="[
              'transition-transform duration-200 ease-subgraft',
              open ? 'rotate-180' : '',
            ]"
          />
        </button>
      </template>

      <template #menu="{ close }">
        <button
          type="button"
          role="menuitem"
          class="subgraft-menu-item justify-start"
          @click="close(); emit('fragment', '')"
        >
          <UiIcon name="code" :size="14" class="text-muted" />
          <span>{{ t("自定义配置片段", "Custom Config Snippet") }}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          class="subgraft-menu-item justify-start"
          @click="close(); importFragment()"
        >
          <UiIcon name="upload" :size="14" class="text-muted" />
          <span>{{ t("从文件导入片段…", "Import Snippet from File...") }}</span>
        </button>
      </template>
    </UiDropdown>
  </div>
</template>

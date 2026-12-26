<script setup>
import { computed, ref, useId, watch } from "vue";
import { useI18n } from "@/composables/use-i18n.js";
import UiButton from "./UiButton.vue";
import UiEntryList from "./UiEntryList.vue";
import UiIcon from "./UiIcon.vue";

const props = defineProps({
  label: { type: String, required: true },
  items: { type: Array, required: true },
  sortZone: { type: String, required: true },
  countLabel: { type: String, default: "" },
  emptyLabel: { type: String, required: true },
  text: { type: String, required: true },
  textHint: { type: String, required: true },
  parseText: { type: Function, required: true },
});
const emit = defineEmits(["text-open", "edit", "commit", "remove"]);
const { t, isEn } = useI18n();

const textId = useId();
const textMode = ref(false);
const focused = ref(false);
const draft = ref("");
const error = ref("");
const sortable = computed(() => props.items.length > 1);

watch(() => props.text, (text) => {
  if (!focused.value && !error.value) draft.value = text;
});

function toggleMode() {
  if (!textMode.value) emit("text-open");
  draft.value = props.text;
  error.value = "";
  textMode.value = !textMode.value;
}

function onTextInput(event) {
  draft.value = event.target.value;
  if (event.isComposing) return;
  let next;
  try {
    next = props.parseText(draft.value);
  } catch (err) {
    error.value = err.message;
    return;
  }
  error.value = "";
  emit("edit", next);
}

function onTextBlur() {
  focused.value = false;
  if (!error.value) draft.value = props.text;
  emit("commit");
}
</script>

<template>
  <div class="flex min-w-0 flex-col gap-2">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="inline-flex items-center gap-1.5 text-sm font-medium text-ink">
        <span>{{ label }}</span>
        <span v-if="items.length" class="subgraft-badge">
          <span class="relative -top-px leading-none">{{ countLabel || items.length }}</span>
        </span>
        <span
          v-if="!textMode && sortable"
          class="hidden text-xs font-normal text-muted sm:inline"
        >
          {{ t("· 拖动可排序", "· Drag to reorder") }}
        </span>
      </div>
      <div class="flex flex-none items-center gap-1.5">
        <UiButton variant="ghost" size="xs" @click="toggleMode">
          <UiIcon :name="textMode ? 'layers' : 'code'" :size="13" />
          <span class="leading-none">{{ textMode ? t("标签模式", "Tag Mode") : t("文本模式", "Text Mode") }}</span>
        </UiButton>
        <slot name="actions" />
      </div>
    </div>

    <template v-if="textMode">
      <textarea
        :id="textId"
        :name="textId"
        :value="draft"
        :rows="Math.min(8, Math.max(3, items.length + 1))"
        :aria-label="label"
        :aria-describedby="`${textId}-hint`"
        :aria-invalid="Boolean(error)"
        class="subgraft-input resize-y font-mono"
        @focus="focused = true"
        @input="onTextInput"
        @compositionend="onTextInput"
        @blur="onTextBlur"
      />
      <p :id="`${textId}-hint`" class="text-xs text-muted">{{ textHint }}</p>
      <p v-if="error" class="text-xs text-danger" role="status">{{ error }}</p>
    </template>

    <UiEntryList v-else class="flex flex-wrap gap-1.5">
      <span
        v-for="(item, index) in items"
        :key="item.key"
        :data-sort-zone="sortable ? sortZone : undefined"
        :data-sort-index="sortable ? index : undefined"
        :data-drag-grid="sortable ? 'true' : undefined"
        :title="item.title || (sortable ? t('拖动可调整顺序', 'Drag to reorder') : item.label)"
        :class="[
          'subgraft-chip max-w-full',
          sortable ? 'cursor-grab select-none active:cursor-grabbing' : '',
          item.invalid ? 'border-danger/30 bg-danger-soft text-danger dark:bg-danger-soft' : '',
        ]"
      >
        <span class="min-w-0 truncate leading-4">{{ item.label }}</span>
        <span
          v-if="item.detail"
          class="subgraft-badge flex-none bg-surface/80 px-1.5 font-mono text-2xs text-muted tabular-nums"
        >
          <span class="relative -top-px leading-none">{{ item.detail }}</span>
        </span>
        <button
          type="button"
          data-no-drag
          :aria-label="isEn ? `Remove ${item.label}` : `移除${item.label}`"
          class="inline-flex size-5 flex-none items-center justify-center rounded-sm text-muted transition-colors duration-150 ease-subgraft hover:bg-danger-soft hover:text-danger"
          @click="emit('remove', index)"
        >
          <UiIcon name="close" :size="12" />
        </button>
      </span>
      <p v-if="!items.length" key="empty" class="text-xs text-muted">{{ emptyLabel }}</p>
    </UiEntryList>
  </div>
</template>

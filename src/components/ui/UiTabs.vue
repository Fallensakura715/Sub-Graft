<script setup>
import { computed, ref } from "vue";
import { useI18n } from "@/composables/use-i18n.js";
import { useSlidingIndicator } from "@/composables/use-sliding-indicator.js";
import FormattedLabel from "./FormattedLabel.vue";

const props = defineProps({
  modelValue: { type: String, required: true },
  tabs: { type: Array, required: true }, // Array<[id, label]>
  ariaLabel: { type: String, default: "" },
});

const emit = defineEmits(["update:modelValue"]);
const { t } = useI18n();
const resolvedAriaLabel = computed(() => props.ariaLabel || t("标签页", "Tabs"));

const listRef = ref(null);
const btnRefs = new Map();

function setBtnRef(id, el) {
  if (el) btnRefs.set(id, el);
  else btnRefs.delete(id);
}

const activeId = computed(() =>
  props.tabs.some(([id]) => id === props.modelValue)
    ? props.modelValue
    : props.tabs[0]?.[0] ?? "",
);

const indicator = useSlidingIndicator(
  listRef,
  () => btnRefs.get(activeId.value) || null,
  () => [activeId.value, props.tabs.map(([id, label]) => `${id}:${label}`).join("|")],
);
</script>

<template>
  <div class="mb-3 flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
    <div
      ref="listRef"
      role="tablist"
      :aria-label="resolvedAriaLabel"
      class="relative isolate inline-flex min-w-0 flex-wrap items-center gap-0.5 rounded-[9px] bg-segment-track/85 p-[3px]"
    >
      <span
        aria-hidden="true"
        :style="indicator.style.value"
        :class="[
          'pointer-events-none absolute top-0 left-0 z-0 rounded-sm bg-segment-thumb shadow-segment-thumb',
          indicator.visible.value ? 'opacity-100' : 'opacity-0',
          indicator.animate.value
            ? 'transition-[transform,width,height,opacity] duration-200 ease-subgraft'
            : '',
        ]"
      />

      <button
        v-for="[id, label] in tabs"
        :key="id"
        :ref="(el) => setBtnRef(id, el)"
        type="button"
        role="tab"
        :aria-selected="activeId === id"
        :class="[
          'relative z-10 inline-flex min-h-7.5 items-center justify-center rounded-sm border-0 bg-transparent px-3 py-1 text-center text-sm whitespace-nowrap transition-colors duration-150 ease-subgraft',
          activeId === id
            ? 'font-semibold text-segment-ink'
            : 'font-medium text-muted hover:text-ink-strong',
        ]"
        @click="emit('update:modelValue', id)"
      >
        <span class="inline-flex items-center">
          <FormattedLabel :text="label" />
        </span>
      </button>
    </div>

    <div v-if="$slots.actions" class="ml-auto flex flex-none items-center gap-1.5">
      <slot name="actions" />
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from "vue";
import { useSlidingIndicator } from "@/composables/use-sliding-indicator.js";
import { plainLabel } from "@/utils/format-label.js";

const props = defineProps({
  modelValue: { type: [String, Number, Boolean], default: "" },
  options: { type: Array, required: true }, // Array<string | [value, label]>
  omitValue: { type: String, default: undefined },
  label: { type: String, default: "" },
  compact: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
});

const emit = defineEmits(["update:modelValue", "change"]);

const groupRef = ref(null);
const optRefs = new Map();

function setOptRef(val, el) {
  if (el) optRefs.set(val, el);
  else optRefs.delete(val);
}

const normalized = computed(() =>
  props.options.map((item) =>
    Array.isArray(item)
      ? [String(item[0]), String(item[1])]
      : [String(item), String(item)],
  ),
);

const effective = computed(() => {
  const v = props.modelValue;
  if (
    props.omitValue !== undefined &&
    (v === "" || v === undefined || v === null)
  ) {
    return props.omitValue;
  }
  return String(v ?? "");
});

const indicator = useSlidingIndicator(
  groupRef,
  () => optRefs.get(effective.value) || null,
  () => [effective.value, normalized.value.map(([v, t]) => `${v}:${t}`).join("|")],
);

function pick(val) {
  if (props.disabled) return;
  const stored =
    props.omitValue !== undefined && val === props.omitValue ? "" : val;
  emit("update:modelValue", stored);
  emit("change", stored);
}
</script>

<template>
  <div
    ref="groupRef"
    role="radiogroup"
    :aria-label="label ? plainLabel(label) : undefined"
    :aria-disabled="disabled || undefined"
    :class="[
      'relative isolate inline-flex w-fit max-w-full flex-wrap items-center gap-0.5 rounded-[9px] bg-segment-track p-[3px]',
      disabled ? 'opacity-55' : '',
    ]"
  >
    <span
      aria-hidden="true"
      :style="indicator.style.value"
      :class="[
        'pointer-events-none absolute top-0 left-0 z-0 rounded-[6px] bg-segment-thumb shadow-segment-thumb',
        indicator.visible.value ? 'opacity-100' : 'opacity-0',
        indicator.animate.value
          ? 'transition-[transform,width,height,opacity] duration-200 ease-subgraft'
          : '',
      ]"
    />

    <button
      v-for="[val, text] in normalized"
      :key="val"
      :ref="(el) => setOptRef(val, el)"
      type="button"
      role="radio"
      :disabled="disabled"
      :aria-checked="effective === val"
      :class="[
        'relative z-10 inline-flex items-center justify-center rounded-[6px] border-0 bg-transparent text-center leading-none whitespace-nowrap transition-colors duration-150 ease-subgraft',
        compact
          ? 'min-h-7 px-2.5 text-xs'
          : 'min-h-7 px-3 text-sm',
        effective === val
          ? 'font-semibold text-segment-ink'
          : 'font-medium text-muted hover:text-ink-strong',
      ]"
      @click="pick(val)"
    >
      {{ text }}
    </button>
  </div>
</template>

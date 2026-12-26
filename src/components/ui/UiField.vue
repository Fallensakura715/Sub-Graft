<script setup>
import { computed, nextTick, onMounted, ref, useId, watch } from "vue";
import FormattedLabel from "./FormattedLabel.vue";
import UiSegmented from "./UiSegmented.vue";
import UiSelect from "./UiSelect.vue";
import UiIcon from "./UiIcon.vue";
import { plainLabel } from "@/utils/format-label.js";
import { useI18n } from "@/composables/use-i18n.js";

const props = defineProps({
  label: { type: String, required: true },
  modelValue: { type: [String, Number, Boolean], default: "" },
  type: { type: String, default: "text" }, // text | number | password | url
  min: Number,
  max: Number,
  area: { type: Boolean, default: false },
  autoGrow: { type: Boolean, default: false },
  mono: { type: Boolean, default: false },
  rows: { type: Number, default: 3 },
  options: { type: Array, default: null },
  disabledValues: { type: Array, default: () => [] },
  dropdown: { type: Boolean, default: false },
  clearable: { type: Boolean, default: false },
  inline: {
    type: [Boolean, String],
    default: false,
    validator: (value) => typeof value === "boolean" || value === "always",
  },
  wide: { type: Boolean, default: undefined },
  narrow: { type: Boolean, default: false },
  sensitive: { type: Boolean, default: false },
  placeholder: { type: String, default: "" },
  help: { type: String, default: "" },
  omitValue: { type: String, default: undefined },
  compact: { type: Boolean, default: false },
});

const emit = defineEmits(["update:modelValue", "typing", "commit"]);
const { t } = useI18n();

const fieldId = useId();
const showSecret = ref(false);
const areaRef = ref(null);

const useSegmented = computed(
  () =>
    Boolean(props.options) &&
    !props.dropdown &&
    !props.clearable &&
    props.options.length >= 2 &&
    props.options.length <= 5,
);

const isWide = computed(() =>
  props.wide ?? (useSegmented.value && Boolean(props.inline)),
);

const isInlineControl = computed(
  () => props.inline && !props.area && !useSegmented.value,
);

// Switch paired fields together, so a long label can't push just one control down.
const layoutClass = computed(() => {
  if (!props.inline || props.area) return "flex flex-col";
  if (props.inline === "always") {
    return useSegmented.value
      ? "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-1"
      : "grid grid-cols-[minmax(0,1fr)_min(52%,11rem)] items-center gap-x-3";
  }
  if (useSegmented.value) {
    return "flex min-h-9 flex-col py-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4";
  }
  return isWide.value
    ? "flex flex-col sm:grid sm:grid-cols-[minmax(0,1fr)_min(52%,11rem)] sm:items-center sm:gap-x-3"
    : "flex flex-col justify-end lg:grid lg:grid-cols-[minmax(0,1fr)_min(52%,11rem)] lg:items-center lg:gap-x-3";
});

const isPassword = computed(() => props.type === "password" && !props.area);

const resolvedInputType = computed(() =>
  isPassword.value ? (showSecret.value ? "text" : "password") : props.type,
);

function resizeTextarea() {
  if (!props.autoGrow || !areaRef.value) return;
  const el = areaRef.value;
  el.style.height = "auto";
  const minH = Math.max(58, props.rows * 22 + 14);
  el.style.height = `${Math.min(320, Math.max(minH, el.scrollHeight + 2))}px`;
}

watch(
  () => props.modelValue,
  () => {
    if (props.autoGrow) void nextTick(resizeTextarea);
  },
);

onMounted(() => {
  if (props.autoGrow) resizeTextarea();
});

function handleInput(event) {
  const raw = event.target.value;
  let value = props.type === "number" ? (raw === "" ? "" : Number(raw)) : raw;
  if (props.omitValue !== undefined && String(value) === props.omitValue) {
    value = "";
  }
  emit("update:modelValue", value);
  emit("typing", value);
  if (props.autoGrow) resizeTextarea();
}

function handleChoice(value) {
  emit("update:modelValue", value);
  emit("commit", value);
}
</script>

<template>
  <div
    :class="[
      'min-w-0 gap-1.5',
      isWide ? 'col-span-full' : '',
      narrow && !isInlineControl ? 'max-w-52' : '',
      layoutClass,
    ]"
  >
    <label
      v-if="!options"
      :for="fieldId"
      :class="[
        'inline-flex min-w-0 flex-wrap items-baseline text-sm leading-snug font-medium [overflow-wrap:anywhere]',
        isInlineControl && isWide ? 'text-ink-strong' : 'text-ink',
      ]"
    >
      <FormattedLabel :text="label" />
    </label>
    <div
      v-else
      :class="[
        'inline-flex min-w-0 flex-wrap items-baseline text-sm leading-snug font-medium [overflow-wrap:anywhere]',
        (useSegmented && inline) || (isInlineControl && isWide)
          ? 'text-ink-strong'
          : 'text-ink',
      ]"
    >
      <FormattedLabel :text="label" />
    </div>

    <UiSegmented
      v-if="useSegmented"
      :model-value="modelValue"
      :options="options"
      :omit-value="omitValue"
      :label="label"
      :compact="compact"
      :disabled-values="disabledValues"
      @update:model-value="handleChoice"
    />

    <UiSelect
      v-else-if="options"
      :model-value="modelValue"
      :options="options"
      :omit-value="omitValue"
      :clearable="clearable"
      :placeholder="placeholder || undefined"
      :aria-label="plainLabel(label)"
      @update:model-value="handleChoice"
    />

    <textarea
      v-else-if="area"
      ref="areaRef"
      :id="fieldId"
      :name="fieldId"
      :value="modelValue ?? ''"
      :rows="rows"
      :placeholder="placeholder || undefined"
      :aria-label="plainLabel(label)"
      :data-sensitive="sensitive ? '' : undefined"
      :class="[
        'subgraft-input',
        autoGrow ? 'max-h-80 resize-none overflow-y-auto' : 'resize-y',
        mono ? 'font-mono' : 'font-sans',
      ]"
      @input="handleInput"
      @blur="emit('commit', modelValue)"
    />

    <!-- Password input with visibility toggle -->
    <div
      v-else-if="isPassword"
      class="relative flex w-full min-w-0 items-center"
    >
      <input
        :id="fieldId"
        :name="fieldId"
        :type="resolvedInputType"
        :value="modelValue ?? ''"
        :placeholder="placeholder || undefined"
        autocomplete="new-password"
        :aria-label="plainLabel(label)"
        :data-sensitive="sensitive ? '' : undefined"
        class="subgraft-input pr-9"
        @input="handleInput"
        @blur="emit('commit', modelValue)"
      />
      <button
        type="button"
        :aria-label="showSecret ? t('隐藏密码', 'Hide password') : t('显示密码', 'Show password')"
        :title="showSecret ? t('隐藏密码', 'Hide password') : t('显示密码', 'Show password')"
        class="absolute right-1 inline-flex size-7 items-center justify-center rounded-sm text-muted transition-colors duration-150 ease-subgraft hover:bg-hover hover:text-ink-strong"
        @click="showSecret = !showSecret"
      >
        <UiIcon :name="showSecret ? 'eyeOff' : 'eye'" :size="15" />
      </button>
    </div>

    <input
      v-else
      :id="fieldId"
      :name="fieldId"
      :type="type"
      :value="modelValue ?? ''"
      :min="min"
      :max="max"
      :step="type === 'number' ? '1' : undefined"
      :placeholder="placeholder || undefined"
      :autocomplete="sensitive ? 'off' : undefined"
      :aria-label="plainLabel(label)"
      :data-sensitive="sensitive ? '' : undefined"
      class="subgraft-input"
      @input="handleInput"
      @blur="emit('commit', modelValue)"
    />

    <small
      v-if="help"
      :class="[
        'text-xs leading-relaxed text-muted',
        inline && !area ? 'col-span-full basis-full' : '',
      ]"
    >
      {{ help }}
    </small>
  </div>
</template>

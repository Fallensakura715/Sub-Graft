<script setup>
import { computed } from "vue";
import { plainLabel } from "@/utils/format-label.js";
import { useI18n } from "@/composables/use-i18n.js";

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  invert: { type: Boolean, default: false },
  label: { type: String, default: "" },
  disabled: { type: Boolean, default: false },
});

const emit = defineEmits(["update:modelValue", "change"]);
const { t } = useI18n();

const checked = computed(() =>
  props.invert ? !props.modelValue : Boolean(props.modelValue),
);
const ariaLabel = computed(() => plainLabel(props.label || t("开关", "Toggle")));

function toggle() {
  if (props.disabled) return;
  const nextChecked = !checked.value;
  const nextValue = props.invert ? !nextChecked : nextChecked;
  emit("update:modelValue", nextValue);
  emit("change", nextValue);
}
</script>

<template>
  <button
    type="button"
    role="switch"
    :aria-checked="checked"
    :aria-label="ariaLabel"
    :title="ariaLabel"
    :disabled="disabled"
    :class="[
      'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-transparent p-0.5 transition-colors duration-200 ease-subgraft',
      checked
        ? 'bg-accent-solid'
        : 'bg-switch-track',
      disabled ? 'opacity-45' : '',
    ]"
    @click.stop="toggle"
  >
    <span
      aria-hidden="true"
      :class="[
        'block size-3.5 rounded-full bg-white shadow-xs transition-transform duration-200 ease-subgraft',
        checked ? 'translate-x-4' : 'translate-x-0',
      ]"
    />
  </button>
</template>

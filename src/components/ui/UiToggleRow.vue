<script setup>
import FormattedLabel from "./FormattedLabel.vue";
import UiSwitch from "./UiSwitch.vue";

defineProps({
  label: { type: String, required: true },
  modelValue: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  invert: { type: Boolean, default: false },
  help: { type: String, default: "" },
});

const emit = defineEmits(["update:modelValue", "change"]);
</script>

<template>
  <div class="col-span-full flex min-h-9 items-center justify-between gap-4 py-1">
    <div class="min-w-0">
      <div class="text-sm leading-snug font-medium text-ink-strong">
        <FormattedLabel :text="label" />
      </div>
      <p v-if="help" class="mt-0.5 text-xs leading-relaxed text-muted">{{ help }}</p>
    </div>
    <UiSwitch
      :model-value="modelValue"
      :invert="invert"
      :disabled="disabled"
      :label="label"
      @update:model-value="emit('update:modelValue', $event)"
      @change="emit('change', $event)"
    />
  </div>
</template>

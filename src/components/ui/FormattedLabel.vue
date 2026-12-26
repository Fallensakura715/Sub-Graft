<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { splitFieldLabel } from "@/utils/format-label.js";

const store = useSubGraft();
const props = defineProps({
  text: { type: String, required: true },
  raw: { type: Boolean, default: false },
});

const parts = computed(() => (props.raw ? null : splitFieldLabel(props.text)));
</script>

<template>
  <template v-if="parts">
    <span>{{ parts.main }}{{ parts.tail }}</span>
    <span v-if="store.prefs.value.showFieldKeys" class="ml-1.5 text-xs font-normal tracking-normal text-muted">
      {{ parts.key }}
    </span>
  </template>
  <template v-else>{{ text }}</template>
</template>

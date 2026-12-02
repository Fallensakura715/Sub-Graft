<script setup>
import { ref } from "vue";
import { usePopover } from "@/composables/use-popover.js";

const props = defineProps({
  align: { type: String, default: "left" }, // left | right
  minWidth: { type: Number, default: 180 },
  direction: { type: String, default: "auto" }, // auto | up | down
});

const wrapRef = ref(null);
const { open, visible, placement, menuRef, menuStyle, toggle, close } =
  usePopover({
    anchorRef: wrapRef,
    minWidth: () => props.minWidth,
    widthKey: "minWidth",
    align: () => props.align,
    direction: () => props.direction,
    flipThreshold: 220,
    minHeight: 140,
  });

defineExpose({ open: visible, toggle, close });
</script>

<template>
  <div ref="wrapRef" class="inline-flex">
    <slot name="trigger" :open="open && visible" :toggle="toggle" :close="close" />
    <div
      v-if="open"
      ref="menuRef"
      popover="manual"
      role="menu"
      :data-open="visible ? 'true' : 'false'"
      :data-placement="placement"
      :style="menuStyle"
      class="subgraft-popover max-w-[min(320px,calc(100vw-16px))] overflow-y-auto overscroll-contain rounded-xl border border-line bg-popover p-1.5 text-ink shadow-popover"
    >
      <slot name="menu" :close="close" />
    </div>
  </div>
</template>

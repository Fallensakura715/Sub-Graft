<script setup>
import { nextTick, onBeforeUnmount, ref, watch } from "vue";

const props = defineProps({
  visible: { type: Boolean, default: false },
  message: { type: String, default: "" },
  actions: { type: Array, default: () => [] },
});

const toastRef = ref(null);
const rendered = ref(false);
const active = ref(false);
let hideTimer = null;
let frameId = 0;

watch(
  () => [props.visible, props.message],
  async ([isVisible, msg]) => {
    clearTimeout(hideTimer);
    cancelAnimationFrame(frameId);

    if (isVisible && msg) {
      rendered.value = true;
      await nextTick();
      const el = toastRef.value;
      if (!el) return;
      try {
        if (!el.matches(":popover-open")) el.showPopover();
      } catch {
        // Fallback when Popover API is unavailable
      }
      frameId = requestAnimationFrame(() => {
        active.value = true;
      });
    } else if (rendered.value) {
      active.value = false;
      hideTimer = setTimeout(() => {
        const el = toastRef.value;
        try {
          if (el?.matches?.(":popover-open")) el.hidePopover();
        } catch {
          // Ignore
        }
        rendered.value = false;
      }, 190);
    }
  },
);

onBeforeUnmount(() => {
  clearTimeout(hideTimer);
  cancelAnimationFrame(frameId);
});
</script>

<template>
  <div
    v-if="rendered"
    ref="toastRef"
    popover="manual"
    role="status"
    aria-live="polite"
    :class="[
      'fixed inset-auto bottom-6 left-1/2 z-[10000] m-0 flex max-w-[90vw] -translate-x-1/2 items-center gap-2.5 rounded-xl border border-line bg-popover px-4 py-2 text-sm font-medium text-ink-strong shadow-elevated transition-[opacity,transform] duration-200 ease-studio max-md:bottom-[calc(70px+env(safe-area-inset-bottom))]',
      actions.length ? 'pointer-events-auto pr-2.5' : 'pointer-events-none py-2.5',
      active ? 'translate-y-0 opacity-100' : 'translate-y-1.5 opacity-0',
    ]"
  >
    <span>{{ message }}</span>
    <span
      v-if="actions.length"
      class="flex flex-none items-center gap-1 border-l border-line pl-2"
    >
      <button
        v-for="(act, idx) in actions"
        :key="idx"
        type="button"
        class="inline-flex min-h-7 items-center rounded-md px-2 py-0.5 text-xs font-semibold text-accent transition-colors duration-150 ease-studio hover:bg-accent-soft dark:text-[#a6c8ff]"
        @click="act.onClick?.()"
      >
        {{ act.label }}
      </button>
    </span>
  </div>
</template>

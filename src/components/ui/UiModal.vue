<script setup>
import { nextTick, ref, watch } from "vue";
import UiButton from "./UiButton.vue";
import UiIcon from "./UiIcon.vue";

const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, default: "" },
  wide: { type: Boolean, default: false },
  editor: { type: Boolean, default: false },
});

const emit = defineEmits(["close", "submit"]);

const dialogRef = ref(null);
const bodyRef = ref(null);

watch(
  () => props.open,
  async (isOpen) => {
    await nextTick();
    const el = dialogRef.value;
    if (!el) return;
    if (isOpen) {
      if (!el.open) el.showModal();
      const firstInput = bodyRef.value?.querySelector(
        "input:not([readonly]):not([disabled]), textarea:not([readonly]):not([disabled])",
      );
      (firstInput || el).focus({ preventScroll: true });
    } else if (el.open) {
      el.close();
    }
  },
  { immediate: true },
);

function onCancel(event) {
  event.preventDefault();
  emit("close");
}

function onBackdropClick(event) {
  if (event.target === dialogRef.value) emit("close");
}

function onKeydown(event) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.key !== "Enter" ||
    event.shiftKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey
  )
    return;
  const target = event.target;
  if (
    !(target instanceof HTMLInputElement) ||
    ["checkbox", "radio", "button", "submit"].includes(target.type) ||
    target.dataset.noEnterSubmit !== undefined
  )
    return;
  event.preventDefault();
  emit("submit");
}
</script>

<template>
  <dialog
    ref="dialogRef"
    tabindex="-1"
    :class="[
      'studio-modal m-auto flex-col overflow-hidden border border-frame-border bg-modal p-0 text-ink shadow-modal focus:outline-none open:flex',
      editor
        ? 'h-[min(780px,calc(100dvh-24px))] max-h-[calc(100dvh-24px)] w-[calc(100%-24px)] max-w-[1080px] rounded-xl max-md:h-[calc(100dvh-12px)] max-md:max-h-[calc(100dvh-12px)] max-md:w-[calc(100%-12px)]'
        : wide
          ? 'max-h-[88dvh] w-[calc(100%-40px)] max-w-[min(920px,calc(100vw-40px))] rounded-2xl'
          : 'max-h-[88dvh] w-[calc(100%-40px)] max-w-[540px] rounded-2xl',
    ]"
    @cancel="onCancel"
    @click="onBackdropClick"
    @keydown="onKeydown"
  >
    <header
      :class="[
        'flex flex-none items-center justify-between gap-3 border-b border-line',
        editor ? 'py-2 pr-2.5 pl-3.5' : 'min-h-13 px-5 py-3',
      ]"
    >
      <h2 class="min-w-0 truncate text-md font-semibold text-ink-strong">{{ title }}</h2>
      <div class="flex shrink-0 items-center gap-1">
        <slot name="header-actions" />
        <UiButton
          variant="ghost"
          size="sm"
          icon-only
          aria-label="关闭"
          title="关闭"
          @click="emit('close')"
        >
          <UiIcon name="close" :size="16" />
        </UiButton>
      </div>
    </header>

    <div
      ref="bodyRef"
      :class="[
        'overscroll-contain',
        editor
          ? 'flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden p-2'
          : 'max-h-[66dvh] flex-1 space-y-3.5 overflow-y-auto p-5',
      ]"
    >
      <slot />
    </div>

    <footer
      v-if="$slots.footer"
      :class="[
        'flex flex-none flex-wrap items-center justify-end gap-2',
        editor ? 'gap-1.5 p-2' : 'border-t border-line px-5 py-3.5',
      ]"
    >
      <slot name="footer" />
    </footer>
  </dialog>
</template>

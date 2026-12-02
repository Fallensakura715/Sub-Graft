<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useSubGraft } from "@/stores";
import { DEFAULT_EDITOR_THEME, EDITOR_THEMES } from "@/shared/editor-themes.js";
import UiModal from "@/components/ui/UiModal.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiDropdown from "@/components/ui/UiDropdown.vue";
import UiIcon from "@/components/ui/UiIcon.vue";

const props = defineProps({
  title: { type: String, required: true },
  editing: { type: Boolean, default: true },
  dirty: { type: Boolean, default: false },
  busy: { type: Boolean, default: false },
  trackDirty: { type: Boolean, default: false },
  saveTitle: { type: String, default: "保存 (Ctrl+S)" },
  saveAriaLabel: { type: String, default: "保存" },
  unsavedMessage: { type: String, default: "是否在退出前保存对当前配置的修改？" },
  saveAndExitLabel: { type: String, default: "保存并退出" },
  busyLabel: { type: String, default: "保存中…" },
  titleId: { type: String, default: "editor-unsaved-title" },
});

const emit = defineEmits(["save", "discard"]);

const store = useSubGraft();
const confirmExit = ref(false);

const currentEditorTheme = computed(
  () => store.prefs.value.editorTheme || DEFAULT_EDITOR_THEME,
);

if (props.trackDirty) {
  watch(
    () => props.dirty,
    (value) => {
      store.state.editorDirty = value;
    },
    { flush: "sync" },
  );
}

function selectTheme(id, close) {
  store.prefs.value.editorTheme = id;
  store.savePrefs();
  close();
}

function requestClose() {
  if (props.busy) return;
  if (confirmExit.value) {
    confirmExit.value = false;
    return;
  }
  if (props.editing && props.dirty) {
    confirmExit.value = true;
    return;
  }
  emit("discard");
}

function discardAndClose() {
  confirmExit.value = false;
  emit("discard");
}

function dismissConfirm() {
  confirmExit.value = false;
}

function onWindowKeydown(event) {
  if (
    !props.editing ||
    !store.state.modal.open ||
    event.defaultPrevented ||
    event.isComposing ||
    confirmExit.value ||
    !(event.ctrlKey || event.metaKey) ||
    event.altKey ||
    event.key.toLowerCase() !== "s"
  ) {
    return;
  }
  event.preventDefault();
  emit("save", { closeAfter: false });
}

onMounted(() => {
  window.addEventListener("keydown", onWindowKeydown);
});

onBeforeUnmount(() => {
  if (props.trackDirty) store.state.editorDirty = false;
  window.removeEventListener("keydown", onWindowKeydown);
});

defineExpose({ dismissConfirm });
</script>

<template>
  <UiModal open editor :title="title" @close="requestClose">
    <template #header-actions>
      <slot name="header-before" />

      <UiDropdown align="right" :min-width="210">
        <template #trigger="{ toggle }">
          <UiButton
            variant="ghost"
            size="sm"
            icon-only
            title="编辑器主题"
            aria-label="编辑器主题"
            @click="toggle"
          >
            <UiIcon name="palette" :size="15" />
          </UiButton>
        </template>
        <template #menu="{ close }">
          <div class="subgraft-menu-heading">编辑器主题</div>
          <button
            v-for="[id, label, desc] in EDITOR_THEMES"
            :key="id"
            type="button"
            role="menuitemradio"
            :aria-checked="currentEditorTheme === id"
            :class="[
              'subgraft-menu-item',
              currentEditorTheme === id ? 'bg-hover font-semibold text-ink-strong' : '',
            ]"
            @click="selectTheme(id, close)"
          >
            <span class="flex min-w-0 flex-1 items-center gap-2">
              <span
                aria-hidden="true"
                class="subgraft-editor-swatch size-3.5 shrink-0 rounded-full border border-line-control/80"
                :data-editor-theme="id"
              />
              <span class="min-w-0 flex-1 truncate">
                <span class="block truncate leading-tight">{{ label }}</span>
                <small class="block truncate text-2xs font-normal text-muted">{{ desc }}</small>
              </span>
            </span>
            <UiIcon
              v-if="currentEditorTheme === id"
              name="check"
              :size="14"
              class="shrink-0 text-accent"
            />
          </button>
        </template>
      </UiDropdown>

      <UiButton
        v-if="editing"
        :variant="dirty ? 'soft-primary' : 'ghost'"
        size="sm"
        icon-only
        class="relative"
        :disabled="busy || !dirty"
        :title="saveTitle"
        :aria-label="saveAriaLabel"
        @click="emit('save', { closeAfter: false })"
      >
        <UiIcon name="save" :size="16" />
        <span
          v-if="dirty"
          aria-hidden="true"
          class="absolute top-1 right-1 size-1.5 rounded-full bg-accent"
        />
      </UiButton>
      <slot v-else name="header-readonly-action" />
    </template>

    <slot />

    <div
      v-if="confirmExit"
      role="alertdialog"
      aria-modal="true"
      :aria-labelledby="titleId"
      class="absolute inset-0 z-40 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
    >
      <div class="w-full max-w-sm rounded-2xl border border-line bg-modal p-5 shadow-modal">
        <h3 :id="titleId" class="text-md font-semibold text-ink-strong">
          有未保存的修改
        </h3>
        <p class="mt-1.5 text-sm leading-relaxed text-muted">
          {{ unsavedMessage }}
        </p>
        <div class="mt-5 flex flex-wrap items-center justify-end gap-2">
          <UiButton
            variant="ghost"
            size="sm"
            :disabled="busy"
            @click="confirmExit = false"
          >
            继续编辑
          </UiButton>
          <UiButton
            variant="danger-tint"
            size="sm"
            :disabled="busy"
            @click="discardAndClose"
          >
            不保存退出
          </UiButton>
          <UiButton
            variant="primary"
            size="sm"
            :disabled="busy"
            @click="emit('save', { closeAfter: true })"
          >
            {{ busy ? busyLabel : saveAndExitLabel }}
          </UiButton>
        </div>
      </div>
    </div>
  </UiModal>
</template>

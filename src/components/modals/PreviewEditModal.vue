<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useStudio } from "@/stores";
import { CLIENTS } from "@/shared/model.js";
import { EDITOR_THEMES } from "@/utils/editor-highlight.js";
import UiModal from "@/components/ui/UiModal.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiDropdown from "@/components/ui/UiDropdown.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import CodeEditor from "@/components/studio/CodeEditor.vue";

const THEME_SWATCHES = {
  auto: "linear-gradient(135deg, #f8fafd 50%, #111927 50%)",
  "github-light": "#ffffff",
  "one-dark": "#282c34",
  nord: "#2e3440",
  "tokyo-night": "#1a1b26",
};

const store = useStudio();
const editorRef = ref(null);
const modalTitle = ref(store.state.modal.title);
const baseline = ref(store.state.previewDraft || "");
const draft = ref(baseline.value);
const errors = ref([]);
const saving = ref(false);
const confirmExit = ref(false);
let focusTimer = null;

watch(
  () => store.state.modal.title,
  (title) => {
    if (title) modalTitle.value = title;
  },
);

const format = computed(() => CLIENTS[store.state.project.client].ext);
const currentEditorTheme = computed(() => store.prefs.value.editorTheme || "auto");
const dirty = computed(() => draft.value !== baseline.value);
watch(dirty, (value) => { store.state.editorDirty = value; }, { flush: 'sync' });
onBeforeUnmount(() => { store.state.editorDirty = false; });

function selectTheme(id, close) {
  store.prefs.value.editorTheme = id;
  store.savePrefs();
  close();
}

async function save({ closeAfter = false } = {}) {
  if (saving.value) return;
  if (!dirty.value) {
    if (closeAfter) store.closeModal();
    return;
  }
  saving.value = true;
  errors.value = [];
  try {
    const result = await store.savePreviewEdit(draft.value, {
      closeModal: closeAfter,
    });
    if (result?.errors?.length) {
      errors.value = result.errors;
      confirmExit.value = false;
      editorRef.value?.focusErrors(result.errors);
      return;
    }
    const synced = store.state.previewDraft || draft.value;
    draft.value = synced;
    baseline.value = synced;
    confirmExit.value = false;
  } catch (err) {
    errors.value = [err.message];
    confirmExit.value = false;
    store.toast(err.message);
  } finally {
    saving.value = false;
  }
}

function requestClose() {
  if (saving.value) return;
  if (confirmExit.value) {
    confirmExit.value = false;
    return;
  }
  if (!dirty.value) {
    store.closeModal();
    return;
  }
  confirmExit.value = true;
}

function discardAndClose() {
  confirmExit.value = false;
  store.closeModal();
}

function onWindowKeydown(event) {
  if (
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
  void save({ closeAfter: false });
}

onMounted(() => {
  window.addEventListener("keydown", onWindowKeydown);
  focusTimer = setTimeout(() => editorRef.value?.focus(), 0);
});

onBeforeUnmount(() => {
  clearTimeout(focusTimer);
  window.removeEventListener("keydown", onWindowKeydown);
});
</script>

<template>
  <UiModal
    open
    editor
    :title="modalTitle"
    @close="requestClose"
  >
    <template #header-actions>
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
          <div class="studio-menu-heading">编辑器主题</div>
          <button
            v-for="[id, label, desc] in EDITOR_THEMES"
            :key="id"
            type="button"
            role="menuitemradio"
            :aria-checked="currentEditorTheme === id"
            :class="[
              'studio-menu-item',
              currentEditorTheme === id ? 'bg-hover font-semibold text-ink-strong' : '',
            ]"
            @click="selectTheme(id, close)"
          >
            <span class="flex min-w-0 flex-1 items-center gap-2">
              <span
                aria-hidden="true"
                class="size-3.5 shrink-0 rounded-full border border-line-control/80"
                :style="{ background: THEME_SWATCHES[id] }"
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
        :variant="dirty ? 'soft-primary' : 'ghost'"
        size="sm"
        icon-only
        class="relative"
        :disabled="saving || !dirty"
        title="保存 (Ctrl+S)"
        aria-label="保存"
        @click="save({ closeAfter: false })"
      >
        <UiIcon name="save" :size="16" />
        <span
          v-if="dirty"
          aria-hidden="true"
          class="absolute top-1 right-1 size-1.5 rounded-full bg-accent"
        />
      </UiButton>
    </template>

    <ul v-if="errors.length" class="space-y-1.5">
      <li
        v-for="(msg, i) in errors"
        :key="i"
        class="rounded-md border border-danger/25 bg-danger-soft px-3 py-1.5 text-xs text-danger"
      >
        <strong class="mr-1.5 font-semibold">错误</strong>{{ msg }}
      </li>
    </ul>

    <CodeEditor
      ref="editorRef"
      v-model="draft"
      :format="format"
      scope="preview"
      :rows="20"
      tall
      placeholder="在此编辑完整配置。"
      @typing="errors = []"
      @save="save({ closeAfter: false })"
    />

    <div
      v-if="confirmExit"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="preview-unsaved-title"
      class="absolute inset-0 z-40 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
      @click.self="confirmExit = false"
    >
      <div class="w-full max-w-sm rounded-2xl border border-line bg-modal p-5 shadow-modal">
        <h3 id="preview-unsaved-title" class="text-md font-semibold text-ink-strong">
          有未保存的修改
        </h3>
        <p class="mt-1.5 text-sm leading-relaxed text-muted">
          是否在退出前保存对当前配置的修改？
        </p>
        <div class="mt-5 flex flex-wrap items-center justify-end gap-2">
          <UiButton
            variant="ghost"
            size="sm"
            :disabled="saving"
            @click="confirmExit = false"
          >
            继续编辑
          </UiButton>
          <UiButton
            variant="danger-tint"
            size="sm"
            :disabled="saving"
            @click="discardAndClose"
          >
            不保存退出
          </UiButton>
          <UiButton
            variant="primary"
            size="sm"
            :disabled="saving"
            @click="save({ closeAfter: true })"
          >
            {{ saving ? "保存中…" : "保存并退出" }}
          </UiButton>
        </div>
      </div>
    </div>
  </UiModal>
</template>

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
const saving = ref(false);
const confirmExit = ref(false);
const editErrors = ref([]);
let focusTimer = null;

watch(
  () => store.state.modal.title,
  (title) => {
    if (title) modalTitle.value = title;
  },
);

const format = computed(() => CLIENTS[store.state.project.client].ext);
const currentEditorTheme = computed(() => store.prefs.value.editorTheme || "auto");
const previewErrors = computed(() => store.state.sectionPreviewResult?.errors || []);
const errors = computed(() =>
  editErrors.value.length ? editErrors.value : previewErrors.value,
);
const warnings = computed(() => store.state.sectionPreviewResult?.warnings || []);
const overridden = computed(
  () => store.cfg.value.sectionOverrides?.[store.state.previewSection] !== undefined,
);
const dirty = computed(
  () =>
    store.state.sectionEditMode &&
    store.state.sectionDraft !== store.state.sectionBaseline,
);

function selectTheme(id, close) {
  store.prefs.value.editorTheme = id;
  store.savePrefs();
  close();
}

function beginEdit() {
  editErrors.value = [];
  store.state.sectionBaseline = store.state.sectionDraft;
  store.state.sectionEditMode = true;
  clearTimeout(focusTimer);
  focusTimer = setTimeout(() => editorRef.value?.focus(), 0);
}

async function saveEdit({ closeAfter = false } = {}) {
  if (saving.value || !store.state.sectionEditMode) return;
  if (!dirty.value) {
    if (closeAfter) {
      store.state.sectionEditMode = false;
      store.closeModal();
    }
    return;
  }
  saving.value = true;
  editErrors.value = [];
  try {
    const result = await store.applySectionEdit({ closeModal: closeAfter });
    if (result?.errors?.length) {
      editErrors.value = result.errors;
      confirmExit.value = false;
      editorRef.value?.focusErrors(result.errors);
      return;
    }
    confirmExit.value = false;
  } catch (err) {
    editErrors.value = [err.message];
    confirmExit.value = false;
    store.toast(err.message);
  } finally {
    saving.value = false;
  }
}

async function refresh() {
  editErrors.value = [];
  await store.generateSectionPreview(store.state.previewSection);
  store.toast("已重新生成本部分配置。");
}

async function resetOverride() {
  editErrors.value = [];
  if (store.cfg.value.sectionOverrides) {
    delete store.cfg.value.sectionOverrides[store.state.previewSection];
  }
  store.save();
  await store.generateSectionPreview(store.state.previewSection);
  store.toast("已恢复表单配置。");
}

async function copy() {
  if (!store.state.sectionDraft) return;
  await navigator.clipboard.writeText(store.state.sectionDraft);
  store.toast("本部分配置已复制。");
}

function requestClose() {
  if (saving.value) return;
  if (confirmExit.value) {
    confirmExit.value = false;
    return;
  }
  if (store.state.sectionEditMode && dirty.value) {
    confirmExit.value = true;
    return;
  }
  store.state.sectionEditMode = false;
  store.closeModal();
}

function discardAndClose() {
  confirmExit.value = false;
  store.state.sectionDraft = store.state.sectionBaseline;
  store.state.sectionEditMode = false;
  store.closeModal();
}

function onWindowKeydown(event) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    confirmExit.value ||
    !store.state.sectionEditMode ||
    !(event.ctrlKey || event.metaKey) ||
    event.altKey ||
    event.key.toLowerCase() !== "s"
  ) {
    return;
  }
  event.preventDefault();
  void saveEdit({ closeAfter: false });
}

onMounted(() => {
  window.addEventListener("keydown", onWindowKeydown);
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
      <template v-if="!store.state.sectionEditMode">
        <UiButton
          v-if="overridden"
          variant="ghost"
          size="sm"
          @click="resetOverride"
        >
          恢复表单配置
        </UiButton>
        <UiButton
          variant="ghost"
          size="sm"
          icon-only
          title="重新生成"
          aria-label="重新生成"
          @click="refresh"
        >
          <UiIcon name="refresh" :size="15" />
        </UiButton>
        <UiButton
          variant="ghost"
          size="sm"
          icon-only
          :disabled="!store.state.sectionDraft"
          title="复制"
          aria-label="复制"
          @click="copy"
        >
          <UiIcon name="copy" :size="15" />
        </UiButton>
      </template>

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
        v-if="store.state.sectionEditMode"
        :variant="dirty ? 'soft-primary' : 'ghost'"
        size="sm"
        icon-only
        class="relative"
        :disabled="saving || !dirty"
        title="保存 (Ctrl+S)"
        aria-label="保存"
        @click="saveEdit({ closeAfter: false })"
      >
        <UiIcon name="save" :size="16" />
        <span
          v-if="dirty"
          aria-hidden="true"
          class="absolute top-1 right-1 size-1.5 rounded-full bg-accent"
        />
      </UiButton>
      <UiButton
        v-else
        variant="soft-primary"
        size="sm"
        :disabled="!store.state.sectionDraft || previewErrors.length > 0"
        title="修改本部分配置"
        @click="beginEdit"
      >
        <UiIcon name="edit" :size="14" />
        <span>修改</span>
      </UiButton>
    </template>

    <ul v-if="errors.length || warnings.length" class="space-y-1.5">
      <li
        v-for="(msg, i) in errors"
        :key="'e' + i"
        class="rounded-md border border-danger/25 bg-danger-soft px-3 py-1.5 text-xs text-danger"
      >
        <strong class="mr-1.5 font-semibold">错误</strong>{{ msg }}
      </li>
      <li
        v-for="(msg, i) in warnings"
        :key="'w' + i"
        class="rounded-md bg-accent-soft/75 px-3 py-1.5 text-xs text-ink"
      >
        <strong class="mr-1.5 font-semibold text-accent">提示</strong>{{ msg }}
      </li>
    </ul>

    <CodeEditor
      ref="editorRef"
      v-model="store.state.sectionDraft"
      :format="format"
      scope="section-preview"
      :section="store.state.previewSection"
      :readonly="!store.state.sectionEditMode"
      :rows="18"
      tall
      placeholder="本部分暂无生成配置。"
      @typing="editErrors = []"
      @save="saveEdit({ closeAfter: false })"
    />

    <div
      v-if="confirmExit"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="section-unsaved-title"
      class="absolute inset-0 z-40 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
      @click.self="confirmExit = false"
    >
      <div class="w-full max-w-sm rounded-2xl border border-line bg-modal p-5 shadow-modal">
        <h3 id="section-unsaved-title" class="text-md font-semibold text-ink-strong">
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
            @click="saveEdit({ closeAfter: true })"
          >
            {{ saving ? "保存中…" : "保存并退出" }}
          </UiButton>
        </div>
      </div>
    </div>
  </UiModal>
</template>

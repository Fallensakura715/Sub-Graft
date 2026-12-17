<script setup>
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { CLIENTS } from "@/shared/model.js";
import { clearSectionOverride } from "@/shared/compiler/ios-general.js";
import CodeEditorModal from "@/components/modals/CodeEditorModal.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import CodeEditor from "@/components/subgraft/CodeEditor.vue";

const store = useSubGraft();
const { t } = useI18n();
const modalRef = ref(null);
const editorRef = ref(null);
const modalTitle = ref(store.state.modal.title);
const saving = ref(false);
const editErrors = ref([]);
let focusTimer = null;

watch(
  () => store.state.modal.title,
  (title) => {
    if (title) modalTitle.value = title;
  },
);

const format = computed(() => CLIENTS[store.state.project.client].ext);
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

function beginEdit() {
  editErrors.value = [];
  store.state.sectionBaseline = store.state.sectionDraft;
  store.state.sectionEditMode = true;
  clearTimeout(focusTimer);
  focusTimer = setTimeout(() => editorRef.value?.focus(), 0);
}

async function saveEdit({ closeAfter = false } = {}) {
  if (
    saving.value ||
    !store.state.sectionEditMode ||
    !store.state.modal.open ||
    store.state.modal.kind !== "section-preview"
  ) return;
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
      modalRef.value?.dismissConfirm();
      editorRef.value?.focusErrors(result.errors);
      return;
    }
    modalRef.value?.dismissConfirm();
  } catch (err) {
    editErrors.value = [err.message];
    modalRef.value?.dismissConfirm();
    store.toast(err.message);
  } finally {
    saving.value = false;
  }
}

async function refresh() {
  editErrors.value = [];
  await store.generateSectionPreview(store.state.previewSection);
  store.toast(t("已重新生成本部分配置。", "Section config regenerated."));
}

async function resetOverride() {
  editErrors.value = [];
  clearSectionOverride(store.cfg.value.sectionOverrides, store.state.previewSection);
  store.save();
  await store.generateSectionPreview(store.state.previewSection);
  store.toast(t("已恢复表单配置。", "Restored form-generated config."));
}

async function copy() {
  if (!store.state.sectionDraft) return;
  try {
    await navigator.clipboard.writeText(store.state.sectionDraft);
    store.toast(t("本部分配置已复制。", "Section config copied."));
  } catch (err) {
    store.toast(err.message || t("复制失败", "Copy failed"));
  }
}

function discardAndClose() {
  if (store.state.sectionEditMode) {
    store.state.sectionDraft = store.state.sectionBaseline;
    store.state.sectionEditMode = false;
  }
  store.closeModal();
}

onBeforeUnmount(() => {
  clearTimeout(focusTimer);
});
</script>

<template>
  <CodeEditorModal
    ref="modalRef"
    :title="modalTitle"
    :editing="store.state.sectionEditMode"
    :dirty="dirty"
    :busy="saving"
    title-id="section-unsaved-title"
    @save="saveEdit"
    @discard="discardAndClose"
  >
    <template #header-before>
      <template v-if="!store.state.sectionEditMode">
        <UiButton
          v-if="overridden"
          variant="ghost"
          size="sm"
          @click="resetOverride"
        >
          {{ t("恢复表单配置", "Restore Form Config") }}
        </UiButton>
        <UiButton
          variant="ghost"
          size="sm"
          icon-only
          :title="t('重新生成', 'Regenerate')"
          :aria-label="t('重新生成', 'Regenerate')"
          @click="refresh"
        >
          <UiIcon name="refresh" :size="15" />
        </UiButton>
        <UiButton
          variant="ghost"
          size="sm"
          icon-only
          :disabled="!store.state.sectionDraft"
          :title="t('复制', 'Copy')"
          :aria-label="t('复制', 'Copy')"
          @click="copy"
        >
          <UiIcon name="copy" :size="15" />
        </UiButton>
      </template>
    </template>

    <template #header-readonly-action>
      <UiButton
        variant="soft-primary"
        size="sm"
        :disabled="!store.state.sectionDraft || previewErrors.length > 0"
        :title="t('修改本部分配置', 'Edit this section')"
        @click="beginEdit"
      >
        <UiIcon name="edit" :size="14" />
        <span>{{ t("修改", "Edit") }}</span>
      </UiButton>
    </template>

    <ul v-if="errors.length || warnings.length" class="space-y-1.5">
      <li
        v-for="(msg, i) in errors"
        :key="'e' + i"
        class="rounded-md border border-danger/25 bg-danger-soft px-3 py-1.5 text-xs text-danger"
      >
        <strong class="mr-1.5 font-semibold">{{ t("错误", "Error") }}</strong>{{ msg }}
      </li>
      <li
        v-for="(msg, i) in warnings"
        :key="'w' + i"
        class="rounded-md bg-accent-soft/75 px-3 py-1.5 text-xs text-ink"
      >
        <strong class="mr-1.5 font-semibold text-accent">{{ t("提示", "Notice") }}</strong>{{ msg }}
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
      :placeholder="t('本部分暂无生成配置。', 'No generated config for this section.')"
      @typing="editErrors = []"
      @save="saveEdit({ closeAfter: false })"
    />
  </CodeEditorModal>
</template>

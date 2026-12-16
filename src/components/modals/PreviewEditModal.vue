<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { CLIENTS } from "@/shared/model.js";
import CodeEditorModal from "@/components/modals/CodeEditorModal.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import CodeEditor from "@/components/subgraft/CodeEditor.vue";

const props = defineProps({
  initialPreview: { type: Object, default: null },
});

const store = useSubGraft();
const { t } = useI18n();
const modalRef = ref(null);
const editorRef = ref(null);
const modalTitle = ref(store.state.modal.title);
const editing = ref(!props.initialPreview);
const preview = ref(props.initialPreview ?? store.state.compileResult);
const baseline = ref(props.initialPreview?.text ?? store.state.previewDraft);
const draft = ref(baseline.value);
const errors = ref([]);
const saving = ref(false);
let focusTimer = null;

watch(
  () => store.state.modal.title,
  (title) => {
    if (title) modalTitle.value = title;
  },
);

const format = computed(() => CLIENTS[store.state.project.client].ext);
const dirty = computed(() => editing.value && draft.value !== baseline.value);

async function copyLink() {
  try {
    await store.copyPullLink();
  } catch (err) {
    store.toast(err.message);
  }
}

async function beginEdit() {
  editing.value = true;
  await nextTick();
  editorRef.value?.focus();
}

async function save({ closeAfter = false } = {}) {
  if (!editing.value || saving.value) return;
  if (!dirty.value) {
    if (closeAfter) store.closeModal();
    return;
  }
  saving.value = true;
  errors.value = [];
  try {
    const submitted = draft.value;
    const result = await store.savePreviewEdit(submitted, {
      closeModal: false,
      initialPreview: preview.value,
      baselineText: baseline.value,
    });
    if (result?.errors?.length) {
      errors.value = result.errors;
      modalRef.value?.dismissConfirm();
      editorRef.value?.focusErrors(result.errors);
      return;
    }
    preview.value = result;
    baseline.value = result.text;
    modalRef.value?.dismissConfirm();
    // Loading the reverse-sync module may have yielded to another edit.
    if (draft.value !== submitted) return;
    draft.value = result.text;
    if (closeAfter) store.closeModal();
  } catch (err) {
    errors.value = [err.message];
    modalRef.value?.dismissConfirm();
    store.toast(err.message);
  } finally {
    saving.value = false;
  }
}

onMounted(() => {
  if (editing.value) focusTimer = setTimeout(() => editorRef.value?.focus(), 0);
});

onBeforeUnmount(() => {
  clearTimeout(focusTimer);
});
</script>

<template>
  <CodeEditorModal
    ref="modalRef"
    :title="modalTitle"
    :editing="editing"
    :dirty="dirty"
    :busy="saving"
    track-dirty
    title-id="preview-unsaved-title"
    @save="save"
    @discard="store.closeModal()"
  >
    <template #header-before>
      <UiButton
        v-if="!editing"
        variant="ghost"
        size="sm"
        icon-only
        :disabled="!store.pullUrl.value"
        :title="t('复制链接', 'Copy Link')"
        :aria-label="t('复制链接', 'Copy Link')"
        @click="copyLink"
      >
        <UiIcon name="copy" :size="15" />
      </UiButton>
    </template>

    <template #header-readonly-action>
      <UiButton
        variant="soft-primary"
        size="sm"
        :disabled="!draft"
        @click="beginEdit"
      >
        <UiIcon name="edit" :size="14" />
        <span>{{ t("编辑", "Edit") }}</span>
      </UiButton>
    </template>

    <ul v-if="errors.length" class="space-y-1.5">
      <li
        v-for="(msg, i) in errors"
        :key="i"
        class="rounded-md border border-danger/25 bg-danger-soft px-3 py-1.5 text-xs text-danger"
      >
        <strong class="mr-1.5 font-semibold">{{ t("错误", "Error") }}</strong>{{ msg }}
      </li>
    </ul>

    <CodeEditor
      ref="editorRef"
      v-model="draft"
      :format="format"
      scope="preview"
      :readonly="!editing"
      :rows="20"
      tall
      :placeholder="editing ? t('在此编辑完整配置。', 'Edit the full config here.') : t('暂无生成配置。', 'No generated config yet.')"
      @typing="errors = []"
      @save="save({ closeAfter: false })"
    />
  </CodeEditorModal>
</template>

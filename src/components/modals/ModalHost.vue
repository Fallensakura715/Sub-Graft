<script setup>
import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
  provide,
  ref,
  watch,
} from "vue";
import { useStudio } from "@/stores";

const MODAL_CLOSE_DELAY_MS = 220;

const SourceModal = defineAsyncComponent(() => import("./SourceModal.vue"));
const BackendModal = defineAsyncComponent(() => import("./BackendModal.vue"));
const NodesModal = defineAsyncComponent(() => import("./NodesModal.vue"));
const RulePickerModal = defineAsyncComponent(() => import("./RulePickerModal.vue"));
const SectionPreviewModal = defineAsyncComponent(() => import("./SectionPreviewModal.vue"));
const CompiledPreviewModal = defineAsyncComponent(() => import("./CompiledPreviewModal.vue"));
const TurnstileModal = defineAsyncComponent(() => import("./TurnstileModal.vue"));
const ExportModal = defineAsyncComponent(() => import("./ExportModal.vue"));
const SaveTemplateModal = defineAsyncComponent(() => import("./SaveTemplateModal.vue"));
const ResetTemplateModal = defineAsyncComponent(() => import("./ResetTemplateModal.vue"));
const TemplatePickerModal = defineAsyncComponent(() => import("./TemplatePickerModal.vue"));
const AddItemModal = defineAsyncComponent(() => import("./AddItemModal.vue"));
const EncryptedBackupModal = defineAsyncComponent(() => import("./EncryptedBackupModal.vue"));
const QrModal = defineAsyncComponent(() => import("./QrModal.vue"));
const PreviewEditModal = defineAsyncComponent(() => import("./PreviewEditModal.vue"));

const store = useStudio();
const modalOpen = computed(() => store.state.modal.open);
const renderedKind = ref("");
const renderedProps = ref({});
const renderSeq = ref(0);
let unmountTimer = null;

provide("studio-modal-open", modalOpen);

watch(
  [
    () => store.state.modal.open,
    () => store.state.modal.kind,
    () => store.state.modal.props,
  ],
  ([isOpen, kind, modalProps]) => {
    clearTimeout(unmountTimer);
    unmountTimer = null;
    if (isOpen && kind) {
      renderedKind.value = kind;
      renderedProps.value = { ...(modalProps || {}) };
      renderSeq.value += 1;
    } else if (renderedKind.value) {
      unmountTimer = setTimeout(() => {
        unmountTimer = null;
        if (!store.state.modal.open) {
          renderedKind.value = "";
          renderedProps.value = {};
        }
      }, MODAL_CLOSE_DELAY_MS);
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  clearTimeout(unmountTimer);
  unmountTimer = null;
});
</script>

<template>
  <template v-if="renderedKind">
    <SourceModal
      v-if="renderedKind === 'source'"
      :key="renderSeq"
      :index="renderedProps.index ?? -1"
    />
    <BackendModal
      v-else-if="renderedKind === 'backend'"
      :key="renderSeq"
      :index="renderedProps.index ?? -1"
    />
    <NodesModal
      v-else-if="renderedKind === 'nodes'"
      :key="renderSeq"
      :mode="renderedProps.mode || 'view'"
      :index="renderedProps.index"
    />
    <RulePickerModal
      v-else-if="renderedKind === 'rule-picker'"
      :key="renderSeq"
    />
    <SectionPreviewModal
      v-else-if="renderedKind === 'section-preview'"
      :key="renderSeq"
    />
    <CompiledPreviewModal
      v-else-if="renderedKind === 'compiled-preview'"
      :key="renderSeq"
      :text="renderedProps.text || ''"
    />
    <TurnstileModal v-else-if="renderedKind === 'turnstile'" :key="renderSeq" v-bind="renderedProps" />
    <ExportModal
      v-else-if="renderedKind === 'export'"
      :key="renderSeq"
    />
    <SaveTemplateModal
      v-else-if="renderedKind === 'save-template'"
      :key="renderSeq"
    />
    <ResetTemplateModal
      v-else-if="renderedKind === 'reset-template'"
      :key="renderSeq"
    />
    <TemplatePickerModal
      v-else-if="renderedKind === 'template-picker'"
      :key="renderSeq"
    />
    <AddItemModal
      v-else-if="renderedKind === 'add-item'"
      :key="renderSeq"
      :target="renderedProps.target"
      :index="renderedProps.index ?? 0"
    />
    <EncryptedBackupModal
      v-else-if="renderedKind === 'encrypted-export'"
      :key="renderSeq"
      mode="export"
    />
    <EncryptedBackupModal
      v-else-if="renderedKind === 'encrypted-import'"
      :key="renderSeq"
      mode="import"
    />
    <QrModal
      v-else-if="renderedKind === 'qr'"
      :key="renderSeq"
      :url="renderedProps.url || ''"
    />
    <PreviewEditModal
      v-else-if="renderedKind === 'preview-edit'"
      :key="renderSeq"
    />
  </template>
</template>

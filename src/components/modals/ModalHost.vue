<script setup>
import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
  provide,
  ref,
  watch,
} from "vue";
import { useSubGraft } from "@/stores";
import { TurnstileModal } from "./turnstile-component.js";

const MODAL_CLOSE_DELAY_MS = 220;

const SourceModal = defineAsyncComponent(() => import("./SourceModal.vue"));
const BackendModal = defineAsyncComponent(() => import("./BackendModal.vue"));
const BackendWelcomeModal = defineAsyncComponent(() => import("./BackendWelcomeModal.vue"));
const NodesModal = defineAsyncComponent(() => import("./NodesModal.vue"));
const RulePickerModal = defineAsyncComponent(() => import("./RulePickerModal.vue"));
const SectionPreviewModal = defineAsyncComponent(() => import("./SectionPreviewModal.vue"));
const ExportModal = defineAsyncComponent(() => import("./ExportModal.vue"));
const SaveTemplateModal = defineAsyncComponent(() => import("./SaveTemplateModal.vue"));
const ResetTemplateModal = defineAsyncComponent(() => import("./ResetTemplateModal.vue"));
const TemplatePickerModal = defineAsyncComponent(() => import("./TemplatePickerModal.vue"));
const AddItemModal = defineAsyncComponent(() => import("./AddItemModal.vue"));
const QrModal = defineAsyncComponent(() => import("./QrModal.vue"));
const PreviewEditModal = defineAsyncComponent(() => import("./PreviewEditModal.vue"));
const BackupModal = defineAsyncComponent(() => import("./BackupModal.vue"));

const store = useSubGraft();
const modalOpen = computed(() => store.state.modal.open);
const renderedKind = ref("");
const renderedProps = ref({});
const renderSeq = ref(0);
let unmountTimer = null;

provide("subgraft-modal-open", modalOpen);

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
      :source-id="renderedProps.sourceId"
    />
    <BackendModal
      v-else-if="renderedKind === 'backend'"
      :key="renderSeq"
      :index="renderedProps.index ?? -1"
    />
    <BackendWelcomeModal
      v-else-if="renderedKind === 'backend-welcome'"
      :key="renderSeq"
      :prefill-url="renderedProps.prefillUrl"
    />
    <NodesModal
      v-else-if="renderedKind === 'nodes'"
      :key="renderSeq"
      :mode="renderedProps.mode || 'view'"
      :index="renderedProps.index"
      :initial-client="renderedProps.initialClient"
    />
    <RulePickerModal
      v-else-if="renderedKind === 'rule-picker'"
      :key="renderSeq"
    />
    <SectionPreviewModal
      v-else-if="renderedKind === 'section-preview'"
      :key="renderSeq"
    />
    <TurnstileModal v-else-if="renderedKind === 'turnstile' && TurnstileModal" :key="renderSeq" v-bind="renderedProps" />
    <ExportModal
      v-else-if="renderedKind === 'export'"
      :key="renderSeq"
      :manage="renderedProps.manage"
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
    <QrModal
      v-else-if="renderedKind === 'qr'"
      :key="renderSeq"
      :url="renderedProps.url || ''"
    />
    <PreviewEditModal
      v-else-if="renderedKind === 'preview-edit'"
      :key="renderSeq"
      :initial-preview="renderedProps.initialPreview"
    />
    <BackupModal
      v-else-if="renderedKind === 'backup'"
      :key="renderSeq"
      :initial-tab="renderedProps.initialTab || 'export'"
    />
  </template>
</template>

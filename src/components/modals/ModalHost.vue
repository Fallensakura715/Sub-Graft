<script setup>
import { defineAsyncComponent } from "vue";
import { useStudio } from "@/stores";

const SourceModal = defineAsyncComponent(() => import("./SourceModal.vue"));
const BackendModal = defineAsyncComponent(() => import("./BackendModal.vue"));
const NodesModal = defineAsyncComponent(() => import("./NodesModal.vue"));
const RulePickerModal = defineAsyncComponent(() => import("./RulePickerModal.vue"));
const SectionPreviewModal = defineAsyncComponent(() => import("./SectionPreviewModal.vue"));
const ConversionPreviewModal = defineAsyncComponent(() => import("./ConversionPreviewModal.vue"));
const ExportModal = defineAsyncComponent(() => import("./ExportModal.vue"));
const SaveTemplateModal = defineAsyncComponent(() => import("./SaveTemplateModal.vue"));
const ResetTemplateModal = defineAsyncComponent(() => import("./ResetTemplateModal.vue"));
const TemplatePickerModal = defineAsyncComponent(() => import("./TemplatePickerModal.vue"));
const AddItemModal = defineAsyncComponent(() => import("./AddItemModal.vue"));
const EncryptedBackupModal = defineAsyncComponent(() => import("./EncryptedBackupModal.vue"));
const QrModal = defineAsyncComponent(() => import("./QrModal.vue"));
const PreviewEditModal = defineAsyncComponent(() => import("./PreviewEditModal.vue"));

const store = useStudio();
</script>

<template>
  <template v-if="store.state.modal.open">
    <SourceModal
      v-if="store.state.modal.kind === 'source'"
      :index="store.state.modal.props.index ?? -1"
    />
    <BackendModal
      v-else-if="store.state.modal.kind === 'backend'"
      :index="store.state.modal.props.index ?? -1"
    />
    <NodesModal
      v-else-if="store.state.modal.kind === 'nodes'"
      :mode="store.state.modal.props.mode || 'view'"
      :index="store.state.modal.props.index"
    />
    <RulePickerModal v-else-if="store.state.modal.kind === 'rule-picker'" />
    <SectionPreviewModal v-else-if="store.state.modal.kind === 'section-preview'" />
    <ConversionPreviewModal
      v-else-if="store.state.modal.kind === 'conversion-preview'"
      :text="store.state.modal.props.text || ''"
    />
    <ExportModal v-else-if="store.state.modal.kind === 'export'" />
    <SaveTemplateModal v-else-if="store.state.modal.kind === 'save-template'" />
    <ResetTemplateModal v-else-if="store.state.modal.kind === 'reset-template'" />
    <TemplatePickerModal v-else-if="store.state.modal.kind === 'template-picker'" />
    <AddItemModal
      v-else-if="store.state.modal.kind === 'add-item'"
      :target="store.state.modal.props.target"
      :index="store.state.modal.props.index ?? 0"
    />
    <EncryptedBackupModal
      v-else-if="store.state.modal.kind === 'encrypted-export'"
      mode="export"
    />
    <EncryptedBackupModal
      v-else-if="store.state.modal.kind === 'encrypted-import'"
      mode="import"
    />
    <QrModal
      v-else-if="store.state.modal.kind === 'qr'"
      :url="store.state.modal.props.url || ''"
    />
    <PreviewEditModal v-else-if="store.state.modal.kind === 'preview-edit'" />
  </template>
</template>

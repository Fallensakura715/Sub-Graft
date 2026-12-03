<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useSubGraft } from "@/stores";
import { subscriptionNodes } from "@/stores/subgraft/subscriptions.js";
import { CLIENTS } from "@/shared/model.js";
import { readUpload } from "@/utils/backup.js";
import CodeEditorModal from "@/components/modals/CodeEditorModal.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import CodeEditor from "@/components/subgraft/CodeEditor.vue";

const props = defineProps({
  mode: { type: String, default: "import" }, // import | view
  index: { type: Number, default: undefined },
});

const store = useSubGraft();
const modalRef = ref(null);
const editorRef = ref(null);
const baseline = ref("");
const text = ref("");
const busy = ref(false);
const importError = ref("");
const importWarnings = ref([]);
const sourceClient = ref("");
const canSync = ref(false);
let focusTimer = null;

const client = computed(() => store.state.project.client);
const format = computed(() => CLIENTS[client.value].ext);
const dirty = computed(() => text.value !== baseline.value);

const modalTitle = computed(() => {
  if (props.mode === "import") {
    return "导入节点";
  }
  const sourceName =
    props.index === undefined
      ? "全部"
      : store.state.project.subscriptions[props.index]?.name || "订阅";
  return `${sourceName} · 节点文件`;
});

const syncNotice = computed(() => {
  if (props.mode !== "import") return "";
  if (sourceClient.value && CLIENTS[sourceClient.value]) {
    return `当前显示来自 ${CLIENTS[sourceClient.value].name} 的手动导入节点，同步后将应用到 ${CLIENTS[client.value].name}。`;
  }
  if (canSync.value) {
    return `${CLIENTS[client.value].name} 尚未应用这些导入节点，点击同步可重新应用到多端。`;
  }
  return "";
});

async function uploadFile() {
  const content = await readUpload(".yaml,.yml,.json,.conf,.txt");
  if (content !== null) text.value = content;
}

async function save({ closeAfter = false, force = false } = {}) {
  if (busy.value) return;
  if (!dirty.value && !(force && canSync.value)) {
    if (closeAfter) store.closeModal();
    return;
  }
  busy.value = true;
  try {
    await store.saveNodesFromEditor(text.value, props.index, {
      closeModal: closeAfter,
      mode: props.mode,
    });
    baseline.value = text.value;
    if (!closeAfter && props.mode === "import") {
      const draft = await store.getManualImportDraft(store.state.project.client);
      importError.value = draft.error;
      importWarnings.value = draft.warnings;
      sourceClient.value = draft.sourceClient;
      canSync.value = draft.canSync;
    }
    modalRef.value?.dismissConfirm();
  } catch (err) {
    modalRef.value?.dismissConfirm();
    store.toast(err.message);
  } finally {
    busy.value = false;
  }
}

async function doExport() {
  try {
    await store.exportNodes(props.index);
  } catch (err) {
    store.toast(err.message);
  }
}

watch(
  () => {
    const activeClient = store.state.project.client;
    if (props.mode === "import") {
      return {
        client: activeClient,
        sharedText: store.state.manualNodesText || "",
        savedText: store.state.manualNodesTextByClient?.[activeClient] || "",
        savedError: store.state.manualNodesErrorsByClient?.[activeClient] || "",
        savedWarnings: (store.state.manualNodesWarningsByClient?.[activeClient] || []).join("\n"),
        allManualNodes: Object.keys(CLIENTS).map((id) => store.manualNodes(id)),
      };
    }
    return {
      client: activeClient,
      nodes:
        props.index === undefined
          ? store.cfg.value.nodes
          : subscriptionNodes(
              store.state.project.subscriptions[props.index],
              activeClient,
            ),
    };
  },
  async (payload, _previous, onCleanup) => {
    if (busy.value) return;
    let active = true;
    onCleanup(() => {
      active = false;
    });
    if (props.mode === "import") {
      const draft = await store.getManualImportDraft(payload.client);
      if (!active || busy.value) return;
      importError.value = draft.error;
      importWarnings.value = draft.warnings;
      sourceClient.value = draft.sourceClient;
      canSync.value = draft.canSync;
      if (dirty.value) return;
      text.value = draft.text;
      baseline.value = draft.text;
      return;
    }
    if (dirty.value) return;
    const nextText = await store.nodesText(payload.nodes);
    if (!active || dirty.value || busy.value) return;
    importError.value = "";
    importWarnings.value = [];
    sourceClient.value = "";
    canSync.value = false;
    text.value = nextText;
    baseline.value = nextText;
  },
  { immediate: true },
);

onMounted(() => {
  focusTimer = setTimeout(() => editorRef.value?.focus(), 0);
});

onBeforeUnmount(() => {
  clearTimeout(focusTimer);
});
</script>

<template>
  <CodeEditorModal
    ref="modalRef"
    :title="modalTitle"
    :dirty="dirty"
    :busy="busy"
    track-dirty
    title-id="nodes-unsaved-title"
    :save-title="mode === 'import' ? '解析并保存 (Ctrl+S)' : '保存节点 (Ctrl+S)'"
    :save-aria-label="mode === 'import' ? '解析并保存' : '保存节点'"
    :unsaved-message="
      mode === 'import'
        ? '是否在退出前解析并导入当前节点内容？'
        : '是否在退出前保存对节点文件的修改？'
    "
    :save-and-exit-label="mode === 'import' ? '解析并退出' : '保存并退出'"
    @save="save"
    @discard="store.closeModal()"
  >
    <template #header-before>
      <UiButton
        v-if="mode === 'import'"
        variant="ghost"
        size="sm"
        title="从本地文件导入"
        @click="uploadFile"
      >
        <UiIcon name="upload" :size="14" />
        <span>选择文件</span>
      </UiButton>
      <UiButton
        v-if="mode === 'view'"
        variant="ghost"
        size="sm"
        title="导出节点文件"
        @click="doExport"
      >
        <UiIcon name="download" :size="14" />
        <span>导出</span>
      </UiButton>
    </template>

    <div
      v-if="mode === 'import' && importError"
      role="status"
      class="flex flex-none items-center justify-between gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-xs leading-relaxed text-warning"
    >
      <span>
        {{ CLIENTS[client].name }} 暂不支持当前导入内容：{{ importError }}（其他兼容客户端已同步，编辑保存后仍会同步到多端）
      </span>
    </div>
    <div
      v-else-if="mode === 'import' && importWarnings.length"
      role="status"
      class="flex flex-none items-center justify-between gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-xs leading-relaxed text-warning"
    >
      <span>{{ importWarnings.join(" ") }}</span>
    </div>
    <div
      v-else-if="mode === 'import' && syncNotice"
      role="status"
      class="flex flex-none items-center justify-between gap-2 rounded-lg border border-accent-border bg-accent-soft px-3 py-2 text-xs leading-relaxed text-accent"
    >
      <span>{{ syncNotice }}</span>
      <UiButton
        variant="soft-primary"
        size="xs"
        class="shrink-0"
        :disabled="busy"
        @click="save({ closeAfter: false, force: true })"
      >
        同步到当前端
      </UiButton>
    </div>

    <CodeEditor
      ref="editorRef"
      v-model="text"
      :format="format"
      scope="node-import"
      :rows="15"
      tall
      placeholder="粘贴原生配置、节点链接或 Base64 节点列表"
      @save="save({ closeAfter: false })"
    />
  </CodeEditorModal>
</template>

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
let focusTimer = null;

const format = computed(() => CLIENTS[store.state.project.client].ext);
const dirty = computed(() => text.value !== baseline.value);

const modalTitle = computed(() => {
  if (props.mode === "import") {
    return `导入 ${CLIENTS[store.state.project.client].name} 节点`;
  }
  const sourceName =
    props.index === undefined
      ? "全部"
      : store.state.project.subscriptions[props.index]?.name || "订阅";
  return `${sourceName} · 节点文件`;
});

async function uploadFile() {
  const content = await readUpload(".yaml,.yml,.json,.conf,.txt");
  if (content !== null) text.value = content;
}

async function save({ closeAfter = false } = {}) {
  if (busy.value) return;
  if (!dirty.value) {
    if (closeAfter) store.closeModal();
    return;
  }
  busy.value = true;
  try {
    await store.saveNodesFromEditor(text.value, props.index, {
      closeModal: closeAfter,
    });
    baseline.value = text.value;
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

if (props.mode === "view") {
  watch(
    () =>
      props.index === undefined
        ? store.cfg.value.nodes
        : subscriptionNodes(
            store.state.project.subscriptions[props.index],
            store.state.project.client,
          ),
    async (nodes, _previous, onCleanup) => {
      if (dirty.value || busy.value) return;
      let active = true;
      onCleanup(() => {
        active = false;
      });
      const nextText = await store.nodesText(nodes);
      if (!active || dirty.value || busy.value) return;
      text.value = nextText;
      baseline.value = nextText;
    },
    { immediate: true },
  );
}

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

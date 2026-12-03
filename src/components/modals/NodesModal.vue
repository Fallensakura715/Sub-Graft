<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useSubGraft } from "@/stores";
import { subscriptionNodes } from "@/stores/subgraft/subscriptions.js";
import {
  CLIENTS,
  excludesSubscriptionNodes,
  usesRemoteSubscriptions,
} from "@/shared/model.js";
import { readUpload } from "@/utils/backup.js";
import CodeEditorModal from "@/components/modals/CodeEditorModal.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiSelect from "@/components/ui/UiSelect.vue";
import CodeEditor from "@/components/subgraft/CodeEditor.vue";

const props = defineProps({
  mode: { type: String, default: "import" }, // import | view
  index: { type: Number, default: undefined },
  initialClient: { type: String, default: "" },
});

const CLIENT_ENTRIES = Object.entries(CLIENTS);
const IMPORT_FORMAT_OPTIONS = [
  ["uri", "节点链接 (URL / URI)"],
  ["base64", "Base64"],
  ...CLIENT_ENTRIES.map(([id, info]) => [id, `${info.name} (.${info.ext})`]),
];

const IMPORT_PLACEHOLDERS = {
  uri: "每行粘贴一条节点分享链接（支持 vless://、vmess://、ss://、trojan://、hysteria2://、tuic:// 等）",
  base64: "粘贴 Base64 编码的节点订阅内容",
  mihomo: "粘贴 Mihomo / Clash 节点配置（包含 proxies: 或节点列表）",
  singbox: "粘贴 sing-box 出站配置（包含 outbounds 数组或单节点 JSON）",
  xray: "粘贴 Xray 出站配置（包含 outbounds 数组或单节点 JSON）",
  loon: "粘贴 Loon [Proxy] 配置段或节点行",
  quantumultx: "粘贴 Quantumult X [server_local] 配置段或节点行",
  shadowrocket: "粘贴 Shadowrocket [Proxy] 配置段或节点行",
};

const IMPORT_ACCEPT = {
  uri: ".txt,.yaml,.yml,.json,.conf",
  base64: ".txt",
  mihomo: ".yaml,.yml,.txt",
  singbox: ".json,.txt",
  xray: ".json,.txt",
  loon: ".conf,.txt",
  quantumultx: ".conf,.txt",
  shadowrocket: ".conf,.txt",
};

const store = useSubGraft();
const modalRef = ref(null);
const editorRef = ref(null);
const baseline = ref("");
const text = ref("");
const busy = ref(false);
const hydrating = ref(false);
const inputFormat = ref(store.state.manualNodesInputFormat || "uri");
const baselineFormat = ref(inputFormat.value);
const viewClient = ref(
  props.initialClient && Object.hasOwn(CLIENTS, props.initialClient)
    ? props.initialClient
    : store.state.project.client,
);
const pendingSwitchClient = ref("");
let focusTimer = null;
let hydrateSeq = 0;

const viewConfig = computed(() => store.state.project.clients[viewClient.value]);
const isRemoteMode = computed(
  () =>
    props.mode === "view" &&
    usesRemoteSubscriptions(viewClient.value, viewConfig.value),
);
const isManualOnlyMode = computed(
  () =>
    props.mode === "view" &&
    props.index === undefined &&
    excludesSubscriptionNodes(viewClient.value, viewConfig.value),
);
const isEditable = computed(() => props.mode === "import" || !isRemoteMode.value);

const editorFormat = computed(() => {
  if (props.mode === "import") {
    return Object.hasOwn(CLIENTS, inputFormat.value)
      ? CLIENTS[inputFormat.value].ext
      : "text";
  }
  return CLIENTS[viewClient.value].ext;
});

const editorPlaceholder = computed(() => {
  if (props.mode === "import") {
    return IMPORT_PLACEHOLDERS[inputFormat.value] || IMPORT_PLACEHOLDERS.uri;
  }
  if (isRemoteMode.value) return "暂无远程订阅链接或手动导入节点";
  if (isManualOnlyMode.value) return "暂无手动导入节点（订阅节点在客户端配置）";
  return "暂无节点，可先添加订阅或点击「导入节点」";
});

const dirty = computed(() => {
  if (!isEditable.value) return false;
  if (props.mode === "import") {
    return (
      text.value !== baseline.value ||
      (Boolean(text.value.trim()) && inputFormat.value !== baselineFormat.value)
    );
  }
  return text.value !== baseline.value;
});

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

const nodeFile = computed(() => {
  if (props.mode !== "view") {
    return { mode: "inline", text: "", remoteCount: 0, localCount: 0 };
  }
  return store.nodeFileContent(viewClient.value, { index: props.index });
});

const manualSyncSummary = computed(() => {
  const synced = [];
  const unsupported = [];
  for (const [id, info] of CLIENT_ENTRIES) {
    if (store.manualNodes(id).length > 0) synced.push(info.name);
    else if (store.state.manualNodesErrorsByClient?.[id]) unsupported.push(info.name);
  }
  return { synced, unsupported };
});

const hasAnyManualNodes = computed(() => manualSyncSummary.value.synced.length > 0);

const viewManualError = computed(() =>
  props.mode === "view" && props.index === undefined
    ? store.state.manualNodesErrorsByClient?.[viewClient.value] || ""
    : "",
);

const viewManualWarnings = computed(() =>
  props.mode === "view" && props.index === undefined
    ? store.state.manualNodesWarningsByClient?.[viewClient.value] || []
    : [],
);

const clientTabs = computed(() =>
  CLIENT_ENTRIES.map(([id, info]) => {
    const config = store.state.project.clients[id];
    const remote = usesRemoteSubscriptions(id, config);
    const manualOnly = props.index === undefined && excludesSubscriptionNodes(id, config);
    const hasError =
      props.index === undefined && Boolean(store.state.manualNodesErrorsByClient?.[id]);
    let badge = "";
    if (remote) {
      const subCount =
        props.index === undefined
          ? store.state.project.subscriptions.filter((s) => s?.url).length
          : store.state.project.subscriptions[props.index]?.url
            ? 1
            : 0;
      badge = subCount ? `远程 · ${subCount}` : "远程";
    } else if (manualOnly) {
      const count = store.manualNodes(id).length;
      badge = count ? `仅手动 · ${count}` : "仅手动";
    } else {
      const count =
        props.index === undefined
          ? (config?.nodes || []).length
          : (subscriptionNodes(store.state.project.subscriptions[props.index], id) || []).length;
      badge = String(count);
    }
    return {
      id,
      name: info.name,
      remote,
      badge,
      hasError,
    };
  }),
);

const canCopy = computed(() => Boolean(text.value.trim()));
const canExport = computed(() => {
  if (props.mode !== "view") return false;
  return nodeFile.value.mode === "inline" || nodeFile.value.mode === "manual"
    ? nodeFile.value.localCount > 0
    : Boolean(nodeFile.value.text.trim());
});

async function uploadFile() {
  const accept = IMPORT_ACCEPT[inputFormat.value] || ".yaml,.yml,.json,.conf,.txt";
  const content = await readUpload(accept);
  if (content !== null) text.value = content;
}

function openNodeFilesModal() {
  if (busy.value) return;
  const preferred = store.manualNodes(store.state.project.client).length
    ? store.state.project.client
    : CLIENT_ENTRIES.find(([id]) => store.manualNodes(id).length > 0)?.[0] ||
      store.state.project.client;
  store.openModal("nodes", "全部 · 节点文件", {
    mode: "view",
    initialClient: preferred,
  });
}

async function copyNodeFile() {
  if (!text.value.trim()) return;
  try {
    await navigator.clipboard.writeText(text.value);
    store.toast("节点文件已复制。");
  } catch (err) {
    store.toast(err.message || "复制失败");
  }
}

async function doExport() {
  try {
    await store.exportNodes(props.index, viewClient.value);
  } catch (err) {
    store.toast(err.message);
  }
}

function selectViewClient(nextId) {
  if (busy.value || nextId === viewClient.value) return;
  if (dirty.value) {
    pendingSwitchClient.value = nextId;
    return;
  }
  viewClient.value = nextId;
}

function discardAndSwitchClient() {
  const target = pendingSwitchClient.value;
  pendingSwitchClient.value = "";
  if (!target) return;
  baseline.value = text.value;
  viewClient.value = target;
}

async function saveAndSwitchClient() {
  const target = pendingSwitchClient.value;
  if (!target) return;
  const ok = await save({ closeAfter: false });
  if (ok) {
    pendingSwitchClient.value = "";
    viewClient.value = target;
  }
}

async function save({ closeAfter = false } = {}) {
  if (busy.value || !isEditable.value) return false;
  if (!dirty.value) {
    if (closeAfter) store.closeModal();
    return true;
  }
  busy.value = true;
  try {
    await store.saveNodesFromEditor(text.value, props.index, {
      closeModal: closeAfter,
      mode: props.mode,
      ...(props.mode === "import"
        ? { inputFormat: inputFormat.value }
        : { client: viewClient.value }),
    });
    baseline.value = text.value;
    if (props.mode === "import") {
      baselineFormat.value = inputFormat.value;
    }
    modalRef.value?.dismissConfirm();
    return true;
  } catch (err) {
    modalRef.value?.dismissConfirm();
    store.toast(err.message);
    return false;
  } finally {
    busy.value = false;
  }
}

// Keep import modal synchronized with stored manual import raw text
watch(
  () => {
    if (props.mode !== "import") return null;
    return {
      sharedText: store.state.manualNodesText || "",
      savedFormat: store.state.manualNodesInputFormat || "uri",
    };
  },
  async (payload, _prev, onCleanup) => {
    if (!payload || busy.value) return;
    let active = true;
    onCleanup(() => {
      active = false;
    });
    if (dirty.value) return;
    if (payload.sharedText) {
      text.value = payload.sharedText;
      baseline.value = payload.sharedText;
      inputFormat.value = payload.savedFormat;
      baselineFormat.value = payload.savedFormat;
      return;
    }
    const draft = await store.getManualImportDraft(store.state.project.client);
    if (!active || dirty.value || busy.value) return;
    const nextFormat =
      draft.sourceClient && Object.hasOwn(CLIENTS, draft.sourceClient)
        ? draft.sourceClient
        : payload.savedFormat;
    text.value = draft.text;
    baseline.value = draft.text;
    inputFormat.value = nextFormat;
    baselineFormat.value = nextFormat;
  },
  { immediate: true },
);

// Keep view modal editor synced with active viewClient node file
watch(
  () => (props.mode === "view" ? { client: viewClient.value, text: nodeFile.value.text } : null),
  (payload, previous) => {
    if (!payload || busy.value) return;
    const switchedClient = previous && payload.client !== previous.client;
    if (!switchedClient && dirty.value) return;
    text.value = payload.text;
    baseline.value = payload.text;
  },
  { immediate: true },
);

// Lazy hydrate uncached subscription nodes when viewing an inline client
watch(
  () =>
    props.mode === "view"
      ? {
          client: viewClient.value,
          remote: isRemoteMode.value,
          manualOnly: isManualOnlyMode.value,
          index: props.index,
        }
      : null,
  async (payload, _prev, onCleanup) => {
    if (!payload || payload.remote || payload.manualOnly) {
      hydrating.value = false;
      return;
    }
    const needsFetch =
      payload.index === undefined
        ? store.hasUncachedSubscriptionSources(payload.client)
        : Boolean(
            store.state.project.subscriptions[payload.index]?.url &&
              !Array.isArray(
                subscriptionNodes(
                  store.state.project.subscriptions[payload.index],
                  payload.client,
                ),
              ),
          );
    if (!needsFetch) {
      hydrating.value = false;
      return;
    }
    const seq = ++hydrateSeq;
    let active = true;
    onCleanup(() => {
      active = false;
    });
    hydrating.value = true;
    try {
      await store.ensureSubscriptionNodes({
        client: payload.client,
        force: false,
        silent: true,
      });
    } finally {
      if (active && seq === hydrateSeq) hydrating.value = false;
    }
  },
  { immediate: true },
);

onMounted(() => {
  if (isEditable.value) {
    focusTimer = setTimeout(() => editorRef.value?.focus(), 0);
  }
});

onBeforeUnmount(() => {
  clearTimeout(focusTimer);
});
</script>

<template>
  <CodeEditorModal
    ref="modalRef"
    :title="modalTitle"
    :editing="isEditable"
    :dirty="dirty"
    :busy="busy"
    track-dirty
    title-id="nodes-unsaved-title"
    :save-title="mode === 'import' ? '解析并导入 (Ctrl+S)' : '保存节点 (Ctrl+S)'"
    :save-aria-label="mode === 'import' ? '解析并导入' : '保存节点'"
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
      <template v-if="mode === 'import'">
        <UiButton
          variant="ghost"
          size="sm"
          title="从本地文件导入"
          @click="uploadFile"
        >
          <UiIcon name="upload" :size="14" />
          <span>选择文件</span>
        </UiButton>
        <UiButton
          v-if="hasAnyManualNodes && !dirty"
          variant="ghost"
          size="sm"
          title="在节点文件中查看各客户端源文件"
          @click="openNodeFilesModal"
        >
          <UiIcon name="code" :size="14" />
          <span>节点文件</span>
        </UiButton>
      </template>

      <template v-else>
        <UiButton
          variant="ghost"
          size="sm"
          icon-only
          :disabled="!canCopy"
          title="复制节点文件"
          aria-label="复制节点文件"
          @click="copyNodeFile"
        >
          <UiIcon name="copy" :size="14" />
        </UiButton>
        <UiButton
          variant="ghost"
          size="sm"
          :disabled="!canExport"
          title="导出节点文件"
          @click="doExport"
        >
          <UiIcon name="download" :size="14" />
          <span>导出</span>
        </UiButton>
      </template>
    </template>

    <!-- Import mode: source format picker + sync summary -->
    <template v-if="mode === 'import'">
      <div class="flex flex-none flex-wrap items-center gap-2.5">
        <label class="flex items-center gap-2 text-xs font-medium text-muted">
          <span class="shrink-0">来源格式</span>
          <UiSelect
            v-model="inputFormat"
            :options="IMPORT_FORMAT_OPTIONS"
            size="sm"
            aria-label="导入节点来源格式"
            class="w-48"
            :disabled="busy"
          />
        </label>
        <span class="text-xs text-muted">
          解析后自动同步到各兼容客户端，可在左侧「节点文件」切换查看各端源文件。
        </span>
      </div>

      <div
        v-if="!dirty && (manualSyncSummary.synced.length || manualSyncSummary.unsupported.length)"
        role="status"
        class="flex flex-none flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed"
        :class="
          manualSyncSummary.unsupported.length
            ? 'border-warning/30 bg-warning-soft text-warning'
            : 'border-accent-border bg-accent-soft text-accent'
        "
      >
        <span>
          <template v-if="manualSyncSummary.synced.length === CLIENT_ENTRIES.length">
            已同步至全部 {{ CLIENT_ENTRIES.length }} 个客户端。
          </template>
          <template v-else>
            已同步至 {{ manualSyncSummary.synced.join("、") || "无" }}<template v-if="manualSyncSummary.unsupported.length">（{{ manualSyncSummary.unsupported.join("、") }} 暂不支持）</template>。
          </template>
        </span>
        <UiButton
          variant="soft-primary"
          size="xs"
          class="shrink-0"
          @click="openNodeFilesModal"
        >
          查看各端源文件
        </UiButton>
      </div>
    </template>

    <!-- View mode: 6-client switcher + inline/remote status -->
    <template v-else>
      <div
        role="tablist"
        aria-label="选择要查看的客户端源文件"
        class="scrollbar-none flex flex-none items-center gap-1 overflow-x-auto pb-0.5"
      >
        <button
          v-for="tab in clientTabs"
          :key="tab.id"
          type="button"
          role="tab"
          :aria-selected="viewClient === tab.id"
          :class="[
            'inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 ease-subgraft',
            viewClient === tab.id
              ? 'border-accent-border bg-accent-soft text-accent'
              : 'border-transparent bg-canvas text-muted hover:bg-hover hover:text-ink-strong',
          ]"
          @click="selectViewClient(tab.id)"
        >
          <span>{{ tab.name }}</span>
          <span
            :class="[
              'rounded-sm px-1.5 py-0.5 text-2xs tabular-nums',
              viewClient === tab.id
                ? 'bg-surface/80 text-accent'
                : 'bg-segment-track text-muted',
            ]"
          >
            {{ tab.badge }}
          </span>
          <span
            v-if="tab.hasError"
            aria-label="存在不支持的手动导入节点"
            title="存在不支持的手动导入节点"
            class="size-1.5 rounded-full bg-warning"
          />
        </button>
      </div>

      <div
        v-if="isRemoteMode"
        role="status"
        class="flex flex-none flex-wrap items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2 text-xs leading-relaxed text-muted"
      >
        <span class="rounded-sm bg-accent-soft px-1.5 py-0.5 font-medium text-accent">
          远程订阅 · 只读
        </span>
        <span class="min-w-0 flex-1">
          <template v-if="index !== undefined">
            {{ CLIENTS[viewClient].name }} 未开启「内嵌节点」，当前显示该订阅的远程配置段。
          </template>
          <template v-else>
            {{ CLIENTS[viewClient].name }} 未开启「内嵌节点」，当前显示远程订阅配置段<template v-if="nodeFile.localCount">（含 {{ nodeFile.localCount }} 个手动导入节点）</template>；开启「内嵌节点」后可查看并编辑内联节点。
          </template>
        </span>
      </div>

      <div
        v-else-if="isManualOnlyMode"
        role="status"
        class="flex flex-none flex-wrap items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2 text-xs leading-relaxed text-muted"
      >
        <span class="rounded-sm bg-accent-soft px-1.5 py-0.5 font-medium text-accent">
          仅含手动节点
        </span>
        <span class="min-w-0 flex-1">
          Shadowrocket 已关闭「包含订阅节点」，配置仅嵌入手动导入的单节点；订阅节点请在 Shadowrocket 客户端自行添加。
        </span>
      </div>

      <div
        v-else-if="hydrating"
        role="status"
        class="flex flex-none items-center gap-2 rounded-lg border border-accent-border bg-accent-soft px-3 py-2 text-xs text-accent"
      >
        <UiIcon name="refresh" :size="13" class="animate-spin" />
        <span>正在获取 {{ CLIENTS[viewClient].name }} 的订阅节点…</span>
      </div>

      <div
        v-else-if="viewManualError"
        role="status"
        class="flex flex-none items-center justify-between gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-xs leading-relaxed text-warning"
      >
        <span>
          {{ CLIENTS[viewClient].name }} 暂不支持当前手动导入节点：{{ viewManualError }}
        </span>
      </div>

      <div
        v-else-if="viewManualWarnings.length"
        role="status"
        class="flex flex-none items-center justify-between gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-xs leading-relaxed text-warning"
      >
        <span>{{ viewManualWarnings.join(" ") }}</span>
      </div>
    </template>

    <CodeEditor
      ref="editorRef"
      v-model="text"
      :format="editorFormat"
      scope="node-import"
      :readonly="!isEditable"
      :rows="15"
      tall
      :placeholder="editorPlaceholder"
      @save="save({ closeAfter: false })"
    />

    <!-- Unsaved changes prompt when switching clients inside view mode -->
    <div
      v-if="pendingSwitchClient"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="nodes-switch-client-title"
      class="absolute inset-0 z-40 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
    >
      <div class="w-full max-w-sm rounded-2xl border border-line bg-modal p-5 shadow-modal">
        <h3 id="nodes-switch-client-title" class="text-md font-semibold text-ink-strong">
          切换客户端前有未保存修改
        </h3>
        <p class="mt-1.5 text-sm leading-relaxed text-muted">
          是否在切换到 {{ CLIENTS[pendingSwitchClient]?.name }} 前保存对 {{ CLIENTS[viewClient].name }} 节点文件的修改？
        </p>
        <div class="mt-5 flex flex-wrap items-center justify-end gap-2">
          <UiButton
            variant="ghost"
            size="sm"
            :disabled="busy"
            @click="pendingSwitchClient = ''"
          >
            继续编辑
          </UiButton>
          <UiButton
            variant="danger-tint"
            size="sm"
            :disabled="busy"
            @click="discardAndSwitchClient"
          >
            放弃并切换
          </UiButton>
          <UiButton
            variant="primary"
            size="sm"
            :disabled="busy"
            @click="saveAndSwitchClient"
          >
            {{ busy ? "保存中…" : "保存并切换" }}
          </UiButton>
        </div>
      </div>
    </div>
  </CodeEditorModal>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { subscriptionNodes, useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { useSlidingIndicator } from "@/composables/use-sliding-indicator.js";
import {
  CLIENTS,
  excludesSubscriptionNodes,
  usesRemoteSubscriptions,
} from "@/shared/model.js";
import { saveNodeDraft } from "@/utils/node-draft.js";
import CodeEditorModal from "@/components/modals/CodeEditorModal.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiSegmented from "@/components/ui/UiSegmented.vue";
import CodeEditor from "@/components/subgraft/CodeEditor.vue";

const props = defineProps({
  manualOnly: { type: Boolean, default: false },
  index: { type: Number, default: undefined },
  initialClient: { type: String, default: "" },
});

const CLIENT_ENTRIES = Object.entries(CLIENTS);

const store = useSubGraft();
const { t } = useI18n();

const modalRef = ref(null);
const editorRef = ref(null);
const baseline = ref("");
const text = ref("");
const busy = ref(false);
const hydrating = ref(false);
const manualOnly = ref(props.index == null && props.manualOnly);
const viewClient = ref(
  props.initialClient && Object.hasOwn(CLIENTS, props.initialClient)
    ? props.initialClient
    : store.state.project.client,
);
const pendingSwitch = ref(null);
const contentRef = ref(null);
const switchDialogRef = ref(null);
const tabListRef = ref(null);
const tabBtnRefs = new Map();
function setTabBtnRef(id, el) {
  if (el) tabBtnRefs.set(id, el);
  else tabBtnRefs.delete(id);
}
let switchPreviousFocusEl = null;
let focusTimer = null;
let hydrateSeq = 0;

const viewConfig = computed(() => store.state.project.clients[viewClient.value]);
const isRemoteMode = computed(
  () => !manualOnly.value && usesRemoteSubscriptions(viewClient.value, viewConfig.value),
);
const isManualOnlyMode = computed(
  () => manualOnly.value || (props.index == null && excludesSubscriptionNodes(viewClient.value, viewConfig.value)),
);
const isCombinedReadonly = computed(
  () => props.index == null && !isRemoteMode.value && !isManualOnlyMode.value &&
    store.hasEmbeddedSubscriptionNodes(viewClient.value),
);
const isEditable = computed(() => !isRemoteMode.value && !isCombinedReadonly.value);
const dirty = computed(() => isEditable.value && text.value !== baseline.value);

const editorPlaceholder = computed(() => {
  if (manualOnly.value) return t("暂无手动节点", "No manual nodes yet");
  if (isRemoteMode.value) return t("暂无远程订阅链接或手动导入节点", "No remote subscription links or manually imported nodes yet");
  if (isManualOnlyMode.value) return t("暂无手动导入节点（订阅节点在客户端配置）", "No manually imported nodes yet (configure subscriptions in the client)");
  return t("暂无节点，可先添加订阅或点击「导入节点」", "No nodes yet. Add a subscription or click Import Nodes.");
});

const scopeLabel = (manual) => manual ? t("手动节点", "Manual Nodes") : t("全部节点", "All Nodes");
const modalTitle = computed(() => {
  const sourceName = props.index == null
    ? scopeLabel(manualOnly.value)
    : store.state.project.subscriptions[props.index]?.name || t("订阅", "Subscription");
  return t(`${sourceName} · 节点文件`, `${sourceName} · Node File`);
});

let baselineSource = "";
const viewedSource = computed(() => {
  const source = props.index == null ? null : store.state.project.subscriptions[props.index];
  return source ? JSON.stringify([source.id, source.url]) : "";
});

const nodeFile = computed(() =>
  store.nodeFileContent(viewClient.value, {
    index: props.index,
    editing: true,
    manualOnly: manualOnly.value,
  }),
);

const clientTabs = computed(() =>
  CLIENT_ENTRIES.map(([id, info]) => {
    const config = store.state.project.clients[id];
    let badge;
    if (manualOnly.value) {
      badge = String(store.manualNodes(id).length);
    } else if (usesRemoteSubscriptions(id, config)) {
      const subCount =
        props.index === undefined
          ? store.state.project.subscriptions.filter((s) => s?.url).length
          : store.state.project.subscriptions[props.index]?.url
            ? 1
            : 0;
      badge = subCount ? t(`远程 · ${subCount}`, `Remote · ${subCount}`) : t("远程", "Remote");
    } else if (props.index == null && excludesSubscriptionNodes(id, config)) {
      const count = store.manualNodes(id).length;
      badge = count ? t(`仅手动 · ${count}`, `Manual · ${count}`) : t("仅手动", "Manual");
    } else {
      const count =
        props.index === undefined
          ? (config?.nodes || []).length
          : (subscriptionNodes(store.state.project.subscriptions[props.index], id) || []).length;
      badge = String(count);
    }
    return { id, name: info.name, badge };
  }),
);

const tabIndicator = useSlidingIndicator(
  tabListRef,
  () => tabBtnRefs.get(viewClient.value) || null,
  () => [manualOnly.value, viewClient.value, clientTabs.value.map((t) => `${t.id}:${t.badge}`).join("|")],
);

const canCopy = computed(() => Boolean(text.value.trim()));
const canExport = computed(() => {
  if (dirty.value || busy.value || nodeFile.value.mergeError) return false;
  return nodeFile.value.mode === "inline" || nodeFile.value.mode === "manual"
    ? nodeFile.value.localCount > 0
    : Boolean(nodeFile.value.text.trim());
});

async function copyNodeFile() {
  if (!text.value.trim()) return;
  try {
    await navigator.clipboard.writeText(text.value);
    store.toast(t("节点文件已复制。", "Node file copied."));
  } catch (err) {
    store.toast(err.message || t("复制失败", "Copy failed"));
  }
}

async function doExport() {
  try {
    await store.exportNodes(props.index, viewClient.value, { manualOnly: manualOnly.value });
  } catch (err) {
    store.toast(err.message);
  }
}

function selectView(client, manual) {
  if (busy.value || pendingSwitch.value) return;
  if (client === viewClient.value && manual === manualOnly.value) return;
  if (dirty.value) {
    pendingSwitch.value = { client, manual };
    return;
  }
  viewClient.value = client;
  manualOnly.value = manual;
}

async function finishSwitch(saveFirst) {
  const target = pendingSwitch.value;
  if (!target || busy.value) return;
  const ok = !saveFirst || await save();
  pendingSwitch.value = null;
  if (!ok) return;
  viewClient.value = target.client;
  manualOnly.value = target.manual;
}

function onTabKeydown(event, index) {
  if (event.altKey || event.ctrlKey || event.metaKey || busy.value) return;
  const tabs = clientTabs.value;
  const positions = {
    ArrowRight: (index + 1) % tabs.length,
    ArrowLeft: (index + tabs.length - 1) % tabs.length,
    Home: 0,
    End: tabs.length - 1,
  };
  if (!Object.hasOwn(positions, event.key)) return;
  event.preventDefault();
  const next = tabs[positions[event.key]].id;
  selectView(next, manualOnly.value);
  if (!pendingSwitch.value) tabBtnRefs.get(next)?.focus();
}

async function revealClient() {
  await nextTick();
  tabBtnRefs.get(viewClient.value)?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

async function save({ closeAfter = false } = {}) {
  if (busy.value || !isEditable.value) return false;
  if (!dirty.value) {
    if (closeAfter) store.closeModal();
    return true;
  }
  busy.value = true;
  try {
    const saved = await saveNodeDraft({
      text, baseline, viewClient, nodeFile,
      index: props.index, manualOnly: manualOnly.value, commit: store.saveNodesFromEditor,
      sourceChanged: baselineSource !== viewedSource.value,
    });
    modalRef.value?.dismissConfirm();
    if (!saved) return false;
    if (closeAfter) store.closeModal();
    return true;
  } catch (err) {
    modalRef.value?.dismissConfirm();
    store.toast(err.message);
    return false;
  } finally {
    busy.value = false;
  }
}

watch(
  () => ({ client: viewClient.value, manual: manualOnly.value, text: nodeFile.value.text, source: viewedSource.value }),
  (payload, previous) => {
    if (busy.value) return;
    const switched = !previous || payload.client !== previous.client || payload.manual !== previous.manual;
    if (!switched && dirty.value) return;
    if (switched) void revealClient();
    text.value = payload.text;
    baseline.value = payload.text;
    baselineSource = payload.source;
  },
  { immediate: true },
);

// Lazy hydrate uncached subscription nodes when viewing an inline client
watch(
  () => ({
    client: viewClient.value,
    remote: isRemoteMode.value,
    manualOnly: isManualOnlyMode.value,
    index: props.index,
  }),
  async (payload, _prev, onCleanup) => {
    if (payload.remote || payload.manualOnly) {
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

function handleBeforeClose() {
  if (pendingSwitch.value) {
    if (!busy.value) pendingSwitch.value = null;
    return false;
  }
  return true;
}

watch(
  () => Boolean(pendingSwitch.value),
  (open) => {
    if (contentRef.value) contentRef.value.inert = open;
  },
  { flush: "sync" },
);

watch(
  () => Boolean(pendingSwitch.value),
  async (open) => {
    if (open) {
      switchPreviousFocusEl =
        typeof document !== "undefined" && document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      await nextTick();
      if (!pendingSwitch.value) return;
      const target =
        switchDialogRef.value?.querySelector("button:not([disabled])") ||
        switchDialogRef.value;
      target?.focus?.({ preventScroll: true });
    } else {
      const restore = switchPreviousFocusEl;
      switchPreviousFocusEl = null;
      await nextTick();
      if (pendingSwitch.value) return;
      const active = typeof document !== "undefined" ? document.activeElement : null;
      const focusLost =
        !active || active === document.body || active.tagName === "DIALOG";
      if (focusLost && restore && restore.isConnected && !restore.closest("[inert]")) {
        restore.focus?.({ preventScroll: true });
      }
    }
  },
);

function onSwitchConfirmKeydown(event) {
  if (event.key !== "Tab" || !switchDialogRef.value) return;
  const focusables = Array.from(
    switchDialogRef.value.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  );
  if (!focusables.length) {
    event.preventDefault();
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  if (event.shiftKey) {
    if (active === first || !switchDialogRef.value.contains(active)) {
      event.preventDefault();
      last.focus({ preventScroll: true });
    }
  } else if (active === last || !switchDialogRef.value.contains(active)) {
    event.preventDefault();
    first.focus({ preventScroll: true });
  }
}

function onWindowKeydown(event) {
  if (!pendingSwitch.value) return;
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    if (!busy.value) pendingSwitch.value = null;
    return;
  }
  if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "s") {
    event.preventDefault();
    event.stopPropagation();
  }
}

onMounted(() => {
  window.addEventListener("keydown", onWindowKeydown, true);
  if (isEditable.value) {
    focusTimer = setTimeout(() => editorRef.value?.focus(), 0);
  }
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onWindowKeydown, true);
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
    :save-title="t('保存节点 (Ctrl+S)', 'Save Nodes (Ctrl+S)')"
    :save-aria-label="t('保存节点', 'Save Nodes')"
    :unsaved-message="t('是否在退出前保存对节点文件的修改？', 'Save changes to the node file before closing?')"
    :before-close="handleBeforeClose"
    :overlay-open="Boolean(pendingSwitch)"
    @save="save"
    @discard="store.closeModal()"
  >
    <template #header-before>
      <UiButton
        variant="ghost"
        size="sm"
        icon-only
        :disabled="!canCopy"
        :title="t('复制节点文件', 'Copy node file')"
        :aria-label="t('复制节点文件', 'Copy node file')"
        @click="copyNodeFile"
      >
        <UiIcon name="copy" :size="14" />
      </UiButton>
      <UiButton
        variant="ghost"
        size="sm"
        :disabled="!canExport"
        :title="t('导出节点文件', 'Export node file')"
        @click="doExport"
      >
        <UiIcon name="download" :size="14" />
        <span>{{ t("导出", "Export") }}</span>
      </UiButton>
    </template>

    <div ref="contentRef" :inert="Boolean(pendingSwitch)" class="flex min-h-0 flex-1 flex-col gap-1.5">
      <div class="flex-none overflow-x-auto pb-0.5">
        <div
          ref="tabListRef"
          role="tablist"
          :aria-label="t('选择要查看的客户端源文件', 'Select client node file to view')"
          class="relative isolate inline-flex items-center gap-0.5 rounded-[9px] bg-segment-track/85 p-[3px]"
        >
          <span
            aria-hidden="true"
            :style="tabIndicator.style.value"
            :class="[
              'pointer-events-none absolute top-0 left-0 z-0 rounded-sm bg-segment-thumb shadow-segment-thumb',
              tabIndicator.visible.value ? 'opacity-100' : 'opacity-0',
              tabIndicator.animate.value
                ? 'transition-[transform,width,height,opacity] duration-200 ease-subgraft'
                : '',
            ]"
          />
          <button
            v-for="(tab, i) in clientTabs"
            :key="tab.id"
            :ref="(el) => setTabBtnRef(tab.id, el)"
            type="button"
            role="tab"
            :aria-selected="viewClient === tab.id"
            :tabindex="viewClient === tab.id ? 0 : -1"
            :disabled="busy"
            :class="[
              'relative z-10 inline-flex min-h-7 shrink-0 items-center gap-1.5 rounded-sm border-0 bg-transparent px-2.5 py-1 text-xs whitespace-nowrap transition-colors duration-150 ease-subgraft',
              viewClient === tab.id
                ? 'font-semibold text-segment-ink'
                : 'font-medium text-muted hover:text-ink-strong',
            ]"
            @click="selectView(tab.id, manualOnly)"
            @keydown="onTabKeydown($event, i)"
          >
            <span>{{ tab.name }}</span>
            <span
              :class="[
                'rounded-sm px-1.5 py-0.5 text-2xs tabular-nums',
                viewClient === tab.id
                  ? 'bg-segment-track/70 text-ink-strong'
                  : 'bg-surface/65 text-muted',
              ]"
            >
              {{ tab.badge }}
            </span>
          </button>
        </div>
      </div>

      <div v-if="index == null" class="flex flex-none flex-wrap items-center gap-x-3 gap-y-1">
        <UiSegmented
          compact
          :model-value="manualOnly"
          :label="t('节点范围', 'Node scope')"
          :options="[[false, scopeLabel(false)], [true, scopeLabel(true)]]"
          :disabled="busy"
          @update:model-value="selectView(viewClient, $event)"
        />
        <span v-if="manualOnly" class="text-xs text-muted">
          {{ t(`仅修改 ${CLIENTS[viewClient].name} 的手动节点。`, `Edits affect only ${CLIENTS[viewClient].name} manual nodes.`) }}
        </span>
      </div>

      <div
        v-if="isRemoteMode"
        role="status"
        class="flex flex-none flex-wrap items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2 text-xs leading-relaxed text-muted"
      >
        <span class="rounded-sm bg-accent-soft px-1.5 py-0.5 font-medium text-accent">
          {{ t("远程订阅 · 只读", "Remote · Read-only") }}
        </span>
        <span class="min-w-0 flex-1">
          <template v-if="index !== undefined">
            {{ t(`${CLIENTS[viewClient].name} 当前处于「远程订阅链接」模式，显示该订阅的远程配置段。`, `${CLIENTS[viewClient].name} is in Remote Subscription mode. Showing the remote subscription entry.`) }}
          </template>
          <template v-else>
            {{
              t(
                `${CLIENTS[viewClient].name} 当前处于「远程订阅链接」模式，显示远程订阅配置段${nodeFile.localCount ? `（含 ${nodeFile.localCount} 个手动导入节点）` : ""}。切换到「手动节点」可单独编辑。`,
                `${CLIENTS[viewClient].name} is in Remote Subscription mode. Showing remote subscription entries${nodeFile.localCount ? ` (plus ${nodeFile.localCount} manual node(s))` : ""}. Switch to Manual Nodes to edit them separately.`,
              )
            }}
          </template>
        </span>
      </div>

      <div
        v-else-if="!manualOnly && isManualOnlyMode"
        role="status"
        class="flex flex-none flex-wrap items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2 text-xs leading-relaxed text-muted"
      >
        <span class="rounded-sm bg-accent-soft px-1.5 py-0.5 font-medium text-accent">
          {{ t("仅含手动节点", "Manual Nodes Only") }}
        </span>
        <span class="min-w-0 flex-1">
          {{ t("Shadowrocket 当前处于「仅含手动节点」模式，配置仅嵌入手动导入的单节点；订阅节点请在 Shadowrocket 客户端自行添加，或切换到「包含订阅节点」。", "Shadowrocket is in Manual Nodes Only mode. Only manually imported nodes are embedded; add subscriptions in Shadowrocket or switch to Include Subscription Nodes.") }}
        </span>
      </div>

      <div
        v-else-if="hydrating"
        role="status"
        class="flex flex-none items-center gap-2 rounded-lg border border-accent-border bg-accent-soft px-3 py-2 text-xs text-accent"
      >
        <UiIcon name="refresh" :size="13" class="animate-spin" />
        <span>{{ t(`正在获取 ${CLIENTS[viewClient].name} 的订阅节点…`, `Fetching subscription nodes for ${CLIENTS[viewClient].name}…`) }}</span>
      </div>

      <div
        v-else-if="isCombinedReadonly"
        role="status"
        class="flex flex-none flex-wrap items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2 text-xs leading-relaxed text-muted"
      >
        <span class="rounded-sm bg-accent-soft px-1.5 py-0.5 font-medium text-accent">
          {{ t("汇总视图 · 只读", "Combined · Read-only") }}
        </span>
        <span class="min-w-0 flex-1">
          {{ t("汇总文件包含订阅节点。请编辑单个订阅，或切换到「手动节点」单独编辑。", "The combined file includes subscription nodes. Edit an individual subscription or switch to Manual Nodes.") }}
        </span>
      </div>

      <p v-else-if="nodeFile.originalNames" class="flex-none text-xs text-muted">
        {{ t("这里编辑原始节点名，导出和生成配置时才应用前后缀。", "Edit original node names here. Prefixes and suffixes apply on export and in generated configs.") }}
      </p>

      <div
        v-if="!hydrating && nodeFile.mergeError"
        role="status"
        class="flex-none rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-xs leading-relaxed text-warning"
      >
        {{ nodeFile.mergeError }}
      </div>

      <CodeEditor
        ref="editorRef"
        v-model="text"
        :client="viewClient"
        :format="CLIENTS[viewClient].ext"
        scope="node-import"
        :readonly="!isEditable"
        :rows="15"
        tall
        :placeholder="editorPlaceholder"
        @save="save({ closeAfter: false })"
      />
    </div>

    <!-- Client and scope changes share the same unsaved-draft guard. -->
    <div
      v-if="pendingSwitch"
      ref="switchDialogRef"
      role="alertdialog"
      aria-modal="true"
      tabindex="-1"
      aria-labelledby="nodes-switch-client-title"
      class="absolute inset-0 z-40 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px] focus:outline-none"
      @keydown="onSwitchConfirmKeydown"
    >
      <div class="w-full max-w-sm rounded-2xl border border-line bg-modal p-5 shadow-modal">
        <h3 id="nodes-switch-client-title" class="text-md font-semibold text-ink-strong">
          {{ t("切换前有未保存的修改", "Unsaved Changes Before Switching") }}
        </h3>
        <p class="mt-1.5 text-sm leading-relaxed text-muted">
          {{ t(`切换前要保存对 ${CLIENTS[viewClient].name} 节点文件的修改吗？`, `Save changes to the ${CLIENTS[viewClient].name} node file before switching?`) }}
        </p>
        <div class="mt-5 flex flex-wrap items-center justify-end gap-2">
          <UiButton
            variant="ghost"
            size="sm"
            :disabled="busy"
            @click="pendingSwitch = null"
          >
            {{ t("继续编辑", "Keep Editing") }}
          </UiButton>
          <UiButton
            variant="danger-tint"
            size="sm"
            :disabled="busy"
            @click="finishSwitch(false)"
          >
            {{ t("放弃并切换", "Discard & Switch") }}
          </UiButton>
          <UiButton
            variant="primary"
            size="sm"
            :disabled="busy"
            @click="finishSwitch(true)"
          >
            {{ busy ? t("保存中…", "Saving…") : t("保存并切换", "Save & Switch") }}
          </UiButton>
        </div>
      </div>
    </div>
  </CodeEditorModal>
</template>

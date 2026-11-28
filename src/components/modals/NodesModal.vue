<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useStudio } from "@/stores";
import { CLIENTS } from "@/shared/model.js";
import { readUpload } from "@/utils/backup.js";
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

const props = defineProps({
  mode: { type: String, default: "import" }, // import | view
  index: { type: Number, default: undefined },
});

const store = useStudio();
const editorRef = ref(null);
const baseline = ref("");
const text = ref("");
const busy = ref(false);
const confirmExit = ref(false);

const format = computed(() => CLIENTS[store.state.project.client].ext);
const currentEditorTheme = computed(() => store.prefs.value.editorTheme || "auto");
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

function selectTheme(id, close) {
  store.prefs.value.editorTheme = id;
  store.save({ immediatePersist: true });
  close();
}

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
    if (closeAfter) {
      await store.saveNodesFromEditor(text.value, props.index);
      baseline.value = text.value;
      confirmExit.value = false;
    } else {
      const d = await store.api("/api/parse-nodes", {
        client: store.state.project.client,
        text: text.value,
      });
      if (props.index === undefined || props.index === null) {
        store.cfg.value.nodes = d.nodes;
        if (!store.state.project.subscriptions.some((s) => s.url)) {
          store.cfg.value.backendDefault = false;
          store.cfg.value.templateId ||= "custom";
          if (store.cfg.value.templateId === "custom") {
            store.cfg.value.templateName = "自定义配置";
          }
        }
        store.cfg.value.nodeWarnings = d.warnings;
      } else {
        const s = store.state.project.subscriptions[props.index];
        if (s) {
          (s.nodesByClient ??= {})[store.state.project.client] = d.nodes;
          (s.nodeCounts ??= {})[store.state.project.client] = d.nodes.length;
        }
        store.cfg.value.nodes = store.state.project.subscriptions.flatMap(
          (item) => item.nodesByClient?.[store.state.project.client] || [],
        );
      }
      baseline.value = text.value;
      confirmExit.value = false;
      store.save({ immediatePersist: true });
      store.toast(`已保存 ${d.nodes.length} 个节点。`);
    }
  } catch (err) {
    confirmExit.value = false;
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

function requestClose() {
  if (busy.value) return;
  if (confirmExit.value) {
    confirmExit.value = false;
    return;
  }
  if (!dirty.value) {
    store.closeModal();
    return;
  }
  confirmExit.value = true;
}

function discardAndClose() {
  confirmExit.value = false;
  store.closeModal();
}

function onWindowKeydown(event) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    confirmExit.value ||
    !(event.ctrlKey || event.metaKey) ||
    event.altKey ||
    event.key.toLowerCase() !== "s"
  ) {
    return;
  }
  event.preventDefault();
  void save({ closeAfter: false });
}

onMounted(async () => {
  window.addEventListener("keydown", onWindowKeydown);
  if (props.mode === "view") {
    const nodes =
      props.index === undefined
        ? store.cfg.value.nodes
        : store.state.project.subscriptions[props.index]?.nodesByClient?.[
            store.state.project.client
          ] || [];
    const initial = await store.nodesText(nodes);
    text.value = initial;
    baseline.value = initial;
  }
  setTimeout(() => editorRef.value?.focus(), 0);
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onWindowKeydown);
});
</script>

<template>
  <UiModal open editor :title="modalTitle" @close="requestClose">
    <template #header-actions>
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
        :variant="dirty ? 'soft-primary' : 'ghost'"
        size="sm"
        icon-only
        class="relative"
        :disabled="busy || !dirty"
        :title="mode === 'import' ? '解析并保存 (Ctrl+S)' : '保存节点 (Ctrl+S)'"
        :aria-label="mode === 'import' ? '解析并保存' : '保存节点'"
        @click="save({ closeAfter: false })"
      >
        <UiIcon name="save" :size="16" />
        <span
          v-if="dirty"
          aria-hidden="true"
          class="absolute top-1 right-1 size-1.5 rounded-full bg-accent"
        />
      </UiButton>
    </template>

    <CodeEditor
      ref="editorRef"
      v-model="text"
      :format="format"
      scope="node-import"
      :rows="15"
      tall
      placeholder="粘贴当前客户端原生配置或节点列表"
      @save="save({ closeAfter: false })"
    />

    <div
      v-if="confirmExit"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="nodes-unsaved-title"
      class="absolute inset-0 z-40 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
      @click.self="confirmExit = false"
    >
      <div class="w-full max-w-sm rounded-2xl border border-line bg-modal p-5 shadow-modal">
        <h3 id="nodes-unsaved-title" class="text-md font-semibold text-ink-strong">
          有未保存的修改
        </h3>
        <p class="mt-1.5 text-sm leading-relaxed text-muted">
          {{
            mode === "import"
              ? "是否在退出前解析并导入当前节点内容？"
              : "是否在退出前保存对节点文件的修改？"
          }}
        </p>
        <div class="mt-5 flex flex-wrap items-center justify-end gap-2">
          <UiButton
            variant="ghost"
            size="sm"
            :disabled="busy"
            @click="confirmExit = false"
          >
            继续编辑
          </UiButton>
          <UiButton
            variant="danger-tint"
            size="sm"
            :disabled="busy"
            @click="discardAndClose"
          >
            不保存退出
          </UiButton>
          <UiButton
            variant="primary"
            size="sm"
            :disabled="busy"
            @click="save({ closeAfter: true })"
          >
            {{ busy ? "保存中…" : "保存并退出" }}
          </UiButton>
        </div>
      </div>
    </div>
  </UiModal>
</template>

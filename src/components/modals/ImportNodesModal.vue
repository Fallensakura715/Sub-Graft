<script setup>
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { CLIENTS } from "@/shared/model.js";
import { readUpload } from "@/utils/backup.js";
import ClientLogo from "@/components/ui/ClientLogo.vue";
import UiModal from "@/components/ui/UiModal.vue";
import UiSelect from "@/components/ui/UiSelect.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";

const store = useSubGraft();
const { t } = useI18n();
const contentId = useId();
const input = ref(null);
const summary = ref(null);
const text = ref("");
const inputFormat = ref("uri");
const error = ref("");
const busy = ref(false);
const result = ref(null);

const formats = computed(() => [
  ["uri", t("节点链接 (URL / URI)", "Node Links (URL / URI)")],
  ["base64", "Base64"],
  ...Object.entries(CLIENTS).map(([id, info]) => [id, `${info.name} (.${info.ext})`]),
]);

const placeholders = computed(() => ({
  uri: t("每行粘贴一条节点分享链接，如 ss:// 或 vless://。订阅地址请用「添加订阅」。", "Paste one node link per line, e.g. ss:// or vless://. For subscription URLs, use Add Subscription."),
  base64: t("粘贴 Base64 编码的节点订阅内容", "Paste Base64-encoded subscription content"),
  clash: t("粘贴 Clash 的 proxies: 配置段或节点列表", "Paste a Clash proxies: section or node list"),
  singbox: t("粘贴 sing-box 出站或端点 JSON", "Paste sing-box outbound or endpoint JSON"),
  "singbox-lx": t("粘贴 sing-box-lx 出站或端点 JSON", "Paste sing-box-lx outbound or endpoint JSON"),
  xray: t("粘贴 Xray 的 outbounds 数组或单节点 JSON", "Paste Xray outbounds or a single outbound as JSON"),
  loon: t("粘贴 Loon [Proxy] 配置段或节点行", "Paste Loon [Proxy] entries"),
  quantumultx: t("粘贴 Quantumult X [server_local] 配置段或节点行", "Paste Quantumult X [server_local] entries"),
  shadowrocket: t("粘贴 Shadowrocket [Proxy] 配置段或节点行", "Paste Shadowrocket [Proxy] entries"),
}));

const addedClients = computed(() => result.value?.clients.filter((item) => item.added > 0) || []);
watch([text, inputFormat], () => {
  error.value = "";
  store.state.editorDirty = Boolean(text.value.trim());
}, { flush: "sync" });
onBeforeUnmount(() => { store.state.editorDirty = false; });

async function uploadFile() {
  const format = inputFormat.value;
  const before = text.value;
  const ext = CLIENTS[format]?.ext;
  const accept = ext === "yaml" ? ".yaml,.yml,.txt" : ext ? `.${ext},.txt` : ".txt";
  const content = await readUpload(accept);
  if (content !== null && !busy.value && !result.value && inputFormat.value === format && before === text.value) {
    text.value = content;
    input.value?.focus();
  }
}

async function submit() {
  if (busy.value || result.value || !text.value.trim()) return;
  busy.value = true;
  error.value = "";
  try {
    const batch = await store.importManualNodes(text.value, inputFormat.value);
    if (!batch) {
      error.value = t("配置已更改，请重新导入。", "The project changed. Please import again.");
      return;
    }
    text.value = "";
    result.value = batch;
    await nextTick();
    summary.value?.focus();
  } catch (err) {
    error.value = err.message;
  } finally {
    busy.value = false;
  }
}

function onKeydown(event) {
  if (event.defaultPrevented || event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return;
  if (event.key.toLowerCase() !== "s" && !(event.key === "Enter" && event.target === input.value)) return;
  event.preventDefault();
  if (!event.repeat) void submit();
}

async function importAgain() {
  result.value = null;
  await nextTick();
  input.value?.focus();
}

function openNodeFiles() {
  const active = store.state.project.client;
  const preferred = addedClients.value.length ? addedClients.value : result.value.clients.filter((item) => item.duplicates);
  store.openModal("nodes", t("手动节点 · 节点文件", "Manual Nodes · Node File"), {
    manualOnly: true,
    initialClient: preferred.find(({ id }) => id === active)?.id || preferred[0]?.id || active,
  });
}
</script>

<template>
  <UiModal
    open
    :title="t('导入节点', 'Import Nodes')"
    @close="!busy && store.closeModal()"
    @keydown="onKeydown"
  >
    <template v-if="!result">
      <div class="flex flex-col gap-1.5">
        <span class="text-sm font-medium text-ink">{{ t("来源格式", "Source Format") }}</span>
        <UiSelect
          v-model="inputFormat"
          :options="formats"
          :aria-label="t('导入节点来源格式', 'Node import source format')"
          :disabled="busy"
        />
      </div>

      <div class="flex flex-col gap-1.5">
        <div class="flex items-center justify-between gap-2">
          <label :for="contentId" class="text-sm font-medium text-ink">{{ t("节点内容", "Node Content") }}</label>
          <UiButton variant="text" size="xs" :disabled="busy" @click="uploadFile">
            <UiIcon name="upload" :size="14" />
            {{ t("选择文件", "Choose File") }}
          </UiButton>
        </div>
        <textarea
          :id="contentId"
          ref="input"
          v-model="text"
          :placeholder="placeholders[inputFormat]"
          :readonly="busy"
          rows="7"
          spellcheck="false"
          autocomplete="off"
          autocapitalize="off"
          autocorrect="off"
          data-sensitive
          class="subgraft-input h-[clamp(4rem,calc(88dvh-270px),10rem)] resize-y font-mono leading-relaxed"
        />
        <p class="text-xs leading-relaxed text-muted">
          {{ t("由当前后端解析，追加到兼容的客户端，不覆盖已有节点。", "The current backend parses these nodes and appends them to compatible clients without replacing existing nodes.") }}
        </p>
      </div>
      <p v-if="error" role="alert" class="text-sm wrap-anywhere text-danger">{{ error }}</p>
    </template>

    <template v-else>
      <p ref="summary" role="status" tabindex="-1" class="text-sm font-medium text-ink-strong focus:outline-none">
        {{ addedClients.length
          ? t(`已向 ${addedClients.length} 个客户端追加节点，原有节点已保留。`, `Appended nodes to ${addedClients.length} client(s). Existing nodes were kept.`)
          : t("没有新增节点，原有节点已保留。", "No new nodes. Existing nodes were kept.") }}
      </p>
      <p v-if="result.unrecognizedLines" class="text-xs leading-relaxed text-warning">
        {{ t(`有 ${result.unrecognizedLines} 行未能识别或转换，请核对来源格式。`, `${result.unrecognizedLines} line(s) could not be parsed or converted. Check the source format.`) }}
      </p>
      <ul class="divide-y divide-line text-sm">
        <li v-for="item in result.clients" :key="item.id" class="py-2 first:pt-0 last:pb-0">
          <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <span class="inline-flex items-center gap-2">
              <ClientLogo :client="item.id" size="sm" />
              {{ CLIENTS[item.id].name }}
            </span>
            <span v-if="item.error" class="text-xs text-warning">{{ t("已跳过", "Skipped") }}</span>
            <span v-else class="ml-auto flex flex-wrap gap-x-3 text-xs tabular-nums">
              <span v-if="item.duplicates" class="text-muted">{{ t(`重复 ${item.duplicates}`, `${item.duplicates} duplicate(s)`) }}</span>
              <span :class="item.added ? 'text-accent' : 'text-muted'">{{ t(`新增 ${item.added}`, `${item.added} added`) }}</span>
            </span>
          </div>
          <p v-if="item.error || item.warnings?.length" class="mt-1 pl-8 text-xs leading-relaxed wrap-anywhere text-warning">
            {{ item.error || item.warnings.join(" ") }}
          </p>
        </li>
      </ul>
    </template>

    <template #footer>
      <template v-if="!result">
        <UiButton :disabled="busy" @click="store.closeModal()">{{ t("取消", "Cancel") }}</UiButton>
        <UiButton variant="primary" :disabled="busy || !text.trim()" @click="submit">
          {{ busy ? t("导入中…", "Importing…") : t("导入节点", "Import Nodes") }}
        </UiButton>
      </template>
      <template v-else>
        <UiButton @click="importAgain">{{ t("继续导入", "Import More") }}</UiButton>
        <UiButton variant="primary" @click="openNodeFiles">{{ t("查看节点文件", "View Node Files") }}</UiButton>
      </template>
    </template>
  </UiModal>
</template>

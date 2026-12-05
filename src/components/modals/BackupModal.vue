<script setup>
import { computed, onBeforeUnmount, ref, useId } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { readUpload } from "@/utils/backup.js";
import UiModal from "@/components/ui/UiModal.vue";
import UiTabs from "@/components/ui/UiTabs.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiScrollbar from "@/components/ui/UiScrollbar.vue";

const props = defineProps({
  initialTab: { type: String, default: "export" },
});

const store = useSubGraft();
const { t } = useI18n();
const backupTabs = computed(() => [
  ["export", t("导出 Base64", "Export Base64")],
  ["import", t("导入 Base64", "Import Base64")],
]);
const tab = ref(props.initialTab === "import" ? "import" : "export");
const importText = ref("");
const error = ref("");
const copied = ref(false);
let copiedTimer = null;
const exportTextareaRef = ref(null);
const importTextareaRef = ref(null);
const exportId = useId();
const importId = useId();

const encoded = computed(() => {
  void store.state.configRevision;
  return store.createBase64Backup();
});

const sizeLabel = computed(() => {
  const bytes = encoded.value.length;
  return bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${bytes} B`;
});

async function copyEncoded() {
  error.value = "";
  try {
    await store.copyBase64Backup();
    copied.value = true;
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => {
      copiedTimer = null;
      copied.value = false;
    }, 1800);
  } catch (err) {
    error.value = err.message || t("复制失败", "Copy failed");
  }
}

function downloadEncoded() {
  error.value = "";
  try {
    store.exportBase64Backup();
  } catch (err) {
    error.value = err.message || t("导出失败", "Export failed");
  }
}

async function uploadImportFile() {
  error.value = "";
  try {
    const raw = await readUpload(".txt,.b64,.json");
    if (raw === null) return;
    importText.value = raw.trim();
  } catch (err) {
    error.value = err.message || t("读取文件失败", "Failed to read file");
  }
}

function submitImport() {
  error.value = "";
  try {
    store.importBackupText(importText.value);
    store.closeModal();
  } catch (err) {
    error.value = err.message || t("导入失败", "Import failed");
  }
}

onBeforeUnmount(() => {
  clearTimeout(copiedTimer);
  copiedTimer = null;
});
</script>

<template>
  <UiModal
    open
    :title="t('Base64 完整备份', 'Full Base64 Backup')"
    @close="store.closeModal()"
  >
    <UiTabs
      v-model="tab"
      :tabs="backupTabs"
      :aria-label="t('Base64 备份操作', 'Base64 backup actions')"
    />

    <template v-if="tab === 'export'">
      <div class="rounded-lg border border-line bg-canvas/75 px-3 py-2 text-xs leading-relaxed text-muted">
        {{ t("纯 JSON 直接 UTF-8 Base64 编码，包含完整订阅链接、手动节点、6 端配置与客户端凭据；不包含管理令牌、发布链接记录和订阅缓存节点。Base64 未加密，请勿公开分享。", "Plain UTF-8 Base64-encoded JSON containing subscription links, manual nodes, all 6 client configs, and client credentials. Excludes management tokens, published link records, and cached subscription nodes. Base64 is not encrypted—do not share it publicly.") }}
      </div>
      <div class="flex items-center justify-between text-xs text-muted">
        <span>{{ t("备份内容（可直接用任意 Base64 工具解码为 JSON）", "Backup payload (decodable to JSON with any Base64 tool)") }}</span>
        <span class="tabular-nums">{{ sizeLabel }}</span>
      </div>
      <div class="relative">
        <textarea
          :id="exportId"
          :name="exportId"
          ref="exportTextareaRef"
          :value="encoded"
          readonly
          rows="8"
          :aria-label="t('Base64 完整备份内容', 'Full Base64 backup content')"
          class="subgraft-input min-h-40 w-full resize-none bg-canvas font-mono text-xs leading-relaxed break-all"
          @focus="$event.target.select()"
        />
        <UiScrollbar :target="exportTextareaRef" :watch-key="encoded.length" />
      </div>
    </template>

    <template v-else>
      <div class="rounded-lg border border-line bg-canvas/75 px-3 py-2 text-xs leading-relaxed text-muted">
        {{ t("粘贴 Base64 完整备份字符串（或从本地选择备份文件），将覆盖当前工作区的配置、订阅链接和手动节点。", "Paste a full Base64 backup string (or load from a local file). This will overwrite your workspace configs, subscription links, and manual nodes.") }}
      </div>
      <div class="relative">
        <textarea
          :id="importId"
          :name="importId"
          ref="importTextareaRef"
          v-model="importText"
          rows="8"
          :aria-label="t('粘贴 Base64 备份内容', 'Paste Base64 backup content')"
          :placeholder="t('在此粘贴 Base64 备份文本（也支持普通 JSON 备份）', 'Paste Base64 backup text here (standard JSON backups are also supported)')"
          class="subgraft-input min-h-40 w-full resize-y font-mono text-xs leading-relaxed"
          spellcheck="false"
        />
        <UiScrollbar :target="importTextareaRef" :watch-key="importText.length" />
      </div>
      <div>
        <UiButton size="sm" @click="uploadImportFile">
          <UiIcon name="upload" :size="14" />
          <span>{{ t("从文件载入", "Load from File") }}</span>
        </UiButton>
      </div>
    </template>

    <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>

    <template #footer>
      <UiButton @click="store.closeModal()">{{ t("关闭", "Close") }}</UiButton>
      <template v-if="tab === 'export'">
        <UiButton @click="downloadEncoded">
          <UiIcon name="download" :size="14" />
          <span>{{ t("下载文件", "Download File") }}</span>
        </UiButton>
        <UiButton variant="primary" @click="copyEncoded">
          <UiIcon :name="copied ? 'check' : 'copy'" :size="14" />
          <span>{{ copied ? t("已复制", "Copied") : t("复制 Base64", "Copy Base64") }}</span>
        </UiButton>
      </template>
      <template v-else>
        <UiButton
          variant="primary"
          :disabled="!importText.trim()"
          @click="submitImport"
        >
          {{ t("导入备份", "Import Backup") }}
        </UiButton>
      </template>
    </template>
  </UiModal>
</template>

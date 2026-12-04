<script setup>
import { computed, ref, useId } from "vue";
import { useSubGraft } from "@/stores";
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
const tab = ref(props.initialTab === "import" ? "import" : "export");
const importText = ref("");
const error = ref("");
const copied = ref(false);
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
    setTimeout(() => {
      copied.value = false;
    }, 1800);
  } catch (err) {
    error.value = err.message || "复制失败";
  }
}

function downloadEncoded() {
  error.value = "";
  try {
    store.exportBase64Backup();
  } catch (err) {
    error.value = err.message || "导出失败";
  }
}

async function uploadImportFile() {
  error.value = "";
  try {
    const raw = await readUpload(".txt,.b64,.json");
    if (raw === null) return;
    importText.value = raw.trim();
  } catch (err) {
    error.value = err.message || "读取文件失败";
  }
}

function submitImport() {
  error.value = "";
  try {
    store.importBackupText(importText.value);
    store.closeModal();
  } catch (err) {
    error.value = err.message || "导入失败";
  }
}
</script>

<template>
  <UiModal
    open
    title="Base64 完整备份"
    @close="store.closeModal()"
  >
    <UiTabs
      v-model="tab"
      :tabs="[
        ['export', '导出 Base64'],
        ['import', '导入 Base64'],
      ]"
      aria-label="Base64 备份操作"
    />

    <template v-if="tab === 'export'">
      <div class="rounded-lg border border-line bg-canvas/75 px-3 py-2 text-xs leading-relaxed text-muted">
        纯 JSON 直接 UTF-8 Base64 编码，包含完整订阅链接、手动节点、6 端配置与客户端凭据；不包含管理令牌、发布链接记录和订阅缓存节点。Base64 未加密，请勿公开分享。
      </div>
      <div class="flex items-center justify-between text-xs text-muted">
        <span>备份内容（可直接用任意 Base64 工具解码为 JSON）</span>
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
          aria-label="Base64 完整备份内容"
          class="subgraft-input min-h-40 w-full resize-none bg-canvas font-mono text-xs leading-relaxed break-all"
          @focus="$event.target.select()"
        />
        <UiScrollbar :target="exportTextareaRef" :watch-key="encoded.length" />
      </div>
    </template>

    <template v-else>
      <div class="rounded-lg border border-line bg-canvas/75 px-3 py-2 text-xs leading-relaxed text-muted">
        粘贴 Base64 完整备份字符串（或从本地选择备份文件），将覆盖当前工作区的配置、订阅链接和手动节点。
      </div>
      <div class="relative">
        <textarea
          :id="importId"
          :name="importId"
          ref="importTextareaRef"
          v-model="importText"
          rows="8"
          aria-label="粘贴 Base64 备份内容"
          placeholder="在此粘贴 Base64 备份文本（也支持普通 JSON 备份）"
          class="subgraft-input min-h-40 w-full resize-y font-mono text-xs leading-relaxed"
          spellcheck="false"
        />
        <UiScrollbar :target="importTextareaRef" :watch-key="importText.length" />
      </div>
      <div>
        <UiButton size="sm" @click="uploadImportFile">
          <UiIcon name="upload" :size="14" />
          <span>从文件载入</span>
        </UiButton>
      </div>
    </template>

    <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>

    <template #footer>
      <UiButton @click="store.closeModal()">关闭</UiButton>
      <template v-if="tab === 'export'">
        <UiButton @click="downloadEncoded">
          <UiIcon name="download" :size="14" />
          <span>下载文件</span>
        </UiButton>
        <UiButton variant="primary" @click="copyEncoded">
          <UiIcon :name="copied ? 'check' : 'copy'" :size="14" />
          <span>{{ copied ? "已复制" : "复制 Base64" }}</span>
        </UiButton>
      </template>
      <template v-else>
        <UiButton
          variant="primary"
          :disabled="!importText.trim()"
          @click="submitImport"
        >
          导入备份
        </UiButton>
      </template>
    </template>
  </UiModal>
</template>

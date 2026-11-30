<script setup>
import { computed, onMounted, ref } from "vue";
import { useStudio } from "@/stores";
import { clone } from "@/shared/model.js";
import { STORAGE_OPTIONS } from "@/utils/storage.js";
import StorageFields from "@/components/studio/StorageFields.vue";
import UiModal from "@/components/ui/UiModal.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiSelect from "@/components/ui/UiSelect.vue";
import TurnstileModal from "./TurnstileModal.vue";

const store = useStudio();
const pullUrl = store.pullUrl;
const busy = ref(false);
const info = ref(null);
const error = ref("");
const dirty = ref(false);
const challenge = ref("");
const challengeVersion = ref(0);
const storage = ref(store.record.value?.storage || store.storedBackend.value?.storage || "default");
const existingStorage = computed(() => store.record.value?.storage);
const hasPublication = computed(() => Boolean(store.record.value));
const replaceBinding = ref(false);
const creds = ref(store.getBackendStorageDraft(store.storedBackend.value, storage.value));
const editStorage = computed(() => ["s3", "postgres"].includes(storage.value) &&
  (replaceBinding.value || storage.value !== existingStorage.value));
const storageUnavailable = computed(() => editStorage.value && info.value && !info.value.storage.includes(storage.value));
const restoreInput = ref();
const tokenVisible = ref(false);
const confirmTokenRotation = ref(false);
const claimToken = ref("");
const claimLink = ref("");

onMounted(async () => {
  try {
    [info.value, dirty.value] = await Promise.all([store.backendInfo(undefined, true), store.hasUnpublishedChanges()]);
    if (["user", "environment"].includes(existingStorage.value)) {
      const readToken = pullUrl.value?.split("/").at(-1);
      const management = store.record.value.managementToken;
      const result = await store.backendApi("/api/publish/status", { readToken }, { "X-Studio-Management": management });
      store.record.value.storage = result.storage;
      storage.value = result.storage;
    }
  } catch (err) { error.value = err.message; }
});

async function perform(action) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try { await action(); } catch (err) { error.value = err.message; }
  finally { busy.value = false; }
}

function selectStorage() {
  replaceBinding.value = false;
  creds.value = store.getBackendStorageDraft(store.storedBackend.value, storage.value);
}

function publish() {
  return perform(async () => {
    const binding = editStorage.value ? { mode: storage.value, ...creds.value }
      : storage.value === "default" ? { mode: "default" } : undefined;
    try {
      await store.publishConfig(binding, challenge.value);
      selectStorage();
      dirty.value = false;
    } finally {
      challenge.value = "";
      challengeVersion.value++;
    }
  });
}

async function adopt(restore) {
  await restore();
  storage.value = existingStorage.value;
  selectStorage();
  claimToken.value = claimLink.value = "";
  tokenVisible.value = confirmTokenRotation.value = dirty.value = false;
}

function restore(event) {
  const file = event.target.files?.[0];
  if (file) void perform(() => adopt(() => store.restorePublication(file)));
  event.target.value = "";
}

async function copyManagementToken() {
  await navigator.clipboard.writeText(store.record.value.managementToken);
  store.toast("管理 token 已复制");
}

async function rotateManagementToken() {
  await store.manage("rotate-management");
  confirmTokenRotation.value = false;
  tokenVisible.value = true;
}

async function exportKind(mode) {
  try {
    store.closeModal();
    const edited =
      mode === "full" &&
      store.state.page === "preview" &&
      store.state.previewDraft &&
      (store.state.previewVerified ||
        store.state.previewDraft !== store.state.compileResult?.text);
    if (edited) {
      const result = await store.api("/api/compile", {
        client: store.state.project.client,
        config: clone(store.cfg.value),
        mode: "full",
        configText: store.state.previewDraft,
      });
      store.state.compileResult = {
        ...result,
        mode: "full",
        client: store.state.project.client,
      };
      store.state.previewVerified = result.errors.length
        ? ""
        : store.state.previewDraft;
      if (!result.errors.length)
        store.state.compileResult.text = store.state.previewDraft;
    } else {
      await store.generatePreview(mode);
    }
    if (store.state.compileResult?.text && !store.state.compileResult.errors?.length) {
      store.downloadConfig();
    }
  } catch (err) {
    store.toast(err.message);
  }
}
</script>

<template>
  <UiModal open title="发布 / 导出配置" @close="store.closeModal()">
    <label v-if="pullUrl" class="flex flex-col gap-1.5">
      <span class="text-sm font-medium text-ink">客户端拉取链接</span>
      <input :value="pullUrl" readonly class="studio-input bg-canvas font-mono text-xs" />
    </label>
    <p v-if="dirty" class="text-sm text-muted">有未发布更改</p>
    <template v-if="hasPublication">
      <p v-if="!pullUrl" class="text-xs text-muted">已载入发布。可在需要新拉取链接时换发链接。</p>
      <div class="flex flex-wrap gap-2">
        <UiButton v-if="pullUrl" size="sm" @click="perform(store.copyPullLink)">复制链接</UiButton>
        <UiButton size="sm" :disabled="busy" @click="perform(() => store.manage('rotate'))">换发拉取链接</UiButton>
        <UiButton size="sm" :disabled="busy" @click="perform(store.restorePublishedSources)">恢复已发布来源</UiButton>
        <UiButton size="sm" :disabled="busy" @click="perform(store.exportPublication)">导出管理凭据</UiButton>
        <UiButton size="sm" variant="danger-tint" :disabled="busy" @click="perform(() => store.manage('revoke'))">撤销发布</UiButton>
      </div>
      <section class="space-y-2 border-t border-line-subtle pt-3">
        <label class="flex flex-col gap-1.5">
          <span class="text-sm font-medium text-ink">管理 token</span>
          <input :value="store.record.value.managementToken" :type="tokenVisible ? 'text' : 'password'" readonly
            class="studio-input bg-canvas font-mono text-xs" autocomplete="off" />
        </label>
        <div class="flex flex-wrap gap-2">
          <UiButton size="sm" :aria-pressed="tokenVisible" @click="tokenVisible = !tokenVisible">
            {{ tokenVisible ? "隐藏 token" : "显示 token" }}
          </UiButton>
          <UiButton size="sm" @click="perform(copyManagementToken)">复制 token</UiButton>
          <UiButton size="sm" :disabled="busy" @click="confirmTokenRotation = !confirmTokenRotation">换发管理 token</UiButton>
        </div>
        <div v-if="confirmTokenRotation" class="flex flex-wrap items-center gap-2">
          <p class="text-xs text-muted">旧管理 token 和已导出的管理凭据将失效。</p>
          <UiButton size="sm" variant="danger-tint" :disabled="busy" @click="perform(rotateManagementToken)">确认换发</UiButton>
        </div>
      </section>
    </template>
    <details class="group rounded-lg border border-line px-3 py-2.5">
      <summary class="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
        管理另一端已发布的配置
        <UiIcon name="chevron" :size="13" aria-hidden="true" class="shrink-0 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div class="mt-3 space-y-2">
        <p class="text-xs text-muted">导入会载入该客户端的发布配置和订阅来源。</p>
        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium text-ink">管理 token</span>
          <input v-model.trim="claimToken" type="password" class="studio-input font-mono text-xs" autocomplete="off" />
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium text-ink">客户端拉取链接（可选）</span>
          <input v-model.trim="claimLink" type="url" class="studio-input font-mono text-xs" autocomplete="off" />
        </label>
        <div class="flex flex-wrap gap-2">
          <UiButton size="sm" :disabled="busy || !info || !claimToken"
            @click="perform(() => adopt(() => store.claimPublication(claimToken, claimLink)))">导入发布</UiButton>
          <input ref="restoreInput" type="file" accept=".json,application/json" class="hidden" @change="restore" />
          <UiButton size="sm" :disabled="busy || !info" @click="restoreInput.click()">导入凭据文件</UiButton>
        </div>
      </div>
    </details>
    <UiSelect v-model="storage" :options="STORAGE_OPTIONS" aria-label="发布存储" :disabled="busy" @change="selectStorage" />
    <UiButton v-if="hasPublication && !editStorage && ['s3', 'postgres'].includes(storage) && info?.storage.includes(storage)" size="sm"
      :disabled="busy" @click="replaceBinding = true">更换存储或凭据</UiButton>
    <template v-if="editStorage">
      <p class="text-xs text-muted">工坊加密保存访问凭据。公共工坊编译时会读取配置和节点。</p>
      <StorageFields v-model="creds" :mode="storage" :disabled="busy" />
    </template>
    <p v-if="storageUnavailable" class="text-xs text-danger" role="status">此工坊未开放自带存储，请选择默认或切换后端。</p>
    <TurnstileModal v-if="info?.turnstileSiteKey && !hasPublication" :key="challengeVersion" inline
      :site-key="info.turnstileSiteKey" :complete="value => challenge = value" />
    <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
    <template #footer>
      <UiButton @click="exportKind('template')">下载基础模板</UiButton>
      <UiButton @click="exportKind('full')">下载完整配置</UiButton>
      <UiButton @click="store.openModal('encrypted-export', '加密导出工作台')">加密备份项目</UiButton>
      <UiButton variant="primary" :disabled="busy || !info || storageUnavailable || Boolean(info.turnstileSiteKey && !hasPublication && !challenge)" @click="publish">
        {{ hasPublication ? "更新发布" : "发布" }}
      </UiButton>
    </template>
  </UiModal>
</template>

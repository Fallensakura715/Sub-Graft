<script setup>
import { computed, onMounted, ref, watch } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { turnstileUnavailableText } from "@/utils/api.js";
import StorageFields from "@/components/subgraft/StorageFields.vue";
import UiModal from "@/components/ui/UiModal.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiSelect from "@/components/ui/UiSelect.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import { TurnstileModal } from "./turnstile-component.js";

const props = defineProps({ manage: Boolean });
const store = useSubGraft();
const { t, locale } = useI18n();
const storageOptions = computed(() => [
  ["default", t("默认", "Default")],
  ["s3", t("S3 兼容 API", "S3-Compatible API")],
  ["postgres", t("PostgreSQL 数据库 URL", "PostgreSQL Database URL")],
]);
const pullUrl = store.pullUrl;
const busy = ref(false);
const info = ref(null);
const error = ref("");
const challenge = ref("");
const challengeVersion = ref(0);
const asNew = ref(false);
const stale = ref(false);
const storage = ref(store.record.value?.storage || store.storedBackend.value?.storage || "default");
const existingStorage = computed(() => store.record.value?.storage);
const hasPublication = computed(() => Boolean(store.record.value));
const hasActivePublication = computed(() => hasPublication.value && !store.record.value.stale);
const managementToken = computed(() => store.workspaceToken.value || (hasActivePublication.value ? store.record.value.managementToken : ""));
const publishedClients = store.publishedClients;
const needsChallenge = computed(() => Boolean(info.value?.turnstileSiteKey &&
  !store.workspaceToken.value && (!hasPublication.value || asNew.value) && !store.hasVerification()));
const replaceBinding = ref(false);
const creds = ref(store.getBackendStorageDraft(store.storedBackend.value, storage.value));
const editStorage = computed(() => ["s3", "postgres"].includes(storage.value) &&
  (replaceBinding.value || asNew.value || storage.value !== existingStorage.value));
const storageUnavailable = computed(() => editStorage.value && info.value && !info.value.storage.includes(storage.value));
const tokenVisible = ref(false);
const confirmTokenRotation = ref(false);
const actionLabel = computed(() => hasPublication.value && !asNew.value &&
  (store.hasUnpublishedChanges.value || replaceBinding.value || storage.value !== existingStorage.value)
  ? t("更新配置", "Update Config") : t("生成链接", "Generate Link"));

onMounted(() => {
  if (!props.manage) void perform(async () => { info.value = await store.backendInfo(); });
  else if (publishedClients.value.length && !publishedClients.value.some(([id]) => id === store.state.project.client)) {
    store.switchClient(publishedClients.value[0][0]);
  }
});

watch(() => store.state.project.client, () => {
  error.value = "";
  tokenVisible.value = false;
  confirmTokenRotation.value = false;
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
      if (!hasPublication.value || asNew.value || store.hasUnpublishedChanges.value ||
          replaceBinding.value || storage.value !== existingStorage.value) {
        await store.publishConfig(binding, challenge.value, { asNew: asNew.value });
      }
      if (!pullUrl.value) await store.manage("rotate");
      store.closeModal();
    } catch (err) {
      if (hasPublication.value && !asNew.value && err.code === "PUBLICATION_NOT_FOUND") stale.value = true;
      throw err;
    } finally {
      challenge.value = "";
      challengeVersion.value++;
    }
  });
}

async function copyManagementToken() {
  await navigator.clipboard.writeText(managementToken.value);
  store.toast(t("管理令牌已复制", "Management token copied"));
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
      const result = store.validatePreviewExport(store.state.previewDraft);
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
  <UiModal open :title="manage ? t('管理发布', 'Manage Publication') : actionLabel" @close="store.closeModal()">
    <UiSelect v-if="manage && publishedClients.length" :model-value="store.state.project.client"
      :options="publishedClients" client-picker :aria-label="t('已发布客户端', 'Published clients')" :disabled="busy || store.syncing.value"
      @change="id => store.switchClient(id)" />
    <p v-if="manage && !publishedClients.length" class="text-sm text-muted">
      {{ store.syncing.value ? t("正在同步当前后端的发布…", "Syncing publications from this backend…") : t("当前后端没有可管理的发布。", "No publications found on this backend.") }}
    </p>
    <template v-if="manage && hasActivePublication">
      <label v-if="pullUrl" class="flex flex-col gap-1.5">
        <span class="text-sm font-medium text-ink">{{ t("客户端拉取链接", "Client Pull Link") }}</span>
        <input :value="pullUrl" readonly class="subgraft-input bg-canvas font-mono text-xs" />
      </label>
      <div class="flex flex-wrap gap-2">
        <UiButton v-if="pullUrl" size="sm" @click="perform(store.copyPullLink)">{{ t("复制链接", "Copy Link") }}</UiButton>
        <UiButton
          v-if="publishedClients.length > 1"
          size="sm"
          variant="soft-primary"
          :disabled="busy || store.batchPublishing.value || !store.updatablePublishedClients.value.length"
          @click="perform(() => store.publishAllPublished())"
        >
          {{ store.batchPublishing.value ? t("正在更新全部", "Updating All…") : store.updatablePublishedClients.value.length ? t(`更新全部配置 (${store.updatablePublishedClients.value.length})`, `Update All (${store.updatablePublishedClients.value.length})`) : t("全部配置已是最新", "All Up to Date") }}
        </UiButton>
        <UiButton size="sm" :disabled="busy" @click="store.openModal('export', t('更新配置', 'Update Config'))">{{ t("更换发布存储", "Change Storage") }}</UiButton>
        <UiButton size="sm" variant="danger-tint" :disabled="busy"
          @click="perform(async () => { await store.manage('revoke'); store.closeModal(); })">{{ t("撤销发布", "Revoke Publication") }}</UiButton>
      </div>
    </template>
    <template v-if="manage && managementToken">
      <section class="space-y-2 border-t border-line-subtle pt-3">
        <div class="flex flex-col gap-1.5">
          <span class="text-sm font-medium text-ink">{{ t("配置管理令牌", "Management Token") }}</span>
          <div class="relative">
            <input :value="managementToken" :type="tokenVisible ? 'text' : 'password'" :aria-label="t('管理令牌', 'Management token')" readonly
              class="subgraft-input w-full bg-canvas pr-10 font-mono text-xs" autocomplete="off" />
            <button type="button" class="absolute inset-y-1 right-1 grid w-8 place-items-center rounded-sm text-muted hover:bg-hover hover:text-ink"
              :aria-label="tokenVisible ? t('隐藏令牌', 'Hide token') : t('显示令牌', 'Show token')" :aria-pressed="tokenVisible"
              @click="tokenVisible = !tokenVisible">
              <UiIcon :name="tokenVisible ? 'eyeOff' : 'eye'" :size="16" />
            </button>
          </div>
        </div>
        <div class="flex flex-wrap gap-2">
          <UiButton size="sm" @click="perform(copyManagementToken)">{{ t("复制令牌", "Copy Token") }}</UiButton>
          <UiButton size="sm" :disabled="busy || store.syncing.value" @click="confirmTokenRotation = !confirmTokenRotation">{{ t("刷新令牌", "Rotate Token") }}</UiButton>
        </div>
        <div v-if="confirmTokenRotation" class="flex flex-wrap items-center gap-2">
          <p class="text-xs text-muted">{{ hasActivePublication ? t("旧管理令牌和当前客户端的旧订阅链接将失效。", "The old management token and this client's old subscription link will be invalidated.") : t("旧管理令牌将失效。", "The old management token will be invalidated.") }}</p>
          <UiButton size="sm" variant="danger-tint" :disabled="busy || store.syncing.value" @click="perform(rotateManagementToken)">{{ t("确认刷新", "Confirm Rotation") }}</UiButton>
        </div>
      </section>
    </template>
    <template v-else-if="!manage">
      <UiButton v-if="stale && !asNew" size="sm" :disabled="busy" @click="asNew = true; storage = store.storedBackend.value?.storage || 'default'; selectStorage()">
        {{ t("另生成新链接", "Generate New Link") }}
      </UiButton>
      <UiSelect v-model="storage" :options="storageOptions" :aria-label="t('发布存储', 'Publishing storage')" :disabled="busy" @change="selectStorage" />
      <UiButton v-if="hasPublication && !editStorage && ['s3', 'postgres'].includes(storage) && info?.storage.includes(storage)" size="sm"
        :disabled="busy" @click="replaceBinding = true">{{ t("更换存储或凭据", "Change Storage or Credentials") }}</UiButton>
      <template v-if="editStorage">
        <p class="text-xs text-muted">{{ t("发布后端加密保存访问凭据。公共后端在编译时会读取配置和节点。", "The publishing backend encrypts your storage credentials. Public backends read your config and nodes during compilation.") }}</p>
        <StorageFields v-model="creds" :mode="storage" :disabled="busy" />
      </template>
      <p v-if="storageUnavailable" class="text-xs text-danger" role="status">{{ t("此后端未开放自带存储，请选择默认存储或切换后端。", "Custom storage is not enabled on this backend. Choose Default storage or switch backends.") }}</p>
      <TurnstileModal v-if="needsChallenge && TurnstileModal" :key="challengeVersion" inline
        :site-key="info.turnstileSiteKey" :complete="value => challenge = value" />
      <p v-else-if="needsChallenge" class="text-sm text-danger" role="alert">{{ turnstileUnavailableText(locale) }}</p>
    </template>
    <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
    <template #footer>
      <UiButton v-if="manage" @click="store.closeModal()">{{ t("关闭", "Close") }}</UiButton>
      <template v-else>
        <UiButton @click="exportKind('template')">{{ t("下载基础模板", "Download Template") }}</UiButton>
        <UiButton @click="exportKind('full')">{{ t("下载完整配置", "Download Full Config") }}</UiButton>
        <UiButton variant="primary" :disabled="busy || !info || storageUnavailable || (needsChallenge && !challenge)" @click="publish">
          {{ actionLabel }}
        </UiButton>
      </template>
    </template>
  </UiModal>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { useSubGraft } from "@/stores";
import { backendDisplayName, CLIENTS } from "@/shared/model.js";
import { useI18n } from "@/composables/use-i18n.js";
import { hasActiveBackend } from "@/utils/api.js";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiSelect from "@/components/ui/UiSelect.vue";

const props = defineProps({
  backendOptions: { type: Array, required: true },
});

const store = useSubGraft();
const { t, locale, isEn } = useI18n();
const syncToken = ref("");
const tokenVisible = ref(false);
const syncingToken = ref(false);

store.reloadPublicationRecords();

const hasBackend = computed(
  () => props.backendOptions.length > 0 && hasActiveBackend(store.state.project.backend),
);
const savedTokenClient = computed(() => store.savedSyncPublication.value?.client);
const savedToken = computed(() => store.savedSyncPublication.value?.managementToken || "");
const syncBackendName = computed(() =>
  store.storedBackend.value
    ? backendDisplayName(store.storedBackend.value, locale.value)
    : hasBackend.value
      ? t("当前后端", "Current Backend")
      : t("未配置后端", "No Backend"),
);

watch(
  [() => store.state.project.backend, savedTokenClient, savedToken],
  ([, , token]) => {
    syncToken.value = token;
    tokenVisible.value = false;
  },
  { immediate: true },
);

async function syncByToken() {
  if (!hasBackend.value || !syncToken.value || syncingToken.value || store.syncing.value) return;
  syncingToken.value = true;
  try {
    await store.claimPublication(syncToken.value);
  } catch (err) {
    store.toast(err.message);
  } finally {
    syncingToken.value = false;
  }
}
</script>

<template>
  <section class="subgraft-panel p-5">
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 class="flex items-center gap-2 text-md font-semibold text-ink-strong">
        <UiIcon name="refresh" :size="16" class="text-muted" />
        {{ t("令牌同步", "Token Sync") }}
      </h2>
      <UiButton
        size="sm"
        :disabled="syncingToken || !hasBackend"
        @click="store.openModal('export', t('管理发布', 'Manage Publications'), { manage: true })"
      >
        <UiIcon name="settings" :size="14" />
        {{ t("管理发布", "Manage Publications") }}
      </UiButton>
    </div>
    <div
      v-if="!backendOptions.length"
      class="flex flex-wrap items-center justify-between gap-2 text-xs leading-relaxed text-muted"
    >
      <span>{{ t("未配置发布后端，添加自定义后端后即可使用管理令牌同步配置。", "No publishing backend configured. Add a custom backend to sync configs with a management token.") }}</span>
      <UiButton
        variant="soft-primary"
        size="sm"
        @click="store.openModal('backend', t('添加自定义后端', 'Add Custom Backend'), { index: -1 })"
      >
        <UiIcon name="plus" :size="14" />
        <span>{{ t("添加后端", "Add Backend") }}</span>
      </UiButton>
    </div>
    <form v-else class="flex flex-wrap items-center gap-2" @submit.prevent="syncByToken()">
      <UiSelect
        v-model="store.state.project.backend"
        :options="backendOptions"
        :disabled="syncingToken"
        :aria-label="isEn ? `Sync backend: ${syncBackendName}` : `同步后端：${syncBackendName}`"
        @change="store.save({ immediatePersist: true })"
      />
      <div class="relative min-w-44 flex-1">
        <input
          v-model.trim="syncToken"
          :type="tokenVisible ? 'text' : 'password'"
          :aria-label="t('管理令牌', 'Management token')"
          :placeholder="t('输入管理令牌', 'Enter management token')"
          class="subgraft-input w-full pr-10 font-mono text-sm"
          autocomplete="off"
          :disabled="syncingToken || !hasBackend"
        />
        <button
          type="button"
          class="absolute inset-y-1 right-1 grid w-8 place-items-center rounded-sm text-muted hover:bg-hover hover:text-ink"
          :aria-label="tokenVisible ? t('隐藏令牌', 'Hide token') : t('显示令牌', 'Show token')"
          :aria-pressed="tokenVisible"
          @click="tokenVisible = !tokenVisible"
        >
          <UiIcon :name="tokenVisible ? 'eyeOff' : 'eye'" :size="16" />
        </button>
      </div>
      <UiButton
        type="submit"
        variant="primary"
        :disabled="!hasBackend || !syncToken || syncingToken || store.syncing.value"
      >
        {{ syncingToken ? t("正在同步", "Syncing...") : t("使用令牌并同步配置", "Use Token & Sync") }}
      </UiButton>
    </form>
    <p v-if="hasBackend && syncToken && syncToken === savedToken" class="mt-2 text-xs text-muted">
      {{ savedTokenClient ? (isEn ? `A legacy management token for ${CLIENTS[savedTokenClient].name} is saved on this device.` : `本机已保存 ${CLIENTS[savedTokenClient].name} 的旧版管理令牌`) : t("本机已保存配置管理令牌", "A management token is saved on this device.") }}
    </p>
  </section>
</template>

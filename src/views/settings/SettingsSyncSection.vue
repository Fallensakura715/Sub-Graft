<script setup>
import { computed, ref, watch } from "vue";
import { useSubGraft } from "@/stores";
import { CLIENTS } from "@/shared/model.js";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiSelect from "@/components/ui/UiSelect.vue";

defineProps({
  backendOptions: { type: Array, required: true },
});

const store = useSubGraft();
const syncToken = ref("");
const tokenVisible = ref(false);
const syncingToken = ref(false);

store.reloadPublicationRecords();

const savedTokenClient = computed(() => store.savedSyncPublication.value?.client);
const savedToken = computed(() => store.savedSyncPublication.value?.managementToken || "");
const syncBackendName = computed(() => store.storedBackend.value?.name || "当前后端");

watch(
  [() => store.state.project.backend, savedTokenClient, savedToken],
  ([, , token]) => {
    syncToken.value = token;
    tokenVisible.value = false;
  },
  { immediate: true },
);

async function syncByToken() {
  if (!syncToken.value || syncingToken.value || store.syncing.value) return;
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
        令牌同步
      </h2>
      <UiButton
        size="sm"
        :disabled="syncingToken"
        @click="store.openModal('export', '管理发布', { manage: true })"
      >
        <UiIcon name="settings" :size="14" />
        管理发布
      </UiButton>
    </div>
    <form class="flex flex-wrap items-center gap-2" @submit.prevent="syncByToken()">
      <UiSelect
        v-model="store.state.project.backend"
        :options="backendOptions"
        :disabled="syncingToken"
        :aria-label="`同步后端：${syncBackendName}`"
        @change="store.save({ immediatePersist: true })"
      />
      <div class="relative min-w-44 flex-1">
        <input
          v-model.trim="syncToken"
          :type="tokenVisible ? 'text' : 'password'"
          aria-label="管理令牌"
          placeholder="输入管理令牌"
          class="subgraft-input w-full pr-10 font-mono text-sm"
          autocomplete="off"
          :disabled="syncingToken"
        />
        <button
          type="button"
          class="absolute inset-y-1 right-1 grid w-8 place-items-center rounded-sm text-muted hover:bg-hover hover:text-ink"
          :aria-label="tokenVisible ? '隐藏令牌' : '显示令牌'"
          :aria-pressed="tokenVisible"
          @click="tokenVisible = !tokenVisible"
        >
          <UiIcon :name="tokenVisible ? 'eyeOff' : 'eye'" :size="16" />
        </button>
      </div>
      <UiButton
        type="submit"
        variant="primary"
        :disabled="!syncToken || syncingToken || store.syncing.value"
      >
        {{ syncingToken ? "正在同步" : "使用令牌并同步配置" }}
      </UiButton>
    </form>
    <p v-if="syncToken && syncToken === savedToken" class="mt-2 text-xs text-muted">
      {{ savedTokenClient ? `本机已保存 ${CLIENTS[savedTokenClient].name} 的旧版管理令牌` : "本机已保存配置管理令牌" }}
    </p>
  </section>
</template>

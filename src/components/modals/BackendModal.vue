<script setup>
import { ref, useId, watch } from "vue";
import { useSubGraft } from "@/stores";
import { uid } from "@/shared/model.js";
import { builtinBackendAddress, parseBackendAddress } from "@/utils/api.js";
import { STORAGE_OPTIONS } from "@/utils/storage.js";
import StorageFields from "@/components/subgraft/StorageFields.vue";
import UiModal from "@/components/ui/UiModal.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiSelect from "@/components/ui/UiSelect.vue";
import { TurnstileModal } from "./turnstile-component.js";

const props = defineProps({
  index: { type: Number, default: -1 },
});

const store = useSubGraft();
const existing = props.index >= 0 ? store.prefs.value.backends[props.index] ?? null : null;
const builtin = Boolean(existing && existing.url === "");
const name = ref(existing?.name || "");
const url = ref(existing?.url || "");
const storage = ref(existing?.storage || "default");
const storageFields = ref(existing ? store.getBackendStorageDraft(existing) : {});
const testing = ref(false);
const challenge = ref("");
const challengeSite = ref("");
const challengeVersion = ref(0);
const nameId = useId();
const urlId = useId();

function selectStorage(mode) {
  const originalAddress = url.value.trim().replace(/\/$/, "") === existing?.url;
  storageFields.value = existing && originalAddress ? store.getBackendStorageDraft(existing, mode) : {};
}

watch(() => url.value.trim().replace(/\/$/, ""), () => {
  selectStorage(storage.value);
  challengeSite.value = challenge.value = "";
});

function customBackend() {
  const parsed = parseBackendAddress(url.value);
  const backend = {
    id: existing?.id || uid(),
    name: name.value.trim() || parsed.hostname,
    url: parsed.origin,
  };
  if (store.prefs.value.backends.some((b, index) => index !== props.index && b.url === backend.url)) throw Error("此后端已存在");
  return backend;
}

function saveBackend(backend, fields) {
  const list = store.prefs.value.backends;
  if (existing) {
    if (store.prefs.value.defaultBackend === existing.url) {
      store.prefs.value.defaultBackend = backend.url;
    }
    list[props.index] = backend;
  } else {
    list.push(backend);
    if (!list.some((b) => b.url === store.prefs.value.defaultBackend)) {
      store.prefs.value.defaultBackend = backend.url;
    }
  }
  store.setBackendStorageDraft(backend, fields);
  store.state.project.backend = backend.url;
  store.closeModal();
  store.save({ immediatePersist: true });
}

async function testBackend(shouldSave = false) {
  if (testing.value) return;
  const modal = store.state.modal.props;
  testing.value = true;
  try {
    const backend = { ...(builtin ? existing : customBackend()), storage: storage.value };
    const fields = { ...storageFields.value };
    const info = await store.backendInfo(backend.url, true);
    if (!challenge.value && (challengeSite.value = store.requiredSiteKey(info, backend.url))) {
      return;
    }
    await store.backendApi("/api/storage/test", {
      storage: { mode: backend.storage, ...fields },
      challenge: challenge.value,
    }, undefined, backend.url);
    challengeSite.value = "";
    if (store.state.modal.kind !== "backend" || store.state.modal.props !== modal) return;
    if (shouldSave) saveBackend(backend, fields);
    store.toast(backend.storage === "s3" ? "对象存储连接验证通过" : "发布存储连接验证通过");
  } catch (err) {
    store.toast(err.message);
  } finally {
    if (challenge.value) {
      challenge.value = "";
      challengeVersion.value++;
    }
    testing.value = false;
  }
}
</script>

<template>
  <UiModal
    open
    :title="builtin ? '配置内置后端' : existing ? '编辑后端' : '添加自定义后端'"
    @close="store.closeModal()"
    @submit="testBackend(true)"
  >
    <label :for="nameId" class="flex flex-col gap-1.5">
      <span class="text-sm font-medium text-ink">名称</span>
      <input
        :id="nameId"
        :name="nameId"
        v-model="name"
        type="text"
        placeholder="例如：我的后端"
        :readonly="builtin"
        :disabled="testing"
        class="subgraft-input read-only:bg-segment-track read-only:text-muted read-only:focus:bg-segment-track"
      />
    </label>
    <label :for="urlId" class="flex flex-col gap-1.5">
      <span class="text-sm font-medium text-ink">API 地址</span>
      <input
        :id="urlId"
        :name="urlId"
        :value="builtin ? builtinBackendAddress : url"
        type="url"
        placeholder="https://subgraft.example.com"
        :readonly="builtin"
        :disabled="testing"
        class="subgraft-input read-only:bg-segment-track read-only:text-muted read-only:focus:bg-segment-track"
        @input="url = $event.target.value"
      />
    </label>
    <div class="space-y-2">
      <p class="text-sm font-medium text-ink">存储后端</p>
      <UiSelect v-model="storage" :options="STORAGE_OPTIONS" aria-label="存储后端" :disabled="testing" @change="selectStorage" />
      <p v-if="storage === 'default'" class="text-xs text-muted">使用部署者设置的默认库。</p>
      <StorageFields v-else v-model="storageFields" :mode="storage" :disabled="testing" />
    </div>
    <TurnstileModal v-if="challengeSite && TurnstileModal" :key="challengeVersion" inline
      :site-key="challengeSite" :complete="value => challenge = value" />
    <div class="flex items-center gap-3">
      <UiButton size="sm" :disabled="testing || Boolean(challengeSite && !challenge)" @click="testBackend()">
        <UiIcon name="refresh" :size="13" :class="testing ? 'animate-spin' : ''" />
        <span>测试连接</span>
      </UiButton>
    </div>

    <template #footer>
      <UiButton @click="store.closeModal()">取消</UiButton>
      <UiButton variant="primary" :disabled="testing || Boolean(challengeSite && !challenge)" @click="testBackend(true)">保存并使用</UiButton>
    </template>
  </UiModal>
</template>

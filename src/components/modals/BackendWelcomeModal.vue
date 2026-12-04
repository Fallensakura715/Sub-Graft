<script setup>
import { nextTick, ref, useId } from "vue";
import { useSubGraft } from "@/stores";
import { uid } from "@/shared/model.js";
import { builtinBackendAddress, parseBackendAddress } from "@/utils/api.js";
import { STORAGE_OPTIONS } from "@/utils/storage.js";
import { dismissBackendPrompt } from "@/stores/subgraft/state.js";
import StorageFields from "@/components/subgraft/StorageFields.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiModal from "@/components/ui/UiModal.vue";
import UiSelect from "@/components/ui/UiSelect.vue";
import { TurnstileModal } from "./turnstile-component.js";

const props = defineProps({
  prefillUrl: { type: String, default: "" },
});

const store = useSubGraft();
const builtin = store.prefs.value.backends.find(({ url }) => url === "");
const initialPrefill = props.prefillUrl || store.state.modal.props?.prefillUrl || "";
const selection = ref(!builtin || initialPrefill ? null : store.state.project.backend);
const customAddress = ref(initialPrefill);
const skipPrompt = ref(false);
const busy = ref(false);
const error = ref("");
const siteKey = ref("");
const challengeAttempt = ref(0);
const groupName = useId();
const storage = ref(builtin?.storage || "default");
const storageFields = ref(builtin ? store.getBackendStorageDraft(builtin) : {});
const addressInput = ref(null);
const challengeIntro = ref(null);
const isOpen = () => store.state.modal.kind === "backend-welcome" && store.state.modal.open;

function finish(backend) {
  if (!backend) return;
  if (builtin && backend.url === "") {
    backend.storage = storage.value;
    store.setBackendStorageDraft(backend, storageFields.value);
  }
  if (!store.prefs.value.backends.includes(backend)) store.prefs.value.backends.push(backend);
  store.prefs.value.defaultBackend = backend.url;
  store.state.project.backend = backend.url;
  store.save({ prefsOnly: true });
  if (!builtin || skipPrompt.value) dismissBackendPrompt();
  store.closeModal();
}

function selectStorage(mode) {
  storageFields.value = builtin ? store.getBackendStorageDraft(builtin, mode) : {};
}

async function validateStorage(challenge) {
  if (storage.value !== "default") {
    await store.backendApi("/api/storage/test", { storage: { mode: storage.value, ...storageFields.value }, challenge }, undefined, "");
  } else if (challenge) {
    try {
      await store.backendApi("/api/verify", { challenge }, undefined, "");
    } catch (err) {
      if (err.status !== 404) throw err;
      await store.backendApi("/api/storage/test", { challenge, storage: { mode: "default" } }, undefined, "");
    }
  }
}

async function confirm() {
  if (busy.value || siteKey.value) return;
  busy.value = true;
  error.value = "";
  try {
    let address = selection.value;
    if (address === null) {
      address = parseBackendAddress(customAddress.value).origin;
      if (builtin && address === builtinBackendAddress) address = "";
    }
    const info = await store.backendInfo(address, true);
    if (!isOpen()) return;
    if (builtin && address === "" && storage.value !== "default" && !info.storage.includes(storage.value)) {
      throw Error("默认后端未开放此存储方案，请重新选择。");
    }
    siteKey.value = builtin && address === "" ? store.requiredSiteKey(info, address) : "";
    if (siteKey.value) {
      await nextTick();
      challengeIntro.value?.focus({ preventScroll: true });
      return;
    }
    const backend = store.prefs.value.backends.find(({ url }) => url === address);
    if (builtin && address === "") await validateStorage();
    if (isOpen()) finish(backend || { id: uid(), name: new URL(address).hostname, url: address, storage: "default" });
  } catch (err) {
    error.value = err.message;
  } finally {
    busy.value = false;
  }
}

async function verify(challenge) {
  if (!challenge || !isOpen() || !siteKey.value || busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    await validateStorage(challenge);
    if (isOpen() && builtin) finish(builtin);
  } catch (err) {
    error.value = err.message;
    challengeAttempt.value++;
  } finally {
    busy.value = false;
  }
}

function close() {
  if (!siteKey.value) store.closeModal();
  else if (!busy.value) {
    siteKey.value = "";
    error.value = "";
  }
}

async function selectCustom() {
  await nextTick();
  addressInput.value?.focus({ preventScroll: true });
}
</script>

<template>
  <UiModal open :title="siteKey ? '人机验证' : builtin ? '选择后端' : '连接发布后端'" @close="close" @submit="confirm">
    <template v-if="siteKey">
      <p ref="challengeIntro" tabindex="-1" class="text-sm text-muted">完成验证后即可使用此后端。</p>
      <TurnstileModal v-if="TurnstileModal" :key="challengeAttempt" inline :site-key="siteKey" :complete="verify" />
    </template>
    <template v-else>
      <div v-if="builtin" class="space-y-2">
        <h3 class="text-xl font-semibold text-ink-strong">推荐使用自己的后端</h3>
        <p class="text-sm leading-relaxed text-muted">自建后端由你控制数据和访问权限，发布请求不受默认后端的限流限制。</p>
        <p class="text-sm leading-relaxed text-muted">默认后端严格限流。使用默认存储时，发布数据加密保存在后端，闲置过期后会清理。要更换订阅链接，请在管理发布中刷新令牌。</p>
      </div>
      <div v-else class="space-y-2">
        <h3 class="text-xl font-semibold text-ink-strong">连接发布后端</h3>
        <p class="text-sm leading-relaxed text-muted">当前站点为纯前端部署，本地配置编辑、校验与预览可直接使用；拉取订阅、解析节点和发布链接需连接自建后端（Cloudflare Workers、Vercel 或 Docker）。</p>
      </div>
      <p v-if="initialPrefill" class="text-sm leading-relaxed text-muted">检测到链接附带的后端地址，请确认无误后再连接使用。</p>
      <fieldset class="space-y-2" :disabled="busy">
        <legend class="mb-2 text-sm font-medium text-ink">订阅后端</legend>
        <label
          v-for="backend in store.prefs.value.backends"
          :key="backend.id"
          class="flex cursor-pointer items-center gap-2.5 rounded-lg border border-line px-3 py-2.5 has-checked:border-accent"
        >
          <input v-model="selection" type="radio" :name="groupName" :value="backend.url" class="accent-accent" />
          <span class="min-w-0">
            <span class="block truncate text-sm font-medium text-ink">{{ backend.name }}</span>
            <span class="block truncate text-xs text-muted">{{ backend.url || builtinBackendAddress }}</span>
          </span>
        </label>
        <label
          v-if="store.prefs.value.backends.length"
          class="flex cursor-pointer items-center gap-2.5 rounded-lg border border-line px-3 py-2.5 has-checked:border-accent"
        >
          <input v-model="selection" type="radio" :name="groupName" :value="null" class="accent-accent" @change="selectCustom" />
          <span class="text-sm font-medium text-ink">添加自定义后端</span>
        </label>
        <label v-if="selection === null" class="block space-y-1.5">
          <span class="block text-sm text-ink">后端地址</span>
          <input ref="addressInput" v-model="customAddress" type="url" class="subgraft-input" placeholder="https://subgraft.example.com" />
        </label>
      </fieldset>
      <div v-if="builtin && selection === ''" class="space-y-2">
        <p class="text-sm font-medium text-ink">发布存储</p>
        <UiSelect v-model="storage" :options="STORAGE_OPTIONS" aria-label="发布存储" :disabled="busy" @change="selectStorage" />
        <p class="text-xs leading-relaxed text-muted">自带存储时，发布数据保存在你的存储中，默认后端仍会在编译时读取数据并限制请求频率。</p>
        <StorageFields v-if="storage !== 'default'" v-model="storageFields" :mode="storage" :disabled="busy" />
      </div>
      <label v-if="builtin" class="flex w-fit cursor-pointer items-center gap-2 text-sm text-muted">
        <input v-model="skipPrompt" type="checkbox" class="accent-accent" :disabled="busy" />
        不再提示
      </label>
    </template>
    <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
    <template #footer>
      <UiButton v-if="siteKey" :disabled="busy" @click="close">{{ busy ? "正在验证…" : "返回选择" }}</UiButton>
      <template v-else>
        <UiButton @click="close">稍后设置</UiButton>
        <UiButton variant="primary" :disabled="busy" @click="confirm">{{ busy ? "正在连接…" : "确定" }}</UiButton>
      </template>
    </template>
  </UiModal>
</template>

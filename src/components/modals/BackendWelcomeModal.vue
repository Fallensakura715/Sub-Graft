<script setup>
import { nextTick, ref, useId } from "vue";
import { useStudio } from "@/stores";
import { uid } from "@/shared/model.js";
import { builtinBackendAddress, parseBackendAddress } from "@/utils/api.js";
import { dismissBackendPrompt } from "@/stores/studio/state.js";
import UiButton from "@/components/ui/UiButton.vue";
import UiModal from "@/components/ui/UiModal.vue";
import { TurnstileModal } from "./turnstile-component.js";

const store = useStudio();
const selection = ref(store.state.project.backend);
const customAddress = ref("");
const skipPrompt = ref(false);
const busy = ref(false);
const error = ref("");
const siteKey = ref("");
const challengeAttempt = ref(0);
const groupName = useId();
const addressInput = ref(null);
const challengeIntro = ref(null);
const isOpen = () => store.state.modal.kind === "backend-welcome" && store.state.modal.open;

function finish(backend) {
  if (!store.prefs.value.backends.includes(backend)) store.prefs.value.backends.push(backend);
  store.prefs.value.defaultBackend = backend.url;
  store.state.project.backend = backend.url;
  store.save({ prefsOnly: true });
  if (skipPrompt.value) dismissBackendPrompt();
  store.closeModal();
}

async function confirm() {
  if (busy.value || siteKey.value) return;
  busy.value = true;
  error.value = "";
  try {
    let address = selection.value;
    if (address === null) {
      address = parseBackendAddress(customAddress.value).origin;
      if (address === builtinBackendAddress) address = "";
    }
    const info = await store.backendInfo(address, true);
    if (!isOpen()) return;
    siteKey.value = address === "" ? store.requiredSiteKey(info, address) : "";
    if (siteKey.value) {
      await nextTick();
      challengeIntro.value?.focus({ preventScroll: true });
      return;
    }
    const backend = store.prefs.value.backends.find(({ url }) => url === address);
    finish(backend || { id: uid(), name: new URL(address).hostname, url: address, storage: "default" });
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
    try {
      await store.backendApi("/api/verify", { challenge }, undefined, "");
    } catch (err) {
      if (err.status !== 404) throw err;
      await store.backendApi("/api/storage/test", { challenge, storage: { mode: "default" } }, undefined, "");
    }
    if (isOpen()) finish(store.prefs.value.backends.find(({ url }) => url === ""));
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
  <UiModal open :title="siteKey ? '人机验证' : '选择后端'" @close="close" @submit="confirm">
    <template v-if="siteKey">
      <p ref="challengeIntro" tabindex="-1" class="text-sm text-muted">完成验证后即可使用此后端。</p>
      <TurnstileModal v-if="TurnstileModal" :key="challengeAttempt" inline :site-key="siteKey" :complete="verify" />
    </template>
    <template v-else>
      <fieldset class="space-y-2" :disabled="busy">
        <legend class="mb-2 text-sm text-muted">选择用来处理订阅和生成拉取链接的后端。</legend>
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
        <label class="flex cursor-pointer items-center gap-2.5 rounded-lg border border-line px-3 py-2.5 has-checked:border-accent">
          <input v-model="selection" type="radio" :name="groupName" :value="null" class="accent-accent" @change="selectCustom" />
          <span class="text-sm font-medium text-ink">添加自定义后端</span>
        </label>
        <label v-if="selection === null" class="block space-y-1.5">
          <span class="block text-sm text-ink">后端地址</span>
          <input ref="addressInput" v-model="customAddress" type="url" class="studio-input" placeholder="https://studio.example.com" />
        </label>
      </fieldset>
      <label class="flex w-fit cursor-pointer items-center gap-2 text-sm text-muted">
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

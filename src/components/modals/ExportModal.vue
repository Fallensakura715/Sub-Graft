<script setup>
import { ref, useId } from "vue";
import { useStudio } from "@/stores";
import { clone } from "@/shared/model.js";
import UiModal from "@/components/ui/UiModal.vue";
import UiButton from "@/components/ui/UiButton.vue";

const store = useStudio();
const baseUrl = ref(store.state.project.publicBaseUrl || location.origin);
const pullUrl = ref(store.currentPullUrl());
const busy = ref(false);
const baseUrlId = useId();
const pullUrlId = useId();

async function publish() {
  busy.value = true;
  try {
    pullUrl.value = await store.publishConfig(baseUrl.value);
  } catch (err) {
    store.toast(err.message);
  } finally {
    busy.value = false;
  }
}

async function copyPull() {
  if (!pullUrl.value) return;
  await navigator.clipboard.writeText(pullUrl.value);
  store.toast("订阅链接已复制。");
}

async function revoke() {
  try {
    await store.revokePullLink();
    pullUrl.value = "";
  } catch (err) {
    store.toast(err.message);
  }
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
    <label :for="baseUrlId" class="flex flex-col gap-1.5">
      <span class="text-sm font-medium text-ink">公开站点根地址</span>
      <input
        :id="baseUrlId"
        :name="baseUrlId"
        v-model="baseUrl"
        type="url"
        placeholder="https://config.example.com"
        class="studio-input"
      />
    </label>

    <template v-if="pullUrl">
      <label :for="pullUrlId" class="flex flex-col gap-1.5">
        <span class="text-sm font-medium text-ink">客户端拉取链接</span>
        <input
          :id="pullUrlId"
          :name="pullUrlId"
          :value="pullUrl"
          readonly
          class="studio-input bg-canvas font-mono text-xs"
        />
      </label>
      <div class="flex items-center gap-2">
        <UiButton size="sm" @click="copyPull">复制链接</UiButton>
        <UiButton size="sm" variant="danger-tint" @click="revoke">撤销链接</UiButton>
      </div>
    </template>

    <template #footer>
      <UiButton @click="exportKind('template')">生成基础模板</UiButton>
      <UiButton @click="exportKind('full')">下载完整配置</UiButton>
      <UiButton @click="store.openModal('encrypted-export', '加密导出工作台')">
        加密备份项目
      </UiButton>
      <UiButton variant="primary" :disabled="busy" @click="publish">
        {{ pullUrl ? "更新链接" : "发布拉取链接" }}
      </UiButton>
    </template>
  </UiModal>
</template>

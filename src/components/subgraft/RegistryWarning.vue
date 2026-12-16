<script setup>
import { ref } from "vue";
import { useSubGraft } from "@/stores";
import UiButton from "@/components/ui/UiButton.vue";

const store = useSubGraft();
const { t } = store;
const message = ref("");

async function copyToken(token) {
  try {
    await navigator.clipboard.writeText(token);
    message.value = t("管理令牌已复制", "Management token copied");
  } catch {
    message.value = t("无法访问剪贴板，请从管理发布中手动复制令牌。", "Clipboard unavailable. Copy the token manually in Manage Publication.");
  }
}

function retry() {
  if (!store.retryRegistrySave().saved) {
    message.value = t("仍无法写入，请检查浏览器存储空间或权限。", "Still unable to save. Check browser storage space or permissions.");
  }
}
</script>

<template>
  <section role="alert" class="flex max-h-[30dvh] shrink-0 flex-wrap items-center gap-2 overflow-y-auto rounded-lg border border-warning/30 bg-warning-soft p-3 text-xs text-warning">
    <span>{{ t("服务器操作已完成，发布信息未保存到本机。离开前请另存令牌或重试本机保存。", "Server operation complete. Publication details were not saved locally. Back up the token or retry saving before leaving.") }}</span>
    <UiButton
      v-for="({ backend, managementToken }, index) in store.pendingRegistry.value"
      :key="index"
      size="sm"
      @click="copyToken(managementToken)"
    >
      {{ t("复制令牌", "Copy Token") }} {{ backend }}
    </UiButton>
    <UiButton size="sm" @click="retry">{{ t("仅重试本机保存", "Retry Local Save Only") }}</UiButton>
    <span v-if="message" role="status">{{ message }}</span>
  </section>
</template>

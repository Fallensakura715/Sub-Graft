<script setup>
import { computed, ref } from "vue";
import { useSubGraft } from "@/stores";
import { CLIENTS, selectedTemplate } from "@/shared/model.js";
import UiModal from "@/components/ui/UiModal.vue";
import UiButton from "@/components/ui/UiButton.vue";

const store = useSubGraft();
const busy = ref(false);
const clientName = computed(() => CLIENTS[store.state.project.client].name);
const template = computed(() => selectedTemplate(store.state.project));

async function confirm() {
  if (!template.value) return;
  busy.value = true;
  try {
    const client = store.state.project.client;
    await store.resetTemplate(template.value.id);
    store.closeModal();
    store.toast(`${CLIENTS[client].name} 已恢复模板默认值。`);
  } catch (err) {
    store.toast(err.message);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <UiModal open title="恢复模板默认值" @close="store.closeModal()">
    <p class="text-sm leading-relaxed text-ink">
      将 <strong class="font-semibold text-ink-strong">{{ clientName }}</strong>
      恢复为「<strong class="font-semibold text-ink-strong">{{ template?.name }}</strong>」的默认配置。规则、DNS、策略组等修改会被替换；订阅、节点和其他客户端的配置会保留。
    </p>

    <template #footer>
      <UiButton @click="store.closeModal()">取消</UiButton>
      <UiButton variant="danger-solid" :disabled="busy" @click="confirm">
        确认恢复
      </UiButton>
    </template>
  </UiModal>
</template>

<script setup>
import { computed, ref } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { CLIENTS, selectedTemplate } from "@/shared/model.js";
import UiModal from "@/components/ui/UiModal.vue";
import UiButton from "@/components/ui/UiButton.vue";

const store = useSubGraft();
const { t, locale, isEn } = useI18n();
const busy = ref(false);
const clientName = computed(() => CLIENTS[store.state.project.client].name);
const template = computed(() => selectedTemplate(store.state.project, locale.value));

async function confirm() {
  if (!template.value) return;
  busy.value = true;
  try {
    const client = store.state.project.client;
    await store.resetTemplate(template.value.id);
    store.closeModal();
    store.toast(t(`${CLIENTS[client].name} 已恢复模板默认值。`, `Restored ${CLIENTS[client].name} to template defaults.`));
  } catch (err) {
    store.toast(err.message);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <UiModal open :title="t('恢复模板默认值', 'Reset to Template Defaults')" @close="store.closeModal()">
    <p v-if="!isEn" class="text-sm leading-relaxed text-ink">
      将 <strong class="font-semibold text-ink-strong">{{ clientName }}</strong>
      恢复为「<strong class="font-semibold text-ink-strong">{{ template?.name }}</strong>」的默认配置。规则、DNS、策略组等修改会被替换；订阅、节点和其他客户端的配置会保留。
    </p>
    <p v-else class="text-sm leading-relaxed text-ink">
      Reset <strong class="font-semibold text-ink-strong">{{ clientName }}</strong>
      to the defaults of <strong class="font-semibold text-ink-strong">{{ template?.name }}</strong>. Changes to rules, DNS, and policy groups will be replaced; subscriptions, nodes, and other clients are kept.
    </p>

    <template #footer>
      <UiButton @click="store.closeModal()">{{ t("取消", "Cancel") }}</UiButton>
      <UiButton variant="danger-solid" :disabled="busy" @click="confirm">
        {{ t("确认恢复", "Reset Defaults") }}
      </UiButton>
    </template>
  </UiModal>
</template>

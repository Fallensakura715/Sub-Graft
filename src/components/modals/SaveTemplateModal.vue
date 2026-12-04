<script setup>
import { ref, useId } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { CLIENTS, templateDisplayName } from "@/shared/model.js";
import UiModal from "@/components/ui/UiModal.vue";
import UiButton from "@/components/ui/UiButton.vue";

const store = useSubGraft();
const { t, locale } = useI18n();
const nameId = useId();
const rawTemplateName = store.cfg.value.templateName;
const displayTemplateName = templateDisplayName(
  store.cfg.value.templateId,
  rawTemplateName,
  locale.value,
);
const initial =
  !rawTemplateName || rawTemplateName === "尚未选择模板"
    ? t("我的模板", "My Template")
    : `${displayTemplateName}${t(" · 自定义", " · Custom")}`;
const name = ref(initial);

function submit() {
  try {
    store.saveCustomTemplate(name.value);
    store.closeModal();
  } catch (err) {
    store.toast(err.message);
  }
}
</script>

<template>
  <UiModal
    open
    :title="t('保存为自定义模板', 'Save as Custom Template')"
    @close="store.closeModal()"
    @submit="submit"
  >
    <label :for="nameId" class="flex flex-col gap-1.5">
      <span class="text-sm font-medium text-ink">{{ t("模板名称", "Template Name") }}</span>
      <input
        :id="nameId"
        :name="nameId"
        v-model="name"
        type="text"
        class="subgraft-input"
      />
    </label>
    <p class="text-xs leading-relaxed text-muted">
      {{ t(`只保存 ${CLIENTS[store.state.project.client].name} 的配置，排除敏感字段。`, `Saves only the ${CLIENTS[store.state.project.client].name} config, excluding sensitive fields.`) }}
    </p>

    <template #footer>
      <UiButton @click="store.closeModal()">{{ t("取消", "Cancel") }}</UiButton>
      <UiButton variant="primary" @click="submit">{{ t("保存模板", "Save Template") }}</UiButton>
    </template>
  </UiModal>
</template>

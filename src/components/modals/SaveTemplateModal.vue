<script setup>
import { ref, useId } from "vue";
import { useSubGraft } from "@/stores";
import { CLIENTS } from "@/shared/model.js";
import UiModal from "@/components/ui/UiModal.vue";
import UiButton from "@/components/ui/UiButton.vue";

const store = useSubGraft();
const nameId = useId();
const initial =
  store.cfg.value.templateName === "尚未选择模板"
    ? "我的模板"
    : `${store.cfg.value.templateName} · 自定义`;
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
    title="保存为自定义模板"
    @close="store.closeModal()"
    @submit="submit"
  >
    <label :for="nameId" class="flex flex-col gap-1.5">
      <span class="text-sm font-medium text-ink">模板名称</span>
      <input
        :id="nameId"
        :name="nameId"
        v-model="name"
        type="text"
        class="subgraft-input"
      />
    </label>
    <p class="text-xs leading-relaxed text-muted">
      只保存 {{ CLIENTS[store.state.project.client].name }} 的配置，排除敏感字段。
    </p>

    <template #footer>
      <UiButton @click="store.closeModal()">取消</UiButton>
      <UiButton variant="primary" @click="submit">保存模板</UiButton>
    </template>
  </UiModal>
</template>

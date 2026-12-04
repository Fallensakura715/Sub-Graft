<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { templatesFor } from "@/shared/model.js";
import UiModal from "@/components/ui/UiModal.vue";
import UiButton from "@/components/ui/UiButton.vue";

const store = useSubGraft();
const { t, locale } = useI18n();
const builtIn = computed(() => templatesFor(store.state.project.client, locale.value));
const custom = computed(() =>
  store.state.project.customTemplates.filter(
    (tpl) => tpl.client === store.state.project.client,
  ),
);

async function pick(id) {
  try {
    await store.createFromTemplate(id);
  } catch (err) {
    store.toast(err.message);
  }
}
</script>

<template>
  <UiModal open :title="t('选择一个模板作为起点', 'Choose a Starter Template')" @close="store.closeModal()">
    <div class="space-y-1">
      <div class="subgraft-menu-heading">
        {{ t("内置模板", "Built-in Templates") }}
      </div>
      <button
        v-for="tpl in builtIn"
        :key="tpl.id"
        type="button"
        class="subgraft-menu-item min-h-9"
        @click="pick(tpl.id)"
      >
        <span>{{ tpl.name }}</span>
      </button>

      <template v-if="custom.length">
        <div class="subgraft-menu-heading mt-2">
          {{ t("我的模板", "My Templates") }}
        </div>
        <button
          v-for="tpl in custom"
          :key="tpl.id"
          type="button"
          class="subgraft-menu-item min-h-9"
          @click="pick(tpl.id)"
        >
          <span>{{ tpl.name }}</span>
        </button>
      </template>
    </div>

    <template #footer>
      <UiButton @click="store.closeModal()">{{ t("取消", "Cancel") }}</UiButton>
    </template>
  </UiModal>
</template>

<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { templatesFor } from "@/shared/model.js";
import UiModal from "@/components/ui/UiModal.vue";
import UiButton from "@/components/ui/UiButton.vue";

const store = useSubGraft();
const builtIn = computed(() => templatesFor(store.state.project.client));
const custom = computed(() =>
  store.state.project.customTemplates.filter(
    (t) => t.client === store.state.project.client,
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
  <UiModal open title="选择一个模板作为起点" @close="store.closeModal()">
    <div class="space-y-1">
      <div class="subgraft-menu-heading">
        内置模板
      </div>
      <button
        v-for="t in builtIn"
        :key="t.id"
        type="button"
        class="subgraft-menu-item min-h-9"
        @click="pick(t.id)"
      >
        <span>{{ t.name }}</span>
      </button>

      <template v-if="custom.length">
        <div class="subgraft-menu-heading mt-2">
          我的模板
        </div>
        <button
          v-for="t in custom"
          :key="t.id"
          type="button"
          class="subgraft-menu-item min-h-9"
          @click="pick(t.id)"
        >
          <span>{{ t.name }}</span>
        </button>
      </template>
    </div>

    <template #footer>
      <UiButton @click="store.closeModal()">取消</UiButton>
    </template>
  </UiModal>
</template>

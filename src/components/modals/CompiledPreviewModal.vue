<script setup>
import { computed } from "vue";
import { useStudio } from "@/stores";
import { CLIENTS } from "@/shared/model.js";
import { DEFAULT_EDITOR_THEME } from "@/shared/editor-themes.js";
import UiModal from "@/components/ui/UiModal.vue";
import UiButton from "@/components/ui/UiButton.vue";
import CodeEditor from "@/components/studio/CodeEditor.vue";

const props = defineProps({
  text: { type: String, default: "" },
});

const store = useStudio();
const format = computed(() => CLIENTS[store.state.project.client].ext);

async function copy() {
  try {
    await store.copyPullLink();
  } catch (err) {
    store.toast(err.message);
  }
}
</script>

<template>
  <UiModal
    open
    editor
    :title="`${CLIENTS[store.state.project.client].name} · 配置预览`"
    @close="store.closeModal()"
  >
    <CodeEditor
      :model-value="props.text"
      :format="format"
      :theme="DEFAULT_EDITOR_THEME"
      scope="compiled-preview"
      readonly
      :rows="18"
      tall
    />

    <template #footer>
      <UiButton @click="store.closeModal()">关闭</UiButton>
      <UiButton
        variant="primary"
        :disabled="!store.pullUrl.value"
        @click="copy"
      >
        复制链接
      </UiButton>
    </template>
  </UiModal>
</template>

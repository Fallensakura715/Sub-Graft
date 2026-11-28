<script setup>
import { ref, useId } from "vue";
import { useStudio } from "@/stores";
import UiModal from "@/components/ui/UiModal.vue";
import UiButton from "@/components/ui/UiButton.vue";

const props = defineProps({
  index: { type: Number, default: -1 },
});

const store = useStudio();
const existing = props.index >= 0 ? store.state.project.subscriptions[props.index] : null;
const name = ref(existing?.name || "");
const url = ref(existing?.url || "");
const nameId = useId();
const urlId = useId();

function submit() {
  try {
    store.saveSource(props.index, { name: name.value, url: url.value });
  } catch (err) {
    store.toast(err.message);
  }
}
</script>

<template>
  <UiModal
    open
    :title="existing ? '编辑订阅链接' : '添加订阅'"
    @close="store.closeModal()"
    @submit="submit"
  >
    <label :for="nameId" class="flex flex-col gap-1.5">
      <span class="text-sm font-medium text-ink">订阅名称</span>
      <input
        :id="nameId"
        :name="nameId"
        v-model="name"
        type="text"
        maxlength="80"
        placeholder="例如：我的日常订阅"
        class="studio-input"
      />
    </label>
    <label :for="urlId" class="flex flex-col gap-1.5">
      <span class="text-sm font-medium text-ink">订阅链接</span>
      <input
        :id="urlId"
        :name="urlId"
        v-model="url"
        type="url"
        autocomplete="off"
        placeholder="https://example.com/subscribe?token=…"
        class="studio-input"
      />
    </label>
    <p class="text-xs leading-relaxed text-muted">订阅链接仅保留在当前会话中；普通备份不会包含链接。</p>

    <template #footer>
      <UiButton @click="store.closeModal()">取消</UiButton>
      <UiButton variant="primary" @click="submit">
        {{ existing ? "保存修改" : "添加订阅" }}
      </UiButton>
    </template>
  </UiModal>
</template>

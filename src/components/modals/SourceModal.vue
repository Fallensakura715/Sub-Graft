<script setup>
import { computed, onBeforeUnmount, ref, useId, watch } from "vue";
import { useSubGraft } from "@/stores";
import UiModal from "@/components/ui/UiModal.vue";
import UiButton from "@/components/ui/UiButton.vue";

const props = defineProps({
  sourceId: String,
});

const store = useSubGraft();
const sourceIndex = computed(() => store.state.project.subscriptions.findIndex(({ id }) => id === props.sourceId));
const existing = computed(() => store.state.project.subscriptions[sourceIndex.value]);
const saved = computed(() => ({
  name: existing.value?.name || "",
  url: existing.value?.url || "",
}));

function editableField(key) {
  const draft = ref();
  return computed({
    get: () => draft.value ?? saved.value[key],
    set: (value) => { draft.value = value === saved.value[key] ? undefined : value; },
  });
}

const name = editableField("name");
const url = editableField("url");
const nameId = useId();
const urlId = useId();
watch(
  () => name.value !== saved.value.name || url.value !== saved.value.url,
  (dirty) => { store.state.editorDirty = dirty; },
  { flush: "sync" },
);
onBeforeUnmount(() => { store.state.editorDirty = false; });

function submit() {
  try {
    if (props.sourceId && sourceIndex.value < 0) throw Error("此订阅已删除");
    const prevUrl = existing.value?.url || "";
    const nextUrl = String(url.value || "").trim();
    store.saveSource(sourceIndex.value, {
      name: name.value,
      url: nextUrl,
    });
    store.state.editorDirty = false;
    if (nextUrl && nextUrl !== prevUrl) {
      void store.ensureSubscriptionNodes({ force: false, silent: true });
    }
  } catch (err) {
    store.toast(err.message);
  }
}
</script>

<template>
  <UiModal
    open
    :title="sourceId ? '编辑订阅链接' : '添加订阅'"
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
        class="subgraft-input"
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
        class="subgraft-input"
      />
      <span v-if="sourceId && !url && store.syncing.value" role="status" class="text-xs text-muted">
        正在同步已保存的订阅链接
      </span>
    </label>
    <template #footer>
      <UiButton @click="store.closeModal()">取消</UiButton>
      <UiButton variant="primary" @click="submit">
        {{ sourceId ? "保存修改" : "添加订阅" }}
      </UiButton>
    </template>
  </UiModal>
</template>

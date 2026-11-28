<script setup>
import { ref, useId } from "vue";
import { useStudio } from "@/stores";
import { uid } from "@/shared/model.js";
import UiModal from "@/components/ui/UiModal.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";

const props = defineProps({
  index: { type: Number, default: -1 },
});

const store = useStudio();
const existing = props.index >= 0 ? store.prefs.value.backends[props.index] : null;
const name = ref(existing?.name || "");
const url = ref(existing?.url || "");
const testing = ref(false);
const statusText = ref("");
const nameId = useId();
const urlId = useId();

async function testBackend() {
  testing.value = true;
  statusText.value = "";
  const started = performance.now();
  try {
    const d = await store.api("/api/backend-check", { backend: url.value.trim() });
    statusText.value = `${Math.round(performance.now() - started)} ms · ${d.version}`;
  } catch (err) {
    statusText.value = err.message;
  } finally {
    testing.value = false;
  }
}

function submit() {
  try {
    const rawUrl = url.value.trim();
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw Error("请填写有效的后端地址。");
    }
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) {
      throw Error("后端地址必须为 HTTP(S)。");
    }
    const backend = {
      id: existing?.id || uid(),
      name: name.value.trim() || parsed.hostname,
      url: parsed.toString().replace(/\/$/, ""),
    };
    const list = store.prefs.value.backends;
    if (props.index < 0) {
      if (list.some((b) => b.url === backend.url)) throw Error("此后端已存在。");
      list.push(backend);
    } else {
      if (store.prefs.value.defaultBackend === list[props.index].url) {
        store.prefs.value.defaultBackend = backend.url;
      }
      list[props.index] = backend;
    }
    store.state.project.backend = backend.url;
    store.closeModal();
    store.save({ immediatePersist: true });
  } catch (err) {
    store.toast(err.message);
  }
}
</script>

<template>
  <UiModal
    open
    :title="existing ? '编辑后端' : '添加自定义后端'"
    @close="store.closeModal()"
    @submit="submit"
  >
    <label :for="nameId" class="flex flex-col gap-1.5">
      <span class="text-sm font-medium text-ink">名称</span>
      <input
        :id="nameId"
        :name="nameId"
        v-model="name"
        type="text"
        placeholder="例如：我的后端"
        class="studio-input"
      />
    </label>
    <label :for="urlId" class="flex flex-col gap-1.5">
      <span class="text-sm font-medium text-ink">后端地址</span>
      <input
        :id="urlId"
        :name="urlId"
        v-model="url"
        type="url"
        placeholder="https://sub.example.com"
        class="studio-input"
      />
    </label>
    <div class="flex items-center gap-3">
      <UiButton size="sm" :disabled="testing" @click="testBackend">
        <UiIcon name="refresh" :size="13" :class="testing ? 'animate-spin' : ''" />
        <span>测试连接</span>
      </UiButton>
      <span role="status" class="truncate text-xs text-muted">{{ statusText }}</span>
    </div>

    <template #footer>
      <UiButton @click="store.closeModal()">取消</UiButton>
      <UiButton variant="primary" @click="submit">保存并使用</UiButton>
    </template>
  </UiModal>
</template>

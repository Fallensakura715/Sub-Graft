<script setup>
import { ref, useId, watch } from "vue";
import { useStudio } from "@/stores";
import { uid } from "@/shared/model.js";
import { STORAGE_OPTIONS } from "@/utils/storage.js";
import StorageFields from "@/components/studio/StorageFields.vue";
import UiModal from "@/components/ui/UiModal.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiSelect from "@/components/ui/UiSelect.vue";

const props = defineProps({
  index: { type: Number, default: -1 },
});

const store = useStudio();
const existing = props.index >= 0 ? store.prefs.value.backends[props.index] : null;
const name = ref(existing?.name || "");
const url = ref(existing?.url || "");
const storage = ref(existing?.storage || "default");
const storageFields = ref(store.getBackendStorageDraft(existing));
const testing = ref(false);
const nameId = useId();
const urlId = useId();

async function testBackend() {
  testing.value = true;
  try {
    await store.backendInfo(url.value.trim().replace(/\/$/, ""), true);
    store.toast("后端连接成功。");
  } catch (err) {
    store.toast(err.message);
  } finally {
    testing.value = false;
  }
}

function selectStorage(mode) {
  const originalAddress = url.value.trim().replace(/\/$/, "") === existing?.url;
  storageFields.value = originalAddress ? store.getBackendStorageDraft(existing, mode) : {};
}

watch(() => url.value.trim().replace(/\/$/, ""), () => selectStorage(storage.value));

function submit() {
  try {
    if (props.index >= 0 && !existing?.url) throw Error("当前工坊由部署者配置。");
    const rawUrl = url.value.trim();
    let parsed;
    try {
      parsed = new URL(rawUrl || location.origin);
    } catch {
      throw Error("请填写有效的后端地址。");
    }
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) {
      throw Error("后端地址必须为 HTTP(S)。");
    }
    if (parsed.href !== parsed.origin + "/") throw Error("请填写没有路径的工坊站点地址");
    const backend = {
      id: existing?.id || uid(),
      name: name.value.trim() || parsed.hostname,
      url: rawUrl ? parsed.origin : "",
      storage: storage.value,
    };
    const list = store.prefs.value.backends;
    if (list.some((b, index) => index !== props.index && b.url === backend.url)) throw Error("此后端已存在。");
    if (props.index < 0) {
      list.push(backend);
    } else {
      if (store.prefs.value.defaultBackend === list[props.index].url) {
        store.prefs.value.defaultBackend = backend.url;
      }
      list[props.index] = backend;
    }
    store.setBackendStorageDraft(backend, storageFields.value);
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
        placeholder="https://studio.example.com"
        class="studio-input"
      />
    </label>
    <div class="space-y-2">
      <p class="text-sm font-medium text-ink">存储后端</p>
      <UiSelect v-model="storage" :options="STORAGE_OPTIONS" aria-label="存储后端" @change="selectStorage" />
      <p v-if="storage === 'default'" class="text-xs text-muted">使用部署者设置的默认库。</p>
      <StorageFields v-else v-model="storageFields" :mode="storage" />
    </div>
    <div class="flex items-center gap-3">
      <UiButton size="sm" :disabled="testing" @click="testBackend">
        <UiIcon name="refresh" :size="13" :class="testing ? 'animate-spin' : ''" />
        <span>测试连接</span>
      </UiButton>
    </div>

    <template #footer>
      <UiButton @click="store.closeModal()">取消</UiButton>
      <UiButton variant="primary" @click="submit">保存并使用</UiButton>
    </template>
  </UiModal>
</template>

<script setup>
import { ref, useId } from "vue";
import { useStudio } from "@/stores";
import UiModal from "@/components/ui/UiModal.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";

const props = defineProps({
  mode: { type: String, required: true }, // export | import
});

const store = useStudio();
const password = ref("");
const confirm = ref("");
const showPassword = ref(false);
const showConfirm = ref(false);
const busy = ref(false);
const pwdId = useId();
const confirmId = useId();

async function submit() {
  busy.value = true;
  try {
    if (props.mode === "export") {
      await store.confirmEncryptedExport(password.value, confirm.value);
    } else {
      await store.confirmEncryptedImport(password.value);
    }
  } catch (err) {
    store.toast(err.message);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <UiModal
    open
    :title="mode === 'export' ? '加密导出工作台' : '解密项目备份'"
    @close="store.closeModal()"
    @submit="submit"
  >
    <form class="space-y-3.5" @submit.prevent="submit">
      <input
        type="text"
        name="username"
        autocomplete="username"
        tabindex="-1"
        aria-hidden="true"
        class="hidden"
      />
      <div class="flex flex-col gap-1.5">
        <label :for="pwdId" class="text-sm font-medium text-ink">备份密码</label>
        <div class="relative flex items-center">
          <input
            :id="pwdId"
            :name="pwdId"
            v-model="password"
            :type="showPassword ? 'text' : 'password'"
            :autocomplete="mode === 'export' ? 'new-password' : 'current-password'"
            :placeholder="mode === 'export' ? '至少 12 个字符' : ''"
            class="studio-input pr-9"
          />
          <button
            type="button"
            :aria-label="showPassword ? '隐藏密码' : '显示密码'"
            :title="showPassword ? '隐藏密码' : '显示密码'"
            class="absolute right-1 inline-flex size-7 items-center justify-center rounded-sm text-muted transition-colors duration-150 ease-studio hover:bg-hover hover:text-ink-strong"
            @click="showPassword = !showPassword"
          >
            <UiIcon :name="showPassword ? 'eyeOff' : 'eye'" :size="15" />
          </button>
        </div>
      </div>

      <div v-if="mode === 'export'" class="flex flex-col gap-1.5">
        <label :for="confirmId" class="text-sm font-medium text-ink">再次输入密码</label>
        <div class="relative flex items-center">
          <input
            :id="confirmId"
            :name="confirmId"
            v-model="confirm"
            :type="showConfirm ? 'text' : 'password'"
            autocomplete="new-password"
            class="studio-input pr-9"
          />
          <button
            type="button"
            :aria-label="showConfirm ? '隐藏密码' : '显示密码'"
            :title="showConfirm ? '隐藏密码' : '显示密码'"
            class="absolute right-1 inline-flex size-7 items-center justify-center rounded-sm text-muted transition-colors duration-150 ease-studio hover:bg-hover hover:text-ink-strong"
            @click="showConfirm = !showConfirm"
          >
            <UiIcon :name="showConfirm ? 'eyeOff' : 'eye'" :size="15" />
          </button>
        </div>
      </div>
    </form>

    <p v-if="mode === 'export'" class="rounded-lg bg-canvas px-3 py-2 text-xs leading-relaxed text-muted">
      浏览器使用 PBKDF2 和 AES-256-GCM 加密，密码不会上传；忘记密码后无法恢复。
    </p>

    <template #footer>
      <UiButton @click="store.closeModal()">取消</UiButton>
      <UiButton variant="primary" :disabled="busy" @click="submit">
        {{ mode === "export" ? "加密并下载" : "解密并导入" }}
      </UiButton>
    </template>
  </UiModal>
</template>

<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { CLIENTS } from "@/shared/model.js";
import { readUpload } from "@/utils/backup.js";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiSelect from "@/components/ui/UiSelect.vue";
import SettingsSyncSection from "./settings/SettingsSyncSection.vue";
import SettingsBackendsSection from "./settings/SettingsBackendsSection.vue";
import SettingsAppearanceSection from "./settings/SettingsAppearanceSection.vue";
import SettingsTemplatesSection from "./settings/SettingsTemplatesSection.vue";

const clientOptions = Object.entries(CLIENTS).map(([id, c]) => [id, c.name]);

const store = useSubGraft();

const backendOptions = computed(() =>
  store.prefs.value.backends.map((b) => [b.url, b.name]),
);

function setPreference(key, val) {
  if (
    key === "defaultBackend" &&
    store.state.project.backend === store.prefs.value.defaultBackend
  ) {
    store.state.project.backend = val;
  }
  if (
    key === "defaultClient" &&
    store.state.project.client === store.prefs.value.defaultClient
  ) {
    store.switchClient(val, { deferSave: true });
  }
  store.prefs.value[key] = val;
  store.savePrefs();
}

async function importBackup() {
  try {
    const raw = await readUpload(".json,.txt,.b64");
    if (raw === null) return;
    store.importBackupText(raw);
  } catch (err) {
    store.toast(err.message);
  }
}
</script>

<template>
  <div class="mx-auto grid max-w-[820px] gap-4">
    <SettingsSyncSection :backend-options="backendOptions" />

    <!-- Default preferences -->
    <section class="subgraft-panel p-5">
      <div class="mb-4 flex items-center gap-2">
        <UiIcon name="settings" :size="16" class="text-muted" />
        <h2 class="text-md font-semibold text-ink-strong">默认选项</h2>
      </div>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div class="flex flex-col gap-1.5">
          <span class="text-sm font-medium text-ink">默认客户端</span>
          <UiSelect
            :model-value="store.prefs.value.defaultClient"
            :options="clientOptions"
            client-picker
            aria-label="默认客户端"
            @update:model-value="setPreference('defaultClient', $event)"
          />
        </div>
        <div class="flex flex-col gap-1.5">
          <span class="text-sm font-medium text-ink">默认后端</span>
          <UiSelect
            v-if="backendOptions.length"
            :model-value="store.prefs.value.defaultBackend"
            :options="backendOptions"
            aria-label="默认后端"
            @update:model-value="setPreference('defaultBackend', $event)"
          />
          <div
            v-else
            class="flex min-h-9 items-center justify-between gap-2 rounded-md border border-line-control/75 bg-input px-3 py-1 text-sm text-muted"
          >
            <span class="truncate">未配置后端</span>
            <UiButton
              variant="soft-primary"
              size="sm"
              @click="store.openModal('backend', '添加自定义后端', { index: -1 })"
            >
              添加后端
            </UiButton>
          </div>
        </div>
      </div>
      <p class="mt-2.5 text-xs leading-relaxed text-muted">
        可在工作区切换当前客户端和后端
      </p>
    </section>

    <SettingsBackendsSection />

    <SettingsAppearanceSection />

    <!-- Data backup -->
    <section class="subgraft-panel p-5">
      <div class="mb-4 flex items-center gap-2">
        <UiIcon name="shield" :size="16" class="text-muted" />
        <h2 class="text-md font-semibold text-ink-strong">数据备份</h2>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <UiButton @click="store.exportOrdinaryBackup()">
          <UiIcon name="download" :size="15" />
          <span>普通备份</span>
        </UiButton>
        <UiButton
          variant="soft-primary"
          @click="store.openModal('backup', 'Base64 完整备份', { initialTab: 'export' })"
        >
          <UiIcon name="copy" :size="15" />
          <span>Base64 完整备份</span>
        </UiButton>
        <UiButton @click="importBackup">
          <UiIcon name="upload" :size="15" />
          <span>导入文件</span>
        </UiButton>
      </div>
      <p class="mt-2.5 text-xs leading-relaxed text-muted">
        普通备份排除订阅链接与凭据；Base64 完整备份为纯 JSON 编码，保留完整订阅链接、手动节点与客户端凭据（不含管理令牌）
      </p>
    </section>

    <SettingsTemplatesSection />
  </div>
</template>

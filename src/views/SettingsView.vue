<script setup>
import { computed, ref, useId } from "vue";
import { useStudio } from "@/stores";
import { CLIENTS } from "@/shared/model.js";
import { readUpload } from "@/utils/backup.js";
import { storageLabel } from "@/utils/storage.js";
import { EDITOR_THEMES } from "@/utils/editor-highlight.js";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiSelect from "@/components/ui/UiSelect.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import ClientLogo from "@/components/ui/ClientLogo.vue";

const CLIENT_ENTRIES = Object.entries(CLIENTS);
const clientOptions = CLIENT_ENTRIES.map(([id, c]) => [id, c.name]);

const store = useStudio();
const testingId = ref("");
const projectNameId = useId();
const currentOrigin = globalThis.location?.origin || "当前站点";

const backendOptions = computed(() =>
  store.prefs.value.backends.map((b) => [b.url, b.name]),
);

const themes = [
  ["light", "浅色"],
  ["dark", "深色"],
  ["system", "跟随系统"],
];

const editorThemePreviews = {
  auto: {
    bg: "linear-gradient(90deg, #f8fafd 50%, #111927 50%)",
    border: "#cbd6e6",
    key: "#225ad4",
    str: "#8ce0a8",
    num: "#b35900",
  },
  "github-light": {
    bg: "#ffffff",
    border: "#d8dee4",
    key: "#0550ae",
    str: "#0a3069",
    num: "#116329",
  },
  "one-dark": {
    bg: "#282c34",
    border: "#3e4451",
    key: "#e06c75",
    str: "#98c379",
    num: "#61afef",
  },
  nord: {
    bg: "#2e3440",
    border: "#434c5e",
    key: "#88c0d0",
    str: "#a3be8c",
    num: "#ebcb8b",
  },
  "tokyo-night": {
    bg: "#1a1b26",
    border: "#292e42",
    key: "#7aa2f7",
    str: "#9ece6a",
    num: "#bb9af7",
  },
};

const currentEditorTheme = computed(() => store.prefs.value.editorTheme || "auto");

function setPreference(key, val) {
  store.prefs.value[key] = val;
  store.savePrefs();
}

function setTheme(mode) {
  store.prefs.value.theme = mode;
  store.applyTheme();
  store.savePrefs();
}

function setEditorTheme(id) {
  store.prefs.value.editorTheme = id;
  store.savePrefs();
}

async function testBackend(target) {
  if (!target) return;
  testingId.value = target.id;
  const started = performance.now();
  try {
    const d = await store.backendInfo(target.url, true);
    store.toast(`${Math.round(performance.now() - started)} ms · ${d.database} · ${d.refreshSeconds} 秒缓存 · ${d.unusedDays} 天闲置`);
  } catch (err) {
    store.toast(err.message);
  } finally {
    if (testingId.value === target.id) testingId.value = "";
  }
}

function deleteBackend(idx) {
  const list = store.prefs.value.backends;
  if (!list[idx]?.url) return;
  const [removed] = list.splice(idx, 1);
  store.setBackendStorageDraft(removed);
  if (store.prefs.value.defaultBackend === removed.url) {
    store.prefs.value.defaultBackend = list[0].url;
  }
  if (store.state.project.backend === removed.url) {
    store.state.project.backend = store.prefs.value.defaultBackend;
  }
  store.save({ immediatePersist: true });
}

async function importBackup() {
  try {
    const raw = await readUpload(".json");
    if (raw === null) return;
    store.importParsedBackup(JSON.parse(raw));
  } catch (err) {
    store.toast(err.message);
  }
}

function openClientConfig(clientId) {
  store.switchClient(clientId);
  store.navigate("config", "general");
}

async function useSavedTemplate(tpl) {
  try {
    store.switchClient(tpl.client);
    await store.installTemplate(tpl.id);
    store.save({ immediatePersist: true });
    store.navigate("convert");
  } catch (err) {
    store.toast(err.message);
  }
}

function deleteSavedTemplate(id) {
  store.state.project.customTemplates =
    store.state.project.customTemplates.filter((t) => t.id !== id);
  store.save({ immediatePersist: true });
}
</script>

<template>
  <div class="mx-auto grid max-w-[820px] gap-4">
    <!-- Default preferences -->
    <section class="studio-panel p-5">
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
            :model-value="store.prefs.value.defaultBackend"
            :options="backendOptions"
            aria-label="默认后端"
            @update:model-value="setPreference('defaultBackend', $event)"
          />
        </div>
      </div>
      <p class="mt-2.5 text-xs leading-relaxed text-muted">
        下次打开时使用默认选项；当前客户端可在工作区切换。
      </p>
    </section>

    <!-- Backends -->
    <section
      id="backend-settings"
      class="studio-panel scroll-mt-4 p-5"
    >
      <div class="mb-4 flex items-center gap-2">
        <UiIcon name="server" :size="16" class="text-muted" />
        <h2 class="text-md font-semibold text-ink-strong">工坊后端</h2>
        <span class="flex-1" />
        <UiButton
          variant="soft-primary"
          size="sm"
          @click="store.openModal('backend', '添加自定义后端', { index: -1 })"
        >
          <UiIcon name="plus" :size="15" />
          <span>添加后端</span>
        </UiButton>
      </div>

      <UiEntryList class="flex flex-col">
        <div
          v-for="(b, idx) in store.prefs.value.backends"
          :key="b.id"
          :class="[
            'flex items-center gap-2.5 transition-colors duration-150',
            idx > 0 ? 'border-t border-line-subtle pt-3' : '',
            idx < store.prefs.value.backends.length - 1 ? 'pb-3' : '',
          ]"
        >
          <span
            class="grid size-8 flex-none place-items-center rounded-md bg-accent-soft text-accent"
          >
            <UiIcon name="server" :size="15" />
          </span>
          <div class="min-w-0 flex-1">
            <div class="flex min-w-0 items-baseline gap-2">
              <strong class="max-w-[55%] flex-none truncate text-sm font-medium text-ink-strong" :title="b.name">
                {{ b.name }}
              </strong>
              <small class="min-w-0 truncate text-xs text-muted" :title="b.url || currentOrigin">
                {{ b.url || currentOrigin }}
              </small>
            </div>
            <small class="mt-0.5 block text-xs text-muted">
              {{ storageLabel(b.storage) }}
            </small>
          </div>
          <span
            v-if="b.url === store.prefs.value.defaultBackend"
            class="studio-badge bg-success-soft px-2 font-medium whitespace-nowrap text-success"
          >
            默认
          </span>
          <UiButton
            variant="ghost"
            size="sm"
            :disabled="testingId === b.id"
            @click="testBackend(b)"
          >
            测速
          </UiButton>
          <UiButton
            v-if="b.url"
            variant="ghost"
            size="sm"
            icon-only
            aria-label="编辑后端"
            @click="store.openModal('backend', '编辑后端', { index: idx })"
          >
            <UiIcon name="edit" :size="15" />
          </UiButton>
          <UiButton
            v-if="b.url"
            variant="danger"
            size="sm"
            icon-only
            aria-label="删除后端"
            title="删除"
            @click="deleteBackend(idx)"
          >
            <UiIcon name="trash" :size="15" />
          </UiButton>
        </div>
      </UiEntryList>
    </section>

    <!-- Appearance -->
    <section class="studio-panel p-5">
      <div class="mb-4 flex items-center gap-2">
        <UiIcon name="moon" :size="16" class="text-muted" />
        <h2 class="text-md font-semibold text-ink-strong">外观主题</h2>
      </div>

      <div class="space-y-4">
        <div>
          <h3 class="mb-2 text-xs font-medium text-muted">色彩模式</h3>
          <div role="group" aria-label="色彩模式" class="flex gap-3 max-md:gap-1.5">
            <button
              v-for="[id, label] in themes"
              :key="id"
              type="button"
              :aria-pressed="store.prefs.value.theme === id"
              :class="[
                'inline-flex min-w-33 items-center justify-start gap-3 rounded-lg border px-3 py-2 text-sm transition-[background-color,border-color,color] duration-150 ease-studio max-md:min-w-0 max-md:flex-1 max-md:flex-col max-md:gap-1.5 max-md:px-1.5 max-md:py-2.5 max-md:text-xs',
                store.prefs.value.theme === id
                  ? 'border-accent/55 bg-accent-soft font-semibold text-accent shadow-card dark:text-[#a6c8ff]'
                  : 'studio-subcard font-normal text-ink hover:border-line-control hover:bg-hover/50',
              ]"
              @click="setTheme(id)"
            >
              <span
                :class="[
                  'flex h-6 w-7.5 flex-col gap-0.5 rounded-sm border p-1',
                  id === 'dark'
                    ? 'border-[#334157] bg-[#334157]'
                    : id === 'system'
                      ? 'border-[#dbe3f0] [background:linear-gradient(90deg,#f7f9fd_50%,#334157_50%)]'
                      : 'border-[#dbe3f0] bg-[#f7f9fd]',
                ]"
                aria-hidden="true"
              >
                <i
                  :class="[
                    'block h-1 w-full rounded-sm',
                    id === 'dark' ? 'bg-[#7184a3]' : 'bg-[#d5e1f5]',
                  ]"
                />
                <i
                  :class="[
                    'block h-1 w-2/3 rounded-sm',
                    id === 'dark' ? 'bg-[#7184a3]' : 'bg-[#d5e1f5]',
                  ]"
                />
              </span>
              <span>{{ label }}</span>
              <UiIcon
                v-if="store.prefs.value.theme === id"
                name="check"
                :size="14"
                class="ml-auto text-accent max-md:hidden"
              />
            </button>
          </div>
        </div>

        <div class="border-t border-line-subtle pt-4">
          <h3 class="mb-2 text-xs font-medium text-muted">编辑器主题</h3>
          <div
            role="group"
            aria-label="编辑器主题"
            class="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
          >
            <button
              v-for="[id, label, desc] in EDITOR_THEMES"
              :key="id"
              type="button"
              :aria-pressed="currentEditorTheme === id"
              :class="[
                'flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-[background-color,border-color,color] duration-150 ease-studio',
                currentEditorTheme === id
                  ? 'border-accent/55 bg-accent-soft text-accent shadow-card dark:text-[#a6c8ff]'
                  : 'studio-subcard text-ink hover:border-line-control hover:bg-hover/50',
              ]"
              @click="setEditorTheme(id)"
            >
              <span
                aria-hidden="true"
                class="flex h-7 w-9 flex-none flex-col justify-center gap-1 rounded-sm border p-1.5"
                :style="{
                  background: editorThemePreviews[id].bg,
                  borderColor: editorThemePreviews[id].border,
                }"
              >
                <span class="flex items-center gap-1">
                  <i
                    class="block h-1 w-3 rounded-[1px]"
                    :style="{ backgroundColor: editorThemePreviews[id].key }"
                  />
                  <i
                    class="block h-1 w-2.5 rounded-[1px]"
                    :style="{ backgroundColor: editorThemePreviews[id].str }"
                  />
                </span>
                <span class="flex items-center gap-1 pl-1">
                  <i
                    class="block h-1 w-2 rounded-[1px]"
                    :style="{ backgroundColor: editorThemePreviews[id].num }"
                  />
                  <i
                    class="block h-1 w-3 rounded-[1px]"
                    :style="{ backgroundColor: editorThemePreviews[id].key }"
                  />
                </span>
              </span>

              <span class="min-w-0 flex-1">
                <strong
                  :class="[
                    'block text-sm leading-tight',
                    currentEditorTheme === id
                      ? 'font-semibold text-accent dark:text-[#a6c8ff]'
                      : 'font-medium text-ink-strong',
                  ]"
                >
                  {{ label }}
                </strong>
                <small class="mt-0.5 block truncate text-xs text-muted">
                  {{ desc }}
                </small>
              </span>

              <UiIcon
                v-if="currentEditorTheme === id"
                name="check"
                :size="14"
                class="shrink-0 text-accent"
              />
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- Data backup -->
    <section class="studio-panel p-5">
      <div class="mb-4 flex items-center gap-2">
        <UiIcon name="shield" :size="16" class="text-muted" />
        <h2 class="text-md font-semibold text-ink-strong">数据备份</h2>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <UiButton @click="store.exportOrdinaryBackup()">
          <UiIcon name="download" :size="15" />
          <span>普通备份</span>
        </UiButton>
        <UiButton @click="store.openModal('encrypted-export', '加密导出工作台')">
          <UiIcon name="shield" :size="15" />
          <span>加密备份</span>
        </UiButton>
        <UiButton @click="importBackup">导入备份</UiButton>
      </div>
      <p class="mt-2.5 text-xs leading-relaxed text-muted">
        普通备份排除订阅和节点凭据。加密备份保留完整数据，使用密码在本机加密。
      </p>
    </section>

    <!-- Project configs & Custom Templates -->
    <section
      id="template-settings"
      class="studio-panel scroll-mt-4 p-5"
    >
      <div class="mb-4 flex items-center gap-2">
        <UiIcon name="layers" :size="16" class="text-muted" />
        <h2 class="text-md font-semibold text-ink-strong">配置列表</h2>
        <span class="flex-1" />
        <UiButton
          variant="soft-primary"
          size="sm"
          @click="store.newBlankTemplate()"
        >
          <UiIcon name="plus" :size="15" />
          <span>新建空白模板</span>
        </UiButton>
      </div>

      <label :for="projectNameId" class="mb-3 flex flex-col gap-1.5">
        <span class="text-sm font-medium text-ink">当前项目名称</span>
        <input
          :id="projectNameId"
          :name="projectNameId"
          :value="store.state.project.name"
          type="text"
          class="studio-input"
          @input="
            store.state.project.name = $event.target.value;
            store.saveTyping('project-name');
          "
          @blur="store.endEditGroup()"
        />
      </label>

      <div class="grid grid-cols-1 gap-x-5 sm:grid-cols-2">
        <div
          v-for="[id, client] in CLIENT_ENTRIES"
          :key="id"
          class="flex items-center gap-2.5 border-b border-line-subtle py-3 transition-colors duration-150"
        >
          <ClientLogo :client="id" size="sm" />
          <div class="min-w-0 flex-1">
            <strong class="block truncate text-sm font-medium text-ink-strong">
              {{ client.name }}
            </strong>
            <small class="mt-0.5 block truncate text-xs text-muted">
              {{
                store.state.project.clients[id].templateId
                  ? store.state.project.clients[id].templateName
                  : "尚未创建配置"
              }}
            </small>
          </div>
          <UiButton variant="ghost" size="sm" @click="openClientConfig(id)">
            编辑
          </UiButton>
        </div>
      </div>

      <h3 class="mt-5 mb-2.5 text-xs font-semibold text-muted">
        我的模板
      </h3>
      <UiEntryList class="flex flex-col">
        <div
          v-for="t in store.state.project.customTemplates"
          :key="t.id"
          class="flex items-center gap-2 border-t border-line-subtle py-2.5 transition-colors duration-150"
        >
          <span class="flex min-w-0 flex-1 items-center gap-2 text-sm text-ink-strong">
            <UiIcon name="file" :size="15" class="flex-none text-muted" />
            <span class="truncate">{{ t.name }}</span>
            <small class="flex-none text-xs text-muted">
              {{ CLIENTS[t.client]?.name || t.client }}
            </small>
          </span>
          <UiButton variant="soft-primary" size="sm" @click="useSavedTemplate(t)">
            使用
          </UiButton>
          <UiButton
            variant="danger"
            size="sm"
            icon-only
            title="删除模板"
            aria-label="删除模板"
            @click="deleteSavedTemplate(t.id)"
          >
            <UiIcon name="trash" :size="15" />
          </UiButton>
        </div>
      </UiEntryList>
      <Transition name="studio-fade">
        <p
          v-if="!store.state.project.customTemplates.length"
          class="text-xs leading-relaxed text-muted"
        >
          还没有个人模板。在配置页面编辑后，可以保存为模板。
        </p>
      </Transition>
    </section>
  </div>
</template>

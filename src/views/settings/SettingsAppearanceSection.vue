<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { DEFAULT_EDITOR_THEME, editorThemes } from "@/shared/editor-themes.js";
import { useI18n } from "@/composables/use-i18n.js";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiIcon from "@/components/ui/UiIcon.vue";

const LANGUAGES = [
  ["zh-CN", "简体中文", "中"],
  ["en", "English", "EN"],
];

const store = useSubGraft();
const { t, locale } = useI18n();
const themes = computed(() => [
  ["light", t("浅色", "Light")],
  ["dark", t("深色", "Dark")],
  ["system", t("跟随系统", "System")],
]);
const editorThemeList = computed(() => editorThemes(locale.value));
const currentEditorTheme = computed(
  () => store.prefs.value.editorTheme || DEFAULT_EDITOR_THEME,
);

function setTheme(mode) {
  store.prefs.value.theme = mode;
  store.applyTheme();
  store.savePrefs();
}

function setEditorTheme(id) {
  store.prefs.value.editorTheme = id;
  store.savePrefs();
}
</script>

<template>
  <section class="subgraft-panel p-5">
    <div class="mb-4 flex items-center gap-2">
      <UiIcon name="moon" :size="16" class="text-muted" />
      <h2 class="text-md font-semibold text-ink-strong">{{ t("外观与语言", "Appearance & Language") }}</h2>
    </div>

    <div class="space-y-4">
      <UiToggleRow
        :label="t('显示配置字段名', 'Show configuration field names')"
        :model-value="Boolean(store.prefs.value.showFieldKeys)"
        @update:model-value="store.prefs.value.showFieldKeys = $event; store.savePrefs()"
      />
      <div>
        <h3 class="mb-2 text-xs font-medium text-muted">{{ t("色彩模式", "Color Mode") }}</h3>
        <div role="group" :aria-label="t('色彩模式', 'Color mode')" class="flex gap-3 max-md:gap-1.5">
          <button
            v-for="[id, label] in themes"
            :key="id"
            type="button"
            :aria-pressed="store.prefs.value.theme === id"
            :class="[
              'inline-flex min-w-33 items-center justify-start gap-3 rounded-lg border px-3 py-2 text-sm transition-[background-color,border-color,color] duration-150 ease-subgraft max-md:min-w-0 max-md:flex-1 max-md:flex-col max-md:gap-1.5 max-md:px-1.5 max-md:py-2.5 max-md:text-xs',
              store.prefs.value.theme === id
                ? 'border-accent/55 bg-accent-soft font-semibold text-accent-ink shadow-card'
                : 'subgraft-subcard font-normal text-ink hover:border-line-control hover:bg-hover/50',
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
        <h3 class="mb-2 text-xs font-medium text-muted">{{ t("界面语言", "Language") }}</h3>
        <div role="group" :aria-label="t('界面语言', 'Language')" class="flex gap-3 max-md:gap-1.5">
          <button
            v-for="[id, label, badge] in LANGUAGES"
            :key="id"
            type="button"
            :aria-pressed="store.locale.value === id"
            :class="[
              'inline-flex min-w-36 items-center justify-start gap-2.5 rounded-lg border px-3 py-2 text-sm transition-[background-color,border-color,color] duration-150 ease-subgraft max-md:min-w-0 max-md:flex-1 max-md:justify-center max-md:px-2 max-md:py-2 max-md:text-xs',
              store.locale.value === id
                ? 'border-accent/55 bg-accent-soft font-semibold text-accent-ink shadow-card'
                : 'subgraft-subcard font-normal text-ink hover:border-line-control hover:bg-hover/50',
            ]"
            @click="store.setLocale(id)"
          >
            <span
              aria-hidden="true"
              :class="[
                'inline-flex h-6 min-w-7 items-center justify-center rounded-sm border px-1 text-xs font-semibold',
                store.locale.value === id
                  ? 'border-accent/35 bg-surface/80 text-accent-ink'
                  : 'border-line bg-canvas text-muted',
              ]"
            >
              {{ badge }}
            </span>
            <span>{{ label }}</span>
            <UiIcon
              v-if="store.locale.value === id"
              name="check"
              :size="14"
              class="ml-auto text-accent max-md:hidden"
            />
          </button>
        </div>
      </div>

      <div class="border-t border-line-subtle pt-4">
        <h3 class="mb-2 text-xs font-medium text-muted">{{ t("编辑器主题", "Editor Theme") }}</h3>
        <div
          role="group"
          :aria-label="t('编辑器主题', 'Editor theme')"
          class="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
        >
          <button
            v-for="[id, label, desc] in editorThemeList"
            :key="id"
            type="button"
            :aria-pressed="currentEditorTheme === id"
            :class="[
              'flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-[background-color,border-color,color] duration-150 ease-subgraft',
              currentEditorTheme === id
                ? 'border-accent/55 bg-accent-soft text-accent-ink shadow-card'
                : 'subgraft-subcard text-ink hover:border-line-control hover:bg-hover/50',
            ]"
            @click="setEditorTheme(id)"
          >
            <span
              aria-hidden="true"
              class="subgraft-editor-swatch flex h-7 w-9 flex-none flex-col justify-center gap-1 rounded-sm border p-1.5"
              :data-editor-theme="id"
            >
              <span class="flex items-center gap-1">
                <i class="block h-1 w-3 rounded-[1px] bg-[var(--ed-tok-key)]" />
                <i class="block h-1 w-2.5 rounded-[1px] bg-[var(--ed-tok-string)]" />
              </span>
              <span class="flex items-center gap-1 pl-1">
                <i class="block h-1 w-2 rounded-[1px] bg-[var(--ed-tok-number)]" />
                <i class="block h-1 w-3 rounded-[1px] bg-[var(--ed-tok-key)]" />
              </span>
            </span>

            <span class="min-w-0 flex-1">
              <strong
                :class="[
                  'block text-sm leading-tight',
                  currentEditorTheme === id
                    ? 'font-semibold text-accent-ink'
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
</template>

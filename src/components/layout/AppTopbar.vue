<script setup>
import { computed } from "vue";
import { useStudio } from "@/stores";
import { CLIENTS, selectedTemplate } from "@/shared/model.js";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiSelect from "@/components/ui/UiSelect.vue";
import UiDropdown from "@/components/ui/UiDropdown.vue";
import TemplateMenu from "@/components/studio/TemplateMenu.vue";

const store = useStudio();

const tabs = [
  ["convert", "link", "订阅转换"],
  ["config", "layers", "配置页面"],
  ["settings", "settings", "设置"],
];

const clientOptions = computed(() =>
  Object.entries(CLIENTS).map(([id, c]) => [id, c.name]),
);

const currentTpl = computed(() => selectedTemplate(store.state.project));

const activeTemplateLabel = computed(() =>
  store.isBackendDefault.value
    ? "后端默认"
    : currentTpl.value?.name || store.cfg.value.templateName || "自定义配置",
);

const indicatorTransform = computed(() => {
  if (store.state.appView === "config") return "translateX(calc(100% + 2px))";
  if (store.state.appView === "settings") return "translateX(calc(200% + 4px))";
  return "translateX(0)";
});

function openHelpPlaceholder() {
  store.toast("使用帮助入口已预留。");
}

function openGithubPlaceholder() {
  store.toast("GitHub 链接已预留。");
}
</script>

<template>
  <header
    class="relative z-20 flex h-11 flex-none items-center justify-center px-1 max-md:contents"
  >
    <!-- Mobile floating top-left pills (config view): Client switcher + Template switcher -->
    <Transition name="studio-fade">
      <div
        v-if="store.state.appView === 'config'"
        class="studio-mobile-top fixed top-[calc(10px+env(safe-area-inset-top))] left-3 z-30 flex max-w-[calc(100vw-112px)] items-center gap-1.5 md:hidden"
      >
        <div
          class="studio-client-pill flex h-[42px] min-w-0 max-w-[144px] items-center rounded-full border border-glass-border bg-glass shadow-capsule backdrop-blur-xl"
        >
          <UiSelect
            :model-value="store.state.project.client"
            :options="clientOptions"
            client-picker
            bare
            size="sm"
            aria-label="切换客户端"
            @update:model-value="store.switchClient($event)"
          />
        </div>

        <div class="min-w-0 flex-1">
          <UiDropdown align="left" :min-width="205">
            <template #trigger="{ toggle, open }">
              <button
                type="button"
                :aria-expanded="open"
                :aria-label="`当前模板：${activeTemplateLabel}`"
                :class="[
                  'flex h-[42px] max-w-full items-center gap-1 rounded-full border border-glass-border bg-glass px-3.5 text-xs font-medium shadow-capsule backdrop-blur-xl transition-colors duration-150 ease-studio',
                  open
                    ? 'border-accent text-accent'
                    : 'text-ink-strong hover:bg-hover/70',
                ]"
                @click="toggle"
              >
                <span class="min-w-0 truncate">{{ activeTemplateLabel }}</span>
                <UiIcon name="chevronsUpDown" :size="13" class="shrink-0 text-muted" />
              </button>
            </template>
            <template #menu="{ close }">
              <TemplateMenu :close="close" />
            </template>
          </UiDropdown>
        </div>
      </div>
    </Transition>

    <!-- Desktop centered capsule group / Mobile floating bottom dock + top-right pill -->
    <div class="relative flex items-center justify-center max-md:contents">
      <nav
        aria-label="主导航"
        class="studio-mobile-bottom relative isolate grid w-[min(352px,100%)] max-w-full grid-cols-3 gap-0.5 rounded-full border border-glass-border bg-glass p-1 shadow-capsule backdrop-blur-xl max-md:fixed max-md:bottom-[calc(10px+env(safe-area-inset-bottom))] max-md:left-1/2 max-md:z-30 max-md:w-[min(calc(100%-24px),368px)] max-md:-translate-x-1/2"
      >
        <span
          aria-hidden="true"
          :style="{ transform: indicatorTransform }"
          class="pointer-events-none absolute top-1 bottom-1 left-1 -z-10 w-[calc((100%-12px)/3)] rounded-full bg-glass-pill shadow-segment-thumb ring-1 ring-slate-900/[0.06] transition-transform duration-300 ease-studio dark:ring-white/15"
        />

        <button
          v-for="[id, ico, label] in tabs"
          :key="id"
          type="button"
          :aria-pressed="store.state.appView === id"
          :class="[
            'studio-desktop-control relative inline-flex items-center justify-center gap-1.5 rounded-full border-0 bg-transparent px-3 text-sm whitespace-nowrap transition-colors duration-150 ease-studio max-md:min-h-10 max-md:flex-col max-md:gap-0.5 max-md:px-1 max-md:py-1 max-md:text-[11px] max-md:leading-none',
            store.state.appView === id
              ? 'font-semibold text-accent dark:text-[#b4d2ff]'
              : 'font-medium text-ink/70 hover:text-ink-strong dark:text-[#98b4dc] dark:hover:text-white',
          ]"
          @click="store.navigate(id)"
        >
          <UiIcon :name="ico" :size="15" />
          <span>{{ label }}</span>
        </button>
      </nav>

      <!-- Floating elliptical Help (book) + GitHub pill adjacent to tab bar (top-right floating on mobile) -->
      <div
        role="group"
        aria-label="帮助与项目链接"
        class="studio-mobile-top inline-flex items-center gap-0.5 rounded-full border border-glass-border bg-glass shadow-capsule backdrop-blur-xl md:absolute md:top-1/2 md:left-[calc(100%+10px)] md:-translate-y-1/2 md:p-1 max-md:fixed max-md:top-[calc(10px+env(safe-area-inset-top))] max-md:right-3 max-md:z-30 max-md:h-[42px]"
      >
        <button
          type="button"
          title="使用帮助（预留）"
          aria-label="使用帮助"
          class="studio-desktop-control inline-flex w-8 items-center justify-center rounded-full text-ink/75 transition-colors duration-150 ease-studio hover:bg-hover/80 hover:text-ink-strong active:scale-95 max-md:size-10"
          @click="openHelpPlaceholder"
        >
          <UiIcon name="bookOpen" :size="15" />
        </button>
        <button
          type="button"
          title="GitHub（预留）"
          aria-label="GitHub"
          class="studio-desktop-control inline-flex w-8 items-center justify-center rounded-full text-ink/75 transition-colors duration-150 ease-studio hover:bg-hover/80 hover:text-ink-strong active:scale-95 max-md:size-10"
          @click="openGithubPlaceholder"
        >
          <UiIcon name="github" :size="15" />
        </button>
      </div>
    </div>
  </header>
</template>

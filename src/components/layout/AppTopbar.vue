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
  if (store.state.appView === "config") return "translateX(calc(100% + 4px))";
  if (store.state.appView === "settings") return "translateX(calc(200% + 8px))";
  return "translateX(0)";
});
</script>

<template>
  <header
    :class="[
      'relative z-10 flex h-12 flex-none items-center justify-center px-1 max-md:h-auto max-md:px-0.5',
      store.state.appView === 'config'
        ? 'max-md:min-h-9 max-md:justify-between max-md:gap-2'
        : 'max-md:hidden',
    ]"
  >
    <!-- Mobile config topbar: Client switcher (left) + Template switcher (right) -->
    <template v-if="store.state.appView === 'config'">
      <div class="w-40 min-w-0 md:hidden">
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

      <div class="min-w-0 max-w-[52%] md:hidden">
        <UiDropdown align="right" :min-width="210">
          <template #trigger="{ toggle, open }">
            <button
              type="button"
              :aria-expanded="open"
              :aria-label="`当前模板：${activeTemplateLabel}`"
              :class="[
                'flex min-h-8 w-full items-center gap-1.5 rounded-lg border border-line bg-surface/90 px-2.5 py-1 text-xs font-medium transition-colors duration-150 ease-studio',
                open ? 'border-accent text-accent' : 'text-ink-strong hover:bg-hover',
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
    </template>

    <!-- Floating tinted glass pill navigation (desktop top / mobile bottom dock) -->
    <nav
      aria-label="主导航"
      class="relative isolate grid w-[min(368px,100%)] max-w-full grid-cols-3 gap-1 rounded-full border border-glass-border bg-glass p-1.5 shadow-capsule backdrop-blur-xl max-md:fixed max-md:bottom-[calc(8px+env(safe-area-inset-bottom))] max-md:left-1/2 max-md:z-30 max-md:w-[min(calc(100%-20px),395px)] max-md:-translate-x-1/2"
    >
      <span
        aria-hidden="true"
        :style="{ transform: indicatorTransform }"
        class="pointer-events-none absolute top-1.5 bottom-1.5 left-1.5 -z-10 w-[calc((100%-20px)/3)] rounded-full bg-glass-pill shadow-segment-thumb ring-1 ring-slate-900/[0.06] transition-transform duration-300 ease-studio dark:ring-white/15"
      />

      <button
        v-for="[id, ico, label] in tabs"
        :key="id"
        type="button"
        :aria-pressed="store.state.appView === id"
        :class="[
          'relative inline-flex min-h-8 items-center justify-center gap-1.5 rounded-full border-0 bg-transparent px-3 py-1 text-sm whitespace-nowrap transition-colors duration-150 ease-studio max-md:min-h-10 max-md:flex-col max-md:gap-0.5 max-md:px-1 max-md:py-1 max-md:text-xs',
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
  </header>
</template>

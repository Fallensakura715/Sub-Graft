<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useStudio } from "@/stores";
import { useSlidingIndicator } from "@/composables/use-sliding-indicator.js";
import { CLIENTS, selectedTemplate } from "@/shared/model.js";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiSelect from "@/components/ui/UiSelect.vue";
import UiDropdown from "@/components/ui/UiDropdown.vue";
import TemplateMenu from "@/components/studio/TemplateMenu.vue";

const store = useStudio();
const navRef = ref(null);
const itemRefs = new Map();
const canScrollLeft = ref(false);
const canScrollRight = ref(false);

function setItemRef(id, el) {
  if (el) itemRefs.set(id, el);
  else itemRefs.delete(id);
}

const indicator = useSlidingIndicator(
  navRef,
  () => itemRefs.get(store.state.page) || null,
  () => [store.state.page, store.state.project.client, store.navList.value.length],
);

const clientOptions = computed(() =>
  Object.entries(CLIENTS).map(([id, c]) => [id, c.name]),
);

const groupCount = computed(() =>
  store.state.project.client === "xray"
    ? store.cfg.value.nodes?.length || 0
    : store.cfg.value.groups.length,
);

const currentTpl = computed(() => selectedTemplate(store.state.project));

const activeTemplateLabel = computed(() =>
  store.isBackendDefault.value
    ? "后端默认"
    : currentTpl.value?.name || store.cfg.value.templateName || "自定义配置",
);

function navCount(id) {
  if (id === "rules") return store.cfg.value.rules.length;
  if (id === "groups") return groupCount.value;
  return null;
}

function updateScrollHints() {
  const el = navRef.value;
  if (!el) {
    canScrollLeft.value = false;
    canScrollRight.value = false;
    return;
  }
  const maxScroll = el.scrollWidth - el.clientWidth;
  canScrollLeft.value = maxScroll > 4 && el.scrollLeft > 4;
  canScrollRight.value = maxScroll > 4 && el.scrollLeft < maxScroll - 4;
}

function ensureActiveVisible() {
  const el = itemRefs.get(store.state.page);
  if (el && typeof el.scrollIntoView === "function" && window.innerWidth < 768) {
    el.scrollIntoView({ behavior: "smooth", inline: "nearest", block: "nearest" });
  }
}

watch(
  () => [store.state.page, store.state.project.client, store.navList.value.length],
  async () => {
    await nextTick();
    ensureActiveVisible();
    updateScrollHints();
  },
);

let ro = null;
onMounted(() => {
  updateScrollHints();
  if (typeof ResizeObserver === "function" && navRef.value) {
    ro = new ResizeObserver(updateScrollHints);
    ro.observe(navRef.value);
  }
});

onBeforeUnmount(() => {
  ro?.disconnect();
  ro = null;
});
</script>

<template>
  <!-- Desktop: left vertical sidebar. Mobile: compact top section strip below floating pills. -->
  <aside
    class="studio-mobile-top relative flex w-full shrink-0 flex-row items-center gap-1 border-b border-line/80 bg-sidebar/95 px-2.5 pt-[calc(58px+env(safe-area-inset-top))] pb-2 backdrop-blur-md max-md:fixed max-md:inset-x-0 max-md:top-0 max-md:z-10 md:z-10 md:w-50 md:flex-col md:items-stretch md:overflow-y-auto md:border-r md:border-b-0 md:bg-sidebar md:px-3 md:pt-4 md:pb-3 md:shadow-sidebar md:backdrop-blur-none max-[1050px]:md:w-46"
  >
    <!-- Workspace client switcher (desktop) -->
    <div class="mb-2.5 hidden min-w-0 items-center pb-1 md:flex">
      <UiSelect
        :model-value="store.state.project.client"
        :options="clientOptions"
        client-picker
        bare
        aria-label="切换客户端"
        @update:model-value="store.switchClient($event)"
      />
    </div>

    <!-- Config section navigation with sliding indicator & mobile horizontal fade affordance -->
    <div class="relative min-w-0 flex-1 md:flex-none">
      <div
        v-if="canScrollLeft"
        aria-hidden="true"
        class="pointer-events-none absolute inset-y-0 left-0 z-10 w-7 bg-gradient-to-r from-sidebar to-transparent md:hidden"
      />
      <div
        v-if="canScrollRight"
        aria-hidden="true"
        class="pointer-events-none absolute inset-y-0 right-0 z-10 w-8 bg-gradient-to-l from-sidebar to-transparent md:hidden"
      />

      <nav
        ref="navRef"
        aria-label="配置栏目"
        class="scrollbar-none relative isolate flex min-w-0 gap-1 overflow-x-auto md:grid md:gap-0.5 md:overflow-visible"
        @scroll.passive="updateScrollHints"
      >
        <span
          aria-hidden="true"
          :style="indicator.style.value"
          :class="[
            'pointer-events-none absolute top-0 left-0 -z-10 rounded-md bg-accent-soft',
            indicator.visible.value ? 'opacity-100' : 'opacity-0',
            indicator.animate.value
              ? 'transition-[transform,width,height,opacity] duration-200 ease-studio'
              : '',
          ]"
        />

        <button
          v-for="[id, ico, label] in store.navList.value"
          :key="id"
          :ref="(el) => setItemRef(id, el)"
          type="button"
          :aria-current="store.state.page === id ? 'page' : undefined"
          :class="[
            'relative flex min-h-8 shrink-0 items-center gap-2 rounded-md border-0 bg-transparent px-2.5 py-1.5 text-sm whitespace-nowrap transition-colors duration-150 ease-studio max-md:px-2.5 max-md:text-xs md:min-h-9 md:w-full md:justify-start',
            store.state.page === id
              ? 'font-semibold text-accent'
              : 'font-medium text-muted hover:bg-hover/70 hover:text-ink-strong',
          ]"
          @click="store.navigate('config', id)"
        >
          <UiIcon :name="ico" :size="15" />
          <span class="truncate">{{ label }}</span>
          <span
            v-if="navCount(id) !== null"
            :class="[
              'ml-auto hidden text-xs tabular-nums md:inline',
              store.state.page === id ? 'text-accent' : 'text-muted',
            ]"
          >
            {{ navCount(id) }}
          </span>
        </button>
      </nav>
    </div>

    <!-- Bottom template switcher (desktop only; mobile uses AppTopbar header chip) -->
    <div class="mt-auto hidden flex-none border-t border-line-subtle pt-2.5 md:block">
      <UiDropdown direction="up" :min-width="205" class="w-full">
        <template #trigger="{ toggle, open }">
          <button
            type="button"
            :aria-expanded="open"
            :aria-label="`当前模板：${activeTemplateLabel}`"
            :title="`切换或管理模板：${activeTemplateLabel}`"
            :class="[
              'studio-desktop-control relative flex w-full items-center justify-between gap-2 rounded-md border-0 bg-transparent px-2.5 text-left text-sm transition-colors duration-150 ease-studio',
              open
                ? 'bg-accent-soft font-semibold text-accent'
                : 'font-medium text-muted hover:bg-hover/70 hover:text-ink-strong',
            ]"
            @click="toggle"
          >
            <span class="relative min-w-0 flex-1 overflow-hidden">
              <Transition name="studio-subtle-fade" mode="out-in">
                <span :key="activeTemplateLabel" class="block truncate">
                  {{ activeTemplateLabel }}
                </span>
              </Transition>
            </span>
            <UiIcon
              name="chevronsUpDown"
              :size="15"
              :class="[
                'flex-none transition-colors duration-150 ease-studio',
                open ? 'text-accent' : 'text-muted',
              ]"
            />
          </button>
        </template>

        <template #menu="{ close }">
          <TemplateMenu :close="close" />
        </template>
      </UiDropdown>
    </div>
  </aside>
</template>

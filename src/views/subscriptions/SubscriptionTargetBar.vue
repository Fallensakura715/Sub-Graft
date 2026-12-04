<script setup>
import { computed, onActivated, ref } from "vue";
import { useSubGraft } from "@/stores";
import { CLIENTS } from "@/shared/model.js";
import { hasBuiltinBackend } from "@/utils/api.js";
import { useSlidingIndicator } from "@/composables/use-sliding-indicator.js";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiDropdown from "@/components/ui/UiDropdown.vue";
import ClientLogo from "@/components/ui/ClientLogo.vue";
import TemplateMenu from "@/components/subgraft/TemplateMenu.vue";

const CLIENT_ENTRIES = Object.entries(CLIENTS);

const store = useSubGraft();
const clientGridRef = ref(null);
const clientBtnRefs = new Map();

function setClientBtnRef(id, el) {
  if (el) clientBtnRefs.set(id, el);
  else clientBtnRefs.delete(id);
}

const client = computed(() => store.state.project.client);

const clientIndicator = useSlidingIndicator(
  clientGridRef,
  () => clientBtnRefs.get(client.value) || null,
  () => [client.value],
);

onActivated(() => {
  void clientIndicator.sync(false);
});

const backends = computed(() => {
  const list = [...store.prefs.value.backends];
  const current = store.state.project.backend;
  if ((hasBuiltinBackend || current) && !list.some((b) => b.url === current)) {
    list.push({ url: current, name: "当前后端" });
  }
  return list;
});

const hasSelectedBackend = computed(() =>
  Boolean(store.state.project.backend || hasBuiltinBackend),
);

const backendName = computed(() => {
  if (!hasSelectedBackend.value) return "未配置后端";
  return (
    backends.value.find((b) => b.url === store.state.project.backend)?.name ||
    "发布后端"
  );
});

const templateName = computed(() => store.cfg.value.templateName);

function newFromTemplate(close) {
  close();
  store.openModal("template-picker", "选择一个模板作为起点");
}
</script>

<template>
  <!-- Target Client Picker -->
  <section class="flex-none">
    <div class="mb-2 flex items-center justify-between">
      <h2 class="text-md font-semibold text-ink-strong">目标客户端</h2>
    </div>
    <div
      ref="clientGridRef"
      role="group"
      aria-label="目标客户端"
      class="relative isolate grid grid-cols-6 gap-2 max-[1050px]:grid-cols-3 max-md:grid-cols-3 max-[420px]:grid-cols-2"
    >
      <span
        aria-hidden="true"
        :style="clientIndicator.style.value"
        :class="[
          'pointer-events-none absolute top-0 left-0 z-10 rounded-lg border border-accent-border bg-accent-soft/90 shadow-xs dark:bg-accent-soft/85',
          clientIndicator.visible.value ? 'opacity-100' : 'opacity-0',
          clientIndicator.animate.value
            ? 'transition-[transform,width,height,opacity] duration-220 ease-subgraft'
            : '',
        ]"
      />
      <button
        v-for="([id, option]) in CLIENT_ENTRIES"
        :key="id"
        :ref="(el) => setClientBtnRef(id, el)"
        type="button"
        :aria-pressed="client === id"
        :class="[
          'relative inline-flex h-13 min-w-0 items-center justify-start rounded-lg border px-3 py-2 text-left text-sm transition-[background-color,border-color,color,transform] duration-150 ease-subgraft active:scale-[0.985] max-[420px]:h-12 max-[420px]:px-2.5',
          client === id
            ? 'border-transparent bg-transparent font-semibold text-accent dark:text-[#a6c8ff]'
            : 'border-line/70 bg-surface font-medium text-ink shadow-card hover:border-line-control hover:bg-hover/40 dark:border-white/[0.06]',
        ]"
        @click="store.switchClient(id)"
      >
        <span class="relative z-20 flex min-w-0 items-center gap-2.5 max-[420px]:gap-2">
          <ClientLogo
            :client="id"
            size="lg"
            :class="[
              'transition-transform duration-200 ease-subgraft',
              client === id ? 'scale-105' : '',
            ]"
          />
          <span class="truncate">{{ option.name }}</span>
        </span>
      </button>
    </div>
  </section>

  <!-- Conversion Toolbar -->
  <section aria-label="发布选项" class="min-w-0">
    <div
      class="subgraft-panel flex min-w-0 items-center gap-1.5 p-1.5 max-md:grid max-md:grid-cols-2"
    >
      <!-- Backend selector -->
      <UiDropdown :min-width="210" class="min-w-0 flex-1">
        <template #trigger="{ toggle, open }">
          <button
            type="button"
            :aria-expanded="open"
            :aria-label="`发布后端：${backendName}`"
            :data-open="open ? 'true' : 'false'"
            class="subgraft-toolbar-btn flex h-9.5 w-full min-w-0 items-center gap-2 rounded-lg border-0 px-3 text-left transition-[background-color,box-shadow,color] duration-150 ease-subgraft"
            @click="toggle"
          >
            <UiIcon name="server" :size="15" class="flex-none text-muted" />
            <span class="flex-none text-xs font-medium text-muted">后端</span>
            <strong
              :title="backendName"
              :class="[
                'min-w-0 flex-1 truncate text-sm font-semibold',
                hasSelectedBackend ? 'text-ink-strong' : 'text-muted',
              ]"
            >
              {{ backendName }}
            </strong>
            <UiIcon
              name="chevron"
              :size="13"
              :class="[
                'flex-none text-muted transition-transform duration-200 ease-subgraft',
                open ? 'rotate-180' : '',
              ]"
            />
          </button>
        </template>
        <template #menu="{ close }">
          <div class="subgraft-menu-heading">发布后端</div>
          <p v-if="!backends.length" class="px-2.5 py-1.5 text-xs text-muted">尚未配置发布后端</p>
          <button
            v-for="b in backends"
            :key="b.url"
            type="button"
            role="menuitemradio"
            :aria-checked="b.url === store.state.project.backend"
            :class="[
              'subgraft-menu-item',
              b.url === store.state.project.backend
                ? 'bg-hover font-semibold text-ink-strong'
                : '',
            ]"
            @click="
              close();
              store.state.project.backend = b.url;
              store.save({ immediatePersist: true });
            "
          >
            <span class="truncate">{{ b.name }}</span>
            <UiIcon
              v-if="b.url === store.state.project.backend"
              name="check"
              :size="14"
              class="shrink-0 text-accent"
            />
          </button>
          <div class="mt-1.5 space-y-0.5 pt-1">
            <button
              type="button"
              role="menuitem"
              class="subgraft-menu-item justify-start"
              @click="close(); store.openModal('backend', '添加自定义后端', { index: -1 })"
            >
              添加后端
            </button>
            <button
              type="button"
              role="menuitem"
              class="subgraft-menu-item justify-start"
              @click="close(); store.navigate('settings')"
            >
              管理后端
            </button>
          </div>
        </template>
      </UiDropdown>

      <span
        aria-hidden="true"
        class="h-5 w-px flex-none bg-line max-md:hidden"
      />

      <!-- Template selector (reuses TemplateMenu) -->
      <UiDropdown :min-width="210" class="min-w-0 flex-1">
        <template #trigger="{ toggle, open }">
          <button
            type="button"
            :aria-expanded="open"
            :aria-label="`配置模板：${templateName}`"
            :data-open="open ? 'true' : 'false'"
            class="subgraft-toolbar-btn flex h-9.5 w-full min-w-0 items-center gap-2 rounded-lg border-0 px-3 text-left transition-[background-color,box-shadow,color] duration-150 ease-subgraft"
            @click="toggle"
          >
            <UiIcon name="layers" :size="15" class="flex-none text-muted" />
            <span class="flex-none text-xs font-medium text-muted">模板</span>
            <span class="relative min-w-0 flex-1 overflow-hidden">
              <Transition name="subgraft-subtle-fade" mode="out-in">
                <strong
                  :key="templateName"
                  :title="templateName"
                  class="block truncate text-sm font-semibold text-ink-strong"
                >
                  {{ templateName }}
                </strong>
              </Transition>
            </span>
            <UiIcon
              name="chevron"
              :size="13"
              :class="[
                'flex-none text-muted transition-transform duration-200 ease-subgraft',
                open ? 'rotate-180' : '',
              ]"
            />
          </button>
        </template>
        <template #menu="{ close }">
          <TemplateMenu :close="close">
            <template #actions>
              <div class="mt-1.5 space-y-0.5 pt-1">
                <button
                  type="button"
                  role="menuitem"
                  class="subgraft-menu-item justify-start"
                  @click="close(); store.newBlankTemplate()"
                >
                  新建空白模板
                </button>
                <button
                  type="button"
                  role="menuitem"
                  class="subgraft-menu-item justify-start"
                  @click="newFromTemplate(close)"
                >
                  基于模板新建
                </button>
                <button
                  type="button"
                  role="menuitem"
                  class="subgraft-menu-item justify-start"
                  @click="close(); store.navigate('settings')"
                >
                  管理模板
                </button>
              </div>
            </template>
          </TemplateMenu>
        </template>
      </UiDropdown>

      <!-- Edit Config button -->
      <UiButton
        variant="soft-primary"
        class="h-9.5 shrink-0 rounded-lg px-4 text-sm font-semibold max-md:col-span-full"
        @click="store.navigate('config', 'general')"
      >
        <UiIcon name="edit" :size="14" />
        <span>编辑配置</span>
      </UiButton>
    </div>
  </section>
</template>

<script setup>
import { computed, onActivated, ref, useId } from "vue";
import { useStudio } from "@/stores";
import { CLIENTS, clone, templatesFor } from "@/shared/model.js";
import { sourceDates, sourceStats } from "@/utils/conversion.js";
import { useSlidingIndicator } from "@/composables/use-sliding-indicator.js";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiDropdown from "@/components/ui/UiDropdown.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import ClientLogo from "@/components/ui/ClientLogo.vue";

defineOptions({ name: "ConversionView" });

const CLIENT_ENTRIES = Object.entries(CLIENTS);

const store = useStudio();
const previewBusy = ref(false);
const linkInputId = useId();
const clientGridRef = ref(null);
const clientBtnRefs = new Map();

function setClientBtnRef(id, el) {
  if (el) clientBtnRefs.set(id, el);
  else clientBtnRefs.delete(id);
}

const sources = computed(() => store.state.project.subscriptions);
const client = computed(() => store.state.project.client);

const clientIndicator = useSlidingIndicator(
  clientGridRef,
  () => clientBtnRefs.get(client.value) || null,
  () => [client.value],
);

onActivated(() => {
  void clientIndicator.sync(false);
});

const sourceCards = computed(() =>
  sources.value.map((s, index) => {
    const st = sourceStats(s);
    return {
      source: s,
      index,
      hasUrl: Boolean(String(s.url || "").trim()),
      stats: {
        ...st,
        percent: st.percent === null ? null : Math.floor(st.percent),
        dates: sourceDates(s),
        nodeCount: s.nodeCounts?.[client.value],
      },
    };
  }),
);

const hasValidUrl = computed(() =>
  sourceCards.value.some((item) => item.hasUrl),
);

const backends = computed(() => {
  const list = [...store.prefs.value.backends];
  if (!list.some((b) => b.url === store.state.project.backend)) {
    list.push({ url: store.state.project.backend, name: "当前后端" });
  }
  return list;
});

const backendName = computed(
  () =>
    backends.value.find((b) => b.url === store.state.project.backend)?.name ||
    "转换后端",
);

const templateName = computed(() =>
  store.isBackendDefault.value ? "后端默认" : store.cfg.value.templateName,
);

const builtInTemplates = computed(() => templatesFor(client.value));
const customTemplates = computed(() =>
  store.state.project.customTemplates.filter((t) => t.client === client.value),
);

const linkReady = computed(
  () => Boolean(store.conversionUrl.value) && !store.state.linkPending,
);

const canPreview = computed(
  () => hasValidUrl.value || store.hasNodes.value || !store.isBackendDefault.value,
);

const linkPlaceholder = computed(() => {
  if (store.state.linkError) return store.state.linkError;
  if (store.state.linkPending) return "正在生成订阅链接…";
  return hasValidUrl.value || store.hasNodes.value
    ? ""
    : "添加订阅链接或导入节点后，链接会显示在这里";
});

async function refresh(index) {
  try {
    await store.refreshSources(index);
  } catch (err) {
    store.toast(err.message);
  }
}

async function exportSourceNodes(index) {
  try {
    await store.exportNodes(index);
  } catch (err) {
    store.toast(err.message);
  }
}

async function chooseTemplate(id, close) {
  close();
  try {
    await store.chooseTemplate(id);
  } catch (err) {
    store.toast(err.message);
  }
}

function setBackendDefault(close) {
  close();
  store.cfg.value.backendDefault = true;
  store.save({ immediatePersist: true });
}

function newFromTemplate(close) {
  close();
  if (!store.isBackendDefault.value && store.cfg.value.templateId) {
    store.cfg.value.templateName = `${store.cfg.value.templateName} · 副本`;
    store.cfg.value.templateId = "custom";
    store.save({ immediatePersist: true });
    store.navigate("config", "general");
  } else {
    store.openModal("template-picker", "选择一个模板作为起点");
  }
}

async function copyLink() {
  try {
    await store.copyConversionLink();
  } catch (err) {
    store.toast(err.message);
  }
}

function openQr() {
  const url = store.conversionUrl.value;
  if (!url) return store.toast("请先生成订阅链接。");
  store.openModal("qr", "订阅二维码", { url });
}

async function openPreview() {
  previewBusy.value = true;
  const requestedClient = client.value;
  try {
    const validSources = sources.value.filter((s) => s.url);
    const d = await store.api("/api/conversion-preview", {
      client: requestedClient,
      backend: store.state.project.backend,
      urls: validSources.map((s) => s.url),
      ...(validSources.length
        ? { sources: validSources.map((s) => ({ id: s.id, url: s.url })) }
        : {}),
      config: clone(store.cfg.value),
      backendDefault: store.isBackendDefault.value,
    });
    if (client.value !== requestedClient || store.state.appView !== "convert") return;
    if (d.errors?.length) {
      store.state.compileResult = { ...d, client: requestedClient };
      store.navigate("config", "general");
      return;
    }
    store.openModal(
      "conversion-preview",
      `${CLIENTS[client.value].name} · 配置预览`,
      { text: d.text },
    );
  } catch (err) {
    store.toast(err.message);
  } finally {
    previewBusy.value = false;
  }
}

async function doImport() {
  try {
    await store.importConversionLink();
  } catch (err) {
    store.toast(err.message);
  }
}
</script>

<template>
  <div
    class="flex flex-col gap-3 px-7 pt-5 pb-6 max-[1050px]:px-6 md:h-full max-md:min-h-full max-md:flex-none max-md:px-3.5 max-md:pt-1.5 max-md:pb-3"
  >
    <h1 class="sr-only">订阅转换</h1>

    <!-- Subscription sources -->
    <section
      aria-labelledby="source-heading"
      class="flex min-h-0 flex-1 flex-col max-md:min-h-auto"
    >
      <div class="relative mb-2 flex min-h-8 items-center justify-between gap-2.5">
        <h2
          id="source-heading"
          class="flex items-center gap-2 text-md font-semibold text-ink-strong"
        >
          <span>订阅源</span>
          <span class="studio-badge min-w-5 bg-segment-track text-muted">
            {{ sources.length }}
          </span>
        </h2>

        <Transition name="studio-fade">
          <div v-if="sources.length" class="absolute right-0 flex items-center gap-2">
            <UiButton
              variant="ghost"
              size="sm"
              :disabled="store.state.refreshingAll"
              @click="refresh(undefined)"
            >
              <UiIcon
                name="refresh"
                :size="15"
                :class="store.state.refreshingAll ? 'animate-spin' : ''"
              />
              <span>全部更新</span>
            </UiButton>
            <UiButton
              variant="soft-primary"
              size="sm"
              class="shadow-card"
              @click="store.openModal('source', '添加订阅', { index: -1 })"
            >
              <UiIcon name="plus" :size="15" />
              <span>添加订阅</span>
            </UiButton>
          </div>
        </Transition>
      </div>

      <UiEntryList
        data-drag-scroll
        class="-mx-1 grid min-h-32 flex-1 gap-2.5 px-1 py-1 md:overflow-x-hidden md:overflow-y-auto md:overscroll-contain [grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr))]"
        :class="sourceCards.length ? 'content-start' : ''"
      >
          <article
            v-for="{ source: s, index: i, stats } in sourceCards"
            :key="s.id"
            :data-sort-zone="sourceCards.length > 1 ? 'subscriptions' : undefined"
            :data-sort-index="sourceCards.length > 1 ? i : undefined"
            :data-drag-grid="sourceCards.length > 1 ? 'true' : undefined"
            class="grid min-w-0 touch-pan-y select-none gap-1 rounded-lg border border-line/70 bg-surface px-2.5 pt-2 pb-2.5 shadow-card transition-[border-color,box-shadow] duration-150 ease-studio hover:border-line-control hover:shadow-elevated dark:border-white/[0.06]"
            :class="sourceCards.length > 1 ? 'cursor-grab active:cursor-grabbing' : ''"
          >
            <div class="flex items-center justify-between gap-1.5">
              <div
                :data-touch-drag-handle="sourceCards.length > 1 ? '' : undefined"
                class="flex min-w-0 flex-1 items-center self-stretch"
                :class="sourceCards.length > 1 ? 'touch-none' : ''"
              >
                <h3
                  :title="s.name"
                  class="min-w-0 truncate text-base/5 font-semibold text-ink-strong"
                >
                  {{ s.name }}
                </h3>
              </div>
              <div class="flex flex-none items-center gap-0.5" data-no-drag>
                <button
                  type="button"
                  title="编辑订阅链接"
                  :aria-label="`编辑 ${s.name}`"
                  class="inline-flex size-7 items-center justify-center rounded-sm border border-transparent bg-transparent text-muted transition-colors duration-150 ease-studio hover:bg-hover hover:text-ink-strong"
                  @click="store.openModal('source', '编辑订阅链接', { index: i })"
                >
                  <UiIcon name="edit" :size="14" />
                </button>
                <button
                  type="button"
                  title="更新订阅"
                  :aria-label="`更新 ${s.name}`"
                  :disabled="store.state.refreshingSourceIds.has(s.id)"
                  class="inline-flex size-7 items-center justify-center rounded-sm border border-transparent bg-transparent text-muted transition-colors duration-150 ease-studio hover:bg-hover hover:text-ink-strong disabled:opacity-45"
                  @click="refresh(i)"
                >
                  <UiIcon
                    name="refresh"
                    :size="14"
                    :class="store.state.refreshingSourceIds.has(s.id) ? 'animate-spin' : ''"
                  />
                </button>
                <UiDropdown align="right" :min-width="180">
                  <template #trigger="{ toggle, open }">
                    <button
                      type="button"
                      :aria-expanded="open"
                      aria-label="更多订阅操作"
                      title="更多操作"
                      :class="[
                        'inline-flex size-7 items-center justify-center rounded-sm border border-transparent bg-transparent transition-colors duration-150 ease-studio hover:bg-hover hover:text-ink-strong',
                        open ? 'bg-hover text-ink-strong' : 'text-muted',
                      ]"
                      @click="toggle"
                    >
                      <UiIcon name="more" :size="14" />
                    </button>
                  </template>
                  <template #menu="{ close }">
                    <button
                      type="button"
                      role="menuitem"
                      class="studio-menu-item justify-start"
                      @click="close(); store.openModal('nodes', `${s.name} · 节点文件`, { mode: 'view', index: i })"
                    >
                      查看 / 编辑节点文件
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      class="studio-menu-item justify-start"
                      @click="close(); exportSourceNodes(i)"
                    >
                      导出节点
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      class="studio-menu-item justify-start text-danger hover:bg-danger-soft hover:text-danger"
                      @click="close(); store.deleteSource(i)"
                    >
                      <UiIcon name="trash" :size="14" />
                      <span>删除订阅</span>
                    </button>
                  </template>
                </UiDropdown>
              </div>
            </div>

            <div class="flex items-center gap-2">
              <svg
                class="size-9.5 flex-none"
                viewBox="0 0 44 44"
                role="img"
                :aria-label="
                  stats.percent === null
                    ? '未知剩余流量'
                    : `剩余流量 ${stats.percent}%`
                "
              >
                <circle
                  cx="22"
                  cy="22"
                  r="18"
                  fill="none"
                  stroke="var(--line)"
                  stroke-width="4"
                />
                <circle
                  v-if="stats.percent !== null"
                  cx="22"
                  cy="22"
                  r="18"
                  fill="none"
                  stroke="var(--blue)"
                  stroke-width="4"
                  pathLength="100"
                  :stroke-dasharray="`${stats.percent} 100`"
                  transform="rotate(-90 22 22)"
                  class="transition-[stroke-dasharray] duration-300 ease-studio"
                />
                <text
                  x="22"
                  y="22"
                  dy=".35em"
                  text-anchor="middle"
                  fill="currentColor"
                  class="text-xs font-semibold tabular-nums"
                >
                  {{ stats.percent === null ? "–" : `${stats.percent}%` }}
                </text>
              </svg>
              <div class="min-w-0 flex-1">
                <strong class="block truncate text-xs font-semibold text-ink-strong tabular-nums">
                  {{ stats.traffic }}
                </strong>
                <div class="mt-0.5 overflow-hidden">
                  <Transition name="studio-subtle-fade" mode="out-in">
                    <small
                      :key="stats.nodeCount ?? 'pending'"
                      class="block text-xs text-muted"
                    >
                      {{
                        stats.nodeCount === undefined
                          ? "节点数待更新"
                          : `${stats.nodeCount} 个节点`
                      }}
                    </small>
                  </Transition>
                </div>
              </div>
            </div>

            <div
              class="flex flex-wrap gap-x-2 gap-y-0.5 border-t border-line-subtle pt-1.5 text-xs text-muted tabular-nums"
            >
              <span>更新 {{ stats.dates.updated }}</span>
              <span :class="stats.expiry === '已到期' ? 'font-medium text-danger' : ''">
                到期 {{ stats.dates.expires }}
              </span>
            </div>
          </article>
        <!-- Empty state -->
        <div
          v-if="!sourceCards.length"
          key="source-empty"
          class="col-span-full flex min-h-32 items-center justify-center py-6"
        >
          <UiButton
            variant="primary"
            size="lg"
            class="rounded-xl px-6 text-base leading-none font-semibold"
            @click="store.openModal('source', '添加订阅', { index: -1 })"
          >
            <UiIcon name="plus" :size="18" />
            <span>添加订阅</span>
          </UiButton>
        </div>
      </UiEntryList>

      <!-- Minimal borderless node status & actions row (original lightweight rhythm) -->
      <div class="flex items-center gap-4 pt-2 text-xs text-muted">
        <span class="min-w-0 flex-1 overflow-hidden tabular-nums">
          <Transition name="studio-subtle-fade" mode="out-in">
            <span
              :key="store.cfg.value.nodes.length"
              class="inline-block"
            >
              {{ store.cfg.value.nodes.length }} 个可用节点
            </span>
          </Transition>
        </span>
        <button
          type="button"
          class="inline-flex min-h-5.5 items-center gap-1 border-0 bg-transparent p-0 text-xs font-medium text-muted transition-colors duration-150 ease-studio hover:text-accent"
          @click="store.openModal('nodes', '全部 · 节点文件', { mode: 'view' })"
        >
          <UiIcon name="code" :size="13" />
          <span>节点文件</span>
        </button>
        <button
          type="button"
          class="inline-flex min-h-5.5 items-center gap-1 border-0 bg-transparent p-0 text-xs font-medium text-muted transition-colors duration-150 ease-studio hover:text-accent"
          @click="store.openModal('nodes', `导入 ${CLIENTS[client].name} 节点`, { mode: 'import' })"
        >
          <span>导入节点</span>
        </button>
      </div>
    </section>

    <!-- Bottom dock: Clients, Options, Generated Link -->
    <div class="grid flex-none gap-3">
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
                ? 'transition-[transform,width,height,opacity] duration-220 ease-studio'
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
              'relative inline-flex h-13 min-w-0 items-center justify-start rounded-lg border px-3 py-2 text-left text-sm transition-[background-color,border-color,color,transform] duration-150 ease-studio active:scale-[0.985] max-[420px]:h-12 max-[420px]:px-2.5',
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
                  'transition-transform duration-200 ease-studio',
                  client === id ? 'scale-105' : '',
                ]"
              />
              <span class="truncate">{{ option.name }}</span>
            </span>
          </button>
        </div>
      </section>

      <!-- Conversion Toolbar -->
      <section aria-label="转换选项" class="min-w-0">
        <div
          class="studio-panel flex min-w-0 items-center gap-1.5 p-1.5 max-md:grid max-md:grid-cols-2"
        >
          <!-- Backend selector -->
          <UiDropdown :min-width="210" class="min-w-0 flex-1">
            <template #trigger="{ toggle, open }">
              <button
                type="button"
                :aria-expanded="open"
                :aria-label="`转换后端：${backendName}`"
                :data-open="open ? 'true' : 'false'"
                class="studio-toolbar-btn flex h-9.5 w-full min-w-0 items-center gap-2 rounded-lg border-0 px-3 text-left transition-[background-color,box-shadow,color] duration-150 ease-studio"
                @click="toggle"
              >
                <UiIcon name="server" :size="15" class="flex-none text-muted" />
                <span class="flex-none text-xs font-medium text-muted">后端</span>
                <strong
                  :title="backendName"
                  class="min-w-0 flex-1 truncate text-sm font-semibold text-ink-strong"
                >
                  {{ backendName }}
                </strong>
                <UiIcon
                  name="chevron"
                  :size="13"
                  :class="[
                    'flex-none text-muted transition-transform duration-200 ease-studio',
                    open ? 'rotate-180' : '',
                  ]"
                />
              </button>
            </template>
            <template #menu="{ close }">
              <div class="studio-menu-heading">转换后端</div>
              <button
                v-for="b in backends"
                :key="b.url"
                type="button"
                role="menuitemradio"
                :aria-checked="b.url === store.state.project.backend"
                :class="[
                  'studio-menu-item',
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
                  class="studio-menu-item justify-start"
                  @click="close(); store.openModal('backend', '添加自定义后端', { index: -1 })"
                >
                  自定义转换后端
                </button>
                <button
                  type="button"
                  role="menuitem"
                  class="studio-menu-item justify-start"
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

          <!-- Template selector -->
          <UiDropdown :min-width="210" class="min-w-0 flex-1">
            <template #trigger="{ toggle, open }">
              <button
                type="button"
                :aria-expanded="open"
                :aria-label="`配置模板：${templateName}`"
                :data-open="open ? 'true' : 'false'"
                class="studio-toolbar-btn flex h-9.5 w-full min-w-0 items-center gap-2 rounded-lg border-0 px-3 text-left transition-[background-color,box-shadow,color] duration-150 ease-studio"
                @click="toggle"
              >
                <UiIcon name="layers" :size="15" class="flex-none text-muted" />
                <span class="flex-none text-xs font-medium text-muted">模板</span>
                <span class="relative min-w-0 flex-1 overflow-hidden">
                  <Transition name="studio-subtle-fade" mode="out-in">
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
                    'flex-none text-muted transition-transform duration-200 ease-studio',
                    open ? 'rotate-180' : '',
                  ]"
                />
              </button>
            </template>
            <template #menu="{ close }">
              <button
                v-if="client !== 'xray'"
                type="button"
                role="menuitemradio"
                :aria-checked="store.isBackendDefault.value"
                :class="[
                  'studio-menu-item mb-1',
                  store.isBackendDefault.value
                    ? 'bg-hover font-semibold text-ink-strong'
                    : '',
                ]"
                @click="setBackendDefault(close)"
              >
                <span>后端默认</span>
                <UiIcon
                  v-if="store.isBackendDefault.value"
                  name="check"
                  :size="14"
                  class="shrink-0 text-accent"
                />
              </button>

              <div class="studio-menu-heading">内置模板</div>
              <button
                v-for="t in builtInTemplates"
                :key="t.id"
                type="button"
                role="menuitemradio"
                :aria-checked="!store.isBackendDefault.value && store.cfg.value.templateId === t.id"
                :class="[
                  'studio-menu-item',
                  !store.isBackendDefault.value && store.cfg.value.templateId === t.id
                    ? 'bg-hover font-semibold text-ink-strong'
                    : '',
                ]"
                @click="chooseTemplate(t.id, close)"
              >
                <span class="truncate">{{ t.name }}</span>
                <UiIcon
                  v-if="!store.isBackendDefault.value && store.cfg.value.templateId === t.id"
                  name="check"
                  :size="14"
                  class="shrink-0 text-accent"
                />
              </button>

              <template v-if="customTemplates.length">
                <div class="studio-menu-heading mt-1">我的模板</div>
                <button
                  v-for="t in customTemplates"
                  :key="t.id"
                  type="button"
                  role="menuitemradio"
                  :aria-checked="!store.isBackendDefault.value && store.cfg.value.templateId === t.id"
                  :class="[
                    'studio-menu-item',
                    !store.isBackendDefault.value && store.cfg.value.templateId === t.id
                      ? 'bg-hover font-semibold text-ink-strong'
                      : '',
                  ]"
                  @click="chooseTemplate(t.id, close)"
                >
                  <span class="truncate">{{ t.name }}</span>
                  <UiIcon
                    v-if="!store.isBackendDefault.value && store.cfg.value.templateId === t.id"
                    name="check"
                    :size="14"
                    class="shrink-0 text-accent"
                  />
                </button>
              </template>

              <div class="mt-1.5 space-y-0.5 pt-1">
                <button
                  type="button"
                  role="menuitem"
                  class="studio-menu-item justify-start"
                  @click="close(); store.newBlankTemplate()"
                >
                  新建空白模板
                </button>
                <button
                  type="button"
                  role="menuitem"
                  class="studio-menu-item justify-start"
                  @click="newFromTemplate(close)"
                >
                  基于模板新建
                </button>
                <button
                  type="button"
                  role="menuitem"
                  class="studio-menu-item justify-start"
                  @click="close(); store.navigate('settings')"
                >
                  管理模板
                </button>
              </div>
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

      <!-- Generated Subscription Link -->
      <section class="studio-generated mt-2 flex-none px-5 pt-4 pb-5 max-md:mt-1 max-md:px-3.5 max-md:pt-3.5 max-md:pb-4">
        <div class="mb-3 flex items-center justify-between gap-2 max-md:mb-2.5">
          <h2 class="flex items-center gap-1.5 text-base font-semibold text-ink-strong">
            <UiIcon name="link" :size="15" class="text-accent" />
            <span>生成的订阅链接</span>
          </h2>
        </div>

        <div class="flex min-w-0 items-center gap-2 max-md:flex-col max-md:items-stretch">
          <input
            :id="linkInputId"
            :name="linkInputId"
            type="text"
            readonly
            aria-label="生成的订阅链接"
            :value="store.conversionUrl.value"
            :placeholder="linkPlaceholder"
            :title="store.state.linkError || store.conversionUrl.value || undefined"
            :aria-invalid="Boolean(store.state.linkError)"
            :class="[
              'studio-input h-11 min-h-11 flex-1 truncate font-mono text-[13px]',
              store.state.linkError
                ? 'border-danger/60 text-danger placeholder:text-danger'
                : 'text-ink placeholder:text-muted',
            ]"
          />
          <div class="flex flex-none items-center gap-1.5 max-md:flex-wrap">
            <UiButton size="lg" :disabled="!linkReady" @click="copyLink">
              <UiIcon name="copy" :size="15" />
              <span>复制</span>
            </UiButton>
            <UiButton
              size="lg"
              icon-only
              title="二维码"
              aria-label="显示订阅二维码"
              :disabled="!linkReady"
              @click="openQr"
            >
              <UiIcon name="qr" :size="15" />
            </UiButton>
            <UiButton
              size="lg"
              icon-only
              title="预览配置"
              aria-label="预览配置"
              :disabled="!canPreview || previewBusy"
              @click="openPreview"
            >
              <UiIcon name="eye" :size="15" />
            </UiButton>
            <UiButton
              variant="primary"
              size="lg"
              :disabled="!linkReady"
              class="max-md:ml-auto max-[420px]:flex-1"
              @click="doImport"
            >
              <Transition name="studio-subtle-fade" mode="out-in">
                <span
                  :key="client === 'xray' ? 'download' : 'import'"
                  class="inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <template v-if="client === 'xray'">
                    <UiIcon name="download" :size="14" />
                    <span>下载 Xray 配置</span>
                  </template>
                  <template v-else>
                    <span>导入 {{ CLIENTS[client].name }}</span>
                    <UiIcon name="external" :size="14" />
                  </template>
                </span>
              </Transition>
            </UiButton>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

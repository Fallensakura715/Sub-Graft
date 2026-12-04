<script setup>
import { computed, ref } from "vue";
import { useSubGraft } from "@/stores";
import { CLIENTS, excludesSubscriptionNodes } from "@/shared/model.js";
import { sourceDates, sourceStats } from "@/utils/subscriptions.js";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiDropdown from "@/components/ui/UiDropdown.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiScrollbar from "@/components/ui/UiScrollbar.vue";

const store = useSubGraft();
const listRef = ref(null);
const sources = computed(() => store.state.project.subscriptions);
const client = computed(() => store.state.project.client);
const manualCount = computed(() => store.manualNodes(client.value).length);
const isManualOnlyClient = computed(() =>
  excludesSubscriptionNodes(client.value, store.cfg.value),
);
const manualImportError = computed(
  () => store.state.manualNodesErrorsByClient?.[client.value] || "",
);
const hasSharedManualNodes = computed(
  () =>
    Boolean(store.state.manualNodesText) ||
    Object.keys(CLIENTS).some(
      (id) => id !== client.value && store.manualNodes(id).length > 0,
    ),
);

const sourceCards = computed(() =>
  sources.value.map((s, index) => {
    const st = sourceStats(s);
    return {
      source: s,
      index,
      stats: {
        ...st,
        percent: st.percent === null ? null : Math.floor(st.percent),
        dates: sourceDates(s),
        nodeCount: s.nodeCounts?.[client.value],
      },
    };
  }),
);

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
</script>

<template>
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
        <span class="subgraft-badge min-w-5 bg-segment-track text-muted">
          {{ sources.length }}
        </span>
      </h2>

      <Transition name="subgraft-fade">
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
            @click="store.openModal('source', '添加订阅')"
          >
            <UiIcon name="plus" :size="15" />
            <span>添加订阅</span>
          </UiButton>
        </div>
      </Transition>
    </div>

    <div class="relative flex min-h-32 flex-1 flex-col max-md:min-h-auto">
      <UiEntryList
        ref="listRef"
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
        data-drag-grid-motion="translate"
        class="grid min-w-0 touch-pan-y select-none gap-2 rounded-lg border border-line/70 bg-surface px-3 pt-2.5 pb-3 shadow-card transition-[border-color,box-shadow] duration-150 ease-subgraft hover:border-line-control hover:shadow-elevated dark:border-white/[0.06]"
        :class="sourceCards.length > 1 ? 'cursor-grab active:cursor-grabbing' : ''"
      >
        <div class="flex items-center justify-between gap-1.5">
          <div class="flex min-w-0 flex-1 items-center self-stretch">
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
              class="inline-flex size-7 items-center justify-center rounded-sm border border-transparent bg-transparent text-muted transition-colors duration-150 ease-subgraft hover:bg-hover hover:text-ink-strong"
              @click="store.openModal('source', '编辑订阅链接', { sourceId: s.id })"
            >
              <UiIcon name="edit" :size="14" />
            </button>
            <button
              type="button"
              title="更新订阅"
              :aria-label="`更新 ${s.name}`"
              :disabled="store.state.refreshingSourceIds.has(s.id)"
              class="inline-flex size-7 items-center justify-center rounded-sm border border-transparent bg-transparent text-muted transition-colors duration-150 ease-subgraft hover:bg-hover hover:text-ink-strong disabled:opacity-45"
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
                    'inline-flex size-7 items-center justify-center rounded-sm border border-transparent bg-transparent transition-colors duration-150 ease-subgraft hover:bg-hover hover:text-ink-strong',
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
                  class="subgraft-menu-item justify-start"
                  @click="close(); store.openModal('nodes', `${s.name} · 节点文件`, { mode: 'view', index: i })"
                >
                  查看 / 编辑节点文件
                </button>
                <button
                  type="button"
                  role="menuitem"
                  class="subgraft-menu-item justify-start"
                  @click="close(); exportSourceNodes(i)"
                >
                  导出节点
                </button>
                <button
                  type="button"
                  role="menuitem"
                  class="subgraft-menu-item justify-start text-danger hover:bg-danger-soft hover:text-danger"
                  @click="close(); store.deleteSource(i)"
                >
                  <UiIcon name="trash" :size="14" />
                  <span>删除订阅</span>
                </button>
              </template>
            </UiDropdown>
          </div>
        </div>

        <div class="flex items-center gap-2.5">
          <svg
            class="size-15 flex-none"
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
              class="transition-[stroke-dasharray] duration-300 ease-subgraft"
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
            <strong class="block text-base leading-tight font-semibold text-ink-strong tabular-nums">
              {{ stats.traffic }}
            </strong>
            <div class="mt-1 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-xs text-muted tabular-nums">
              <span class="whitespace-nowrap">
                {{ stats.nodeCount === undefined ? "节点数待更新" : `${stats.nodeCount} 个节点` }}
              </span>
              <span v-if="stats.upload !== null" class="whitespace-nowrap" title="已上传流量">↑{{ stats.upload }}</span>
              <span v-if="stats.download !== null" class="whitespace-nowrap" title="已下载流量">↓{{ stats.download }}</span>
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
          @click="store.openModal('source', '添加订阅')"
        >
          <UiIcon name="plus" :size="18" />
          <span>添加订阅</span>
        </UiButton>
      </div>
      </UiEntryList>
      <UiScrollbar :target="listRef" :watch-key="sourceCards.length" />
    </div>

    <!-- Minimal borderless node status & actions row -->
    <div class="flex items-center gap-4 pt-2 text-xs text-muted">
      <span class="min-w-0 flex-1 overflow-hidden tabular-nums">
        <Transition name="subgraft-subtle-fade" mode="out-in">
          <span :key="`${store.cfg.value.nodes.length}:${manualCount}:${isManualOnlyClient}:${Boolean(manualImportError)}:${hasSharedManualNodes}`" class="inline-block">
            <template v-if="isManualOnlyClient">
              仅嵌入 {{ manualCount }} 个手动节点（订阅节点在客户端配置）<template v-if="!manualCount && manualImportError"> · <span :title="manualImportError">导入节点当前端暂不支持</span></template>
            </template>
            <template v-else>
              {{ store.cfg.value.nodes.length }} 个可用节点<template v-if="manualCount"> · 含 {{ manualCount }} 个导入节点</template><template v-else-if="manualImportError"> · <span :title="manualImportError">导入节点当前端暂不支持</span></template><template v-else-if="hasSharedManualNodes"> · 其他端已有导入节点</template>
            </template>
          </span>
        </Transition>
      </span>
      <button
        type="button"
        class="inline-flex min-h-5.5 items-center gap-1 border-0 bg-transparent p-0 text-xs font-medium text-muted transition-colors duration-150 ease-subgraft hover:text-accent"
        @click="store.openModal('nodes', '全部 · 节点文件', { mode: 'view' })"
      >
        <UiIcon name="code" :size="13" />
        <span>节点文件</span>
      </button>
      <button
        type="button"
        class="inline-flex min-h-5.5 items-center gap-1 border-0 bg-transparent p-0 text-xs font-medium text-muted transition-colors duration-150 ease-subgraft hover:text-accent"
        @click="store.openModal('nodes', '导入节点', { mode: 'import' })"
      >
        <span>导入节点</span>
      </button>
    </div>
  </section>
</template>

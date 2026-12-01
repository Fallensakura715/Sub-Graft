<script setup>
import { computed, nextTick, ref, watch } from "vue";
import { useStudio } from "@/stores";
import { revealExpanded } from "@/utils/scroll.js";
import UiIcon from "./UiIcon.vue";

const props = defineProps({
  kind: { type: String, required: true },
  itemId: { type: [String, Number], required: true },
  name: { type: String, required: true },
  nameBadge: { type: String, default: "" },
  typeBadge: { type: String, default: "" },
  preview: { type: String, default: "" },
  targetBadge: { type: String, default: "" },
  disabled: { type: Boolean, default: false },
  sortZone: { type: String, default: "" },
  sortIndex: { type: Number, default: undefined },
});

const store = useStudio();
const cardRef = ref(null);
const stateKey = computed(() => store.entryKey(props.kind, props.itemId));
const open = computed(() => store.isExpanded(stateKey.value));

const bodyRef = ref(null);
const renderBody = ref(open.value);
let userExpanding = false;

function toggle() {
  const nextOpen = !open.value;
  userExpanding = nextOpen;
  store.setExpanded(stateKey.value, nextOpen);
}

watch(open, async (expanded, _, onCleanup) => {
  const shouldReveal = expanded && userExpanding;
  userExpanding = false;
  if (expanded) renderBody.value = true;

  let cancelled = false;
  onCleanup(() => { cancelled = true; });
  await nextTick();
  if (cancelled) return;
  const transition = bodyRef.value?.getAnimations().find(
    (animation) => animation.transitionProperty === "grid-template-rows",
  );
  await transition?.finished.catch(() => {});
  if (cancelled) return;
  if (shouldReveal) revealExpanded(cardRef.value);
  if (!expanded) renderBody.value = false;
});
</script>

<template>
  <article
    ref="cardRef"
    data-entry-card=""
    :data-sort-zone="sortZone || undefined"
    :data-sort-index="sortIndex !== undefined ? sortIndex : undefined"
    class="relative overflow-hidden rounded-lg border border-line/70 bg-surface shadow-card transition-[border-color,box-shadow] duration-150 ease-studio hover:border-line-control/75"
  >
    <div class="relative flex min-h-10 items-center transition-colors duration-150 ease-studio hover:bg-hover/55">
      <button
        type="button"
        :data-drag-handle="sortZone ? '' : undefined"
        :aria-expanded="open"
        :class="[
          'flex min-h-10 min-w-0 flex-1 items-center gap-2 py-1.5 pr-2 pl-2.5 text-left text-sm leading-5 select-none',
          sortZone ? 'cursor-grab touch-pan-y active:cursor-grabbing' : '',
        ]"
        @click="toggle"
      >
        <!-- Segment 1: Expand Chevron (also touch drag handle) -->
        <span
          :data-touch-drag-handle="sortZone ? '' : undefined"
          class="inline-flex min-h-6 w-4 flex-none touch-none items-center justify-center text-muted"
          aria-hidden="true"
        >
          <UiIcon
            name="arrow"
            :size="13"
            :class="[
              'transition-transform duration-200 ease-studio',
              open ? 'rotate-90' : '',
            ]"
          />
        </span>

        <!-- Segment 2: Name + Subtle Metadata + Summary -->
        <span class="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
          <span
            :class="[
              'min-w-0 shrink truncate text-sm leading-5 font-semibold text-ink-strong transition-opacity duration-150',
              disabled ? 'opacity-50' : '',
            ]"
          >
            {{ name }}
          </span>
          <span
            v-if="nameBadge"
            class="studio-badge"
          >
            {{ nameBadge }}
          </span>
          <span
            v-if="typeBadge"
            :class="[
              'hidden flex-none text-xs leading-5 font-normal text-muted/75 sm:inline',
              disabled ? 'opacity-50' : '',
            ]"
          >
            {{ typeBadge }}
          </span>
          <span
            v-if="typeBadge && preview"
            aria-hidden="true"
            class="hidden flex-none text-xs text-muted/45 sm:inline"
          >
            ·
          </span>
          <span
            v-if="preview"
            :class="[
              'min-w-0 flex-1 truncate text-xs leading-5 font-normal text-muted transition-opacity duration-150',
              disabled ? 'opacity-50' : '',
            ]"
          >
            {{ preview }}
          </span>
        </span>

        <!-- Target policy stays visible while the summary truncates. -->
        <span
          v-if="targetBadge"
          :class="[
            'ml-1 inline-grid flex-none auto-rows-[1lh] place-items-center rounded-md bg-badge-bg px-2 py-0.5 text-center text-xs leading-snug font-medium whitespace-nowrap text-badge-ink transition-opacity duration-150',
            disabled ? 'opacity-50' : '',
          ]"
        >
          <span class="studio-badge-label">{{ targetBadge }}</span>
        </span>
      </button>

      <!-- Segment 4: Controls (Switch + Delete) -->
      <div
        class="flex shrink-0 items-center gap-1 pr-1.5"
        data-no-drag
      >
        <slot name="controls" />
      </div>
    </div>

    <div ref="bodyRef" class="studio-collapse" :data-open="open ? 'true' : 'false'" data-no-drag>
      <div class="studio-collapse-inner" :inert="!open">
        <div v-if="renderBody" class="space-y-2.5 border-t border-line-subtle bg-surface px-3.5 py-3 text-sm">
          <slot />
        </div>
      </div>
    </div>
  </article>
</template>

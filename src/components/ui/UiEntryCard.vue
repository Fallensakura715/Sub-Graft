<script setup>
import { computed } from "vue";
import { useStudio } from "@/stores";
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
const stateKey = computed(() => store.entryKey(props.kind, props.itemId));
const open = computed(() => store.isExpanded(stateKey.value));

const prefersReducedMotion = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

function toggle() {
  store.setExpanded(stateKey.value, !open.value);
}

function onEnter(el, done) {
  if (prefersReducedMotion()) {
    done();
    return;
  }
  const cs = getComputedStyle(el);
  const targetHeight = el.getBoundingClientRect().height;
  if (targetHeight < 1) {
    done();
    return;
  }
  const anim = el.animate(
    [
      {
        height: "0px",
        paddingTop: "0px",
        paddingBottom: "0px",
        borderTopWidth: "0px",
        opacity: 0,
        overflow: "hidden",
        boxSizing: "border-box",
      },
      {
        height: `${targetHeight}px`,
        paddingTop: cs.paddingTop,
        paddingBottom: cs.paddingBottom,
        borderTopWidth: cs.borderTopWidth,
        opacity: 1,
        overflow: "hidden",
        boxSizing: "border-box",
      },
    ],
    { duration: 200, easing: "cubic-bezier(0.4, 0, 0.2, 1)" },
  );
  anim.onfinish = done;
  anim.oncancel = done;
}

function onLeave(el, done) {
  if (prefersReducedMotion()) {
    done();
    return;
  }
  const cs = getComputedStyle(el);
  const startHeight = el.getBoundingClientRect().height;
  if (startHeight < 1) {
    done();
    return;
  }
  const anim = el.animate(
    [
      {
        height: `${startHeight}px`,
        paddingTop: cs.paddingTop,
        paddingBottom: cs.paddingBottom,
        borderTopWidth: cs.borderTopWidth,
        opacity: 1,
        overflow: "hidden",
        boxSizing: "border-box",
      },
      {
        height: "0px",
        paddingTop: "0px",
        paddingBottom: "0px",
        borderTopWidth: "0px",
        opacity: 0,
        overflow: "hidden",
        boxSizing: "border-box",
      },
    ],
    { duration: 200, easing: "cubic-bezier(0.4, 0, 0.2, 1)" },
  );
  anim.onfinish = done;
  anim.oncancel = done;
}
</script>

<template>
  <article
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
            class="flex-none rounded-sm bg-badge-bg px-1.5 py-0.5 text-xs leading-none font-semibold text-badge-ink tabular-nums"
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

        <!-- Segment 3: Never-truncated Target Policy / Trailing Badge (no arrow prefix) -->
        <span
          v-if="targetBadge"
          :class="[
            'ml-1 inline-flex flex-none items-center rounded-md bg-badge-bg px-2 py-0.5 text-xs leading-snug font-medium whitespace-nowrap text-badge-ink transition-opacity duration-150',
            disabled ? 'opacity-50' : '',
          ]"
        >
          {{ targetBadge }}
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

    <Transition :css="false" @enter="onEnter" @leave="onLeave">
      <div
        v-if="open"
        data-no-drag
        class="space-y-2.5 border-t border-line-subtle bg-surface px-3.5 py-3 text-sm"
      >
        <slot />
      </div>
    </Transition>
  </article>
</template>

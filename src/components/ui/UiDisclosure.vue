<script setup>
import { computed, nextTick, ref } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { revealExpanded } from "@/utils/scroll.js";
import UiIcon from "./UiIcon.vue";
import FormattedLabel from "./FormattedLabel.vue";

const props = defineProps({
  disclosureKey: { type: String, required: true },
  title: { type: String, required: true },
});

const store = useSubGraft();
const { t } = useI18n();
const fullKey = computed(() => store.entryKey("more", props.disclosureKey));
const open = computed(() => store.isExpanded(fullKey.value));
const disclosureRef = ref(null);
const collapseRef = ref(null);
let toggleSequence = 0;

async function toggle() {
  const sequence = ++toggleSequence;
  const expanding = !open.value;
  store.setExpanded(fullKey.value, expanding);
  if (!expanding) return;
  await nextTick();
  const transition = collapseRef.value?.getAnimations().find(
    (animation) => animation.transitionProperty === "grid-template-rows",
  );
  await transition?.finished.catch(() => {});
  if (sequence === toggleSequence && open.value)
    revealExpanded(disclosureRef.value);
}
</script>

<template>
  <div ref="disclosureRef" class="mt-2 first:mt-0">
    <button
      type="button"
      :aria-expanded="open"
      class="group -mx-2 flex min-h-9 w-[calc(100%+16px)] items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors duration-150 ease-subgraft select-none hover:bg-hover/55 active:bg-hover/80"
      @click="toggle"
    >
      <span class="min-w-0 truncate text-sm leading-snug font-medium text-ink-strong">
        <FormattedLabel :text="title" />
      </span>
      <span
        aria-hidden="true"
        :class="[
          'h-px min-w-3 flex-1 transition-colors duration-150',
          open
            ? 'bg-accent/25 group-hover:bg-accent/40'
            : 'bg-line/85 group-hover:bg-line-control',
        ]"
      />
      <span
        :class="[
          'inline-flex shrink-0 items-center gap-1 text-xs leading-none font-normal transition-colors duration-150',
          open ? 'text-accent' : 'text-muted group-hover:text-ink-strong',
        ]"
      >
        <span>{{ open ? t("收起", "Collapse") : t("展开", "Expand") }}</span>
        <UiIcon
          name="chevron"
          :size="13"
          :class="[
            'transition-transform duration-200 ease-subgraft',
            open ? 'rotate-180' : '',
          ]"
        />
      </span>
    </button>
    <div ref="collapseRef" class="subgraft-collapse" :data-open="open ? 'true' : 'false'">
      <div class="subgraft-collapse-inner" :inert="!open">
        <div class="space-y-2.5 px-0.5 pt-2 pb-1">
          <slot />
        </div>
      </div>
    </div>
  </div>
</template>

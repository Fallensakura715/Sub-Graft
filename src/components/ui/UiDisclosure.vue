<script setup>
import { computed, nextTick, ref, watch } from "vue";
import { useSubGraft } from "@/stores";
import { revealExpanded } from "@/utils/scroll.js";
import UiIcon from "./UiIcon.vue";
import FormattedLabel from "./FormattedLabel.vue";

const props = defineProps({
  disclosureKey: { type: String, required: true },
  title: { type: String, required: true },
  defaultOpen: Boolean,
});

const store = useSubGraft();
const fullKey = computed(() => store.entryKey("more", props.disclosureKey));
const closedKey = computed(() => store.entryKey("closed", props.disclosureKey));
const open = computed(() => store.isExpanded(fullKey.value));

// Apply the initial state once per group. Clearing a field must not close its editor.
watch(fullKey, (key) => {
  if (props.defaultOpen && !store.isExpanded(closedKey.value)) store.setExpanded(key, true);
}, { immediate: true });
const disclosureRef = ref(null);
const collapseRef = ref(null);
let toggleSequence = 0;

async function toggle() {
  const sequence = ++toggleSequence;
  const expanding = !open.value;
  store.setExpanded(closedKey.value, !expanding);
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
      class="group -mx-2 flex min-h-9 w-[calc(100%+16px)] items-center gap-1.5 rounded-lg px-2 py-1.5 text-left transition-colors duration-150 ease-subgraft select-none hover:bg-hover/55 active:bg-hover/80"
      @click="toggle"
    >
      <UiIcon
        name="arrow"
        :size="14"
        aria-hidden="true"
        class="shrink-0 text-muted transition-transform duration-200 ease-subgraft group-hover:text-ink-strong"
        :class="{ 'rotate-90': open }"
      />
      <span class="min-w-0 break-words text-sm leading-snug font-medium text-ink-strong">
        <FormattedLabel :text="title" />
      </span>
    </button>
    <div ref="collapseRef" class="subgraft-collapse" :data-open="open ? 'true' : 'false'">
      <div class="subgraft-collapse-inner" :inert="!open">
        <div class="space-y-2.5 py-1">
          <slot />
        </div>
      </div>
    </div>
  </div>
</template>

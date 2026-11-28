<script setup>
import { computed } from "vue";
import { useStudio } from "@/stores";
import UiIcon from "./UiIcon.vue";
import FormattedLabel from "./FormattedLabel.vue";

const props = defineProps({
  disclosureKey: { type: String, required: true },
  title: { type: String, required: true },
});

const store = useStudio();
const fullKey = computed(() => store.entryKey("more", props.disclosureKey));
const open = computed(() => store.isExpanded(fullKey.value));

function toggle() {
  store.setExpanded(fullKey.value, !open.value);
}
</script>

<template>
  <div class="mt-3 first:mt-0">
    <button
      type="button"
      :aria-expanded="open"
      :class="[
        'group flex min-h-9 w-full items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-left text-xs font-medium transition-colors duration-150 ease-studio select-none',
        open
          ? 'border-line/85 bg-canvas/85 text-ink-strong'
          : 'border-line-subtle/85 bg-canvas/55 text-muted hover:border-line hover:bg-hover/70 hover:text-ink-strong',
      ]"
      @click="toggle"
    >
      <span class="min-w-0 truncate"><FormattedLabel :text="title" /></span>
      <span
        :class="[
          'inline-flex shrink-0 items-center gap-1 text-xs font-normal transition-colors duration-150',
          open ? 'text-accent' : 'text-muted group-hover:text-ink-strong',
        ]"
      >
        <span>{{ open ? "收起" : "展开" }}</span>
        <UiIcon
          name="chevron"
          :size="13"
          :class="[
            'transition-transform duration-200 ease-studio',
            open ? 'rotate-180' : '',
          ]"
        />
      </span>
    </button>
    <div class="studio-collapse" :data-open="open ? 'true' : 'false'">
      <div class="studio-collapse-inner" :inert="!open">
        <div class="space-y-2.5 pt-3">
          <slot />
        </div>
      </div>
    </div>
  </div>
</template>

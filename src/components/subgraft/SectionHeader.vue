<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { sectionName } from "@/utils/nav.js";
import { CLIENTS } from "@/shared/model.js";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";

const props = defineProps({
  title: { type: String, default: "" },
});

const store = useSubGraft();

const PREVIEW_SECTIONS = new Set([
  "rules",
  "dns",
  "groups",
  "inbounds",
  "panel",
  "mitm",
  "general",
]);

const showSectionPreview = computed(() =>
  PREVIEW_SECTIONS.has(store.state.page),
);

const headingTitle = computed(() =>
  showSectionPreview.value || store.state.page === "preview"
    ? sectionName(store.state.page, store.state.project.client)
    : props.title,
);

const hasOverride = computed(() =>
  Boolean(store.cfg.value.sectionOverrides?.[store.state.page]),
);

async function openSectionPreview() {
  const sec = store.state.page;
  const result = await store.generateSectionPreview(sec);
  if (result) {
    const clientName = CLIENTS[store.state.project.client].name;
    store.openModal(
      "section-preview",
      `${clientName} · ${sectionName(sec, store.state.project.client)}`,
    );
  }
}
</script>

<template>
  <header class="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
    <h1 class="text-xl font-semibold tracking-tight text-ink-strong">
      {{ headingTitle }}
    </h1>
    <div class="ml-auto flex flex-wrap items-center gap-2">
      <slot name="actions" />
      <UiButton
        v-if="showSectionPreview"
        variant="default"
        size="sm"
        @click="openSectionPreview"
      >
        <UiIcon name="fileCode" :size="14" class="text-muted" />
        <span>查看本部分配置</span>
        <span
          v-if="hasOverride"
          title="包含额外自定义字段"
          class="size-1.5 flex-none rounded-full bg-accent"
        />
      </UiButton>
    </div>
  </header>
</template>

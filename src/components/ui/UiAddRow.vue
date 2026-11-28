<script setup>
import UiIcon from "./UiIcon.vue";
import UiDropdown from "./UiDropdown.vue";

defineProps({
  label: { type: String, default: "在此添加" },
  ariaLabel: { type: String, default: "在此添加条目" },
  showFragmentMenu: { type: Boolean, default: false },
  sortZone: { type: String, default: "" },
  addIndex: { type: Number, default: 0 },
});

const emit = defineEmits(["add", "add-custom", "import-fragment"]);
</script>

<template>
  <div
    :data-sort-zone="sortZone || undefined"
    :data-sort-index="sortZone ? addIndex : undefined"
    :data-sort-add="sortZone ? 'true' : undefined"
    class="relative flex min-w-0 items-stretch rounded-lg border border-dashed border-accent-border/65 bg-accent-soft/65 transition-[border-color,background-color] duration-150 ease-studio hover:border-accent/80"
  >
    <button
      type="button"
      :data-drag-handle="sortZone ? '' : undefined"
      :aria-label="ariaLabel"
      :class="[
        'flex min-h-9 flex-1 items-center justify-start gap-2 border-0 bg-transparent px-3 py-1.5 text-left text-sm font-medium text-accent transition-colors duration-150 ease-studio select-none hover:bg-accent-soft',
        sortZone ? 'cursor-grab touch-pan-y active:cursor-grabbing' : '',
        showFragmentMenu ? 'rounded-l-lg rounded-r-none' : 'rounded-lg',
      ]"
      @click="emit('add')"
    >
      <span
        :data-touch-drag-handle="sortZone ? '' : undefined"
        class="inline-flex min-h-6 items-center justify-center touch-none"
        aria-hidden="true"
      >
        <UiIcon name="plus" :size="15" />
      </span>
      <span>{{ label }}</span>
    </button>

    <UiDropdown
      v-if="showFragmentMenu"
      align="right"
      :min-width="190"
      data-no-drag
    >
      <template #trigger="{ toggle, open }">
        <button
          type="button"
          data-no-drag
          :aria-expanded="open"
          aria-label="自定义或导入片段"
          title="自定义或导入片段"
          :class="[
            'flex min-h-9 flex-none items-center gap-1 rounded-l-none rounded-r-lg border-0 border-l border-dashed border-accent-border/45 bg-transparent px-2.5 text-xs font-medium text-accent transition-colors duration-150 ease-studio hover:bg-accent-soft',
            open ? 'bg-accent-soft' : '',
          ]"
          @click="toggle"
        >
          <UiIcon name="code" :size="14" />
          <span>片段</span>
          <UiIcon
            name="chevron"
            :size="12"
            :class="[
              'transition-transform duration-200 ease-studio',
              open ? 'rotate-180' : '',
            ]"
          />
        </button>
      </template>

      <template #menu="{ close }">
        <button
          type="button"
          role="menuitem"
          class="studio-menu-item justify-start"
          @click="close(); emit('add-custom')"
        >
          <UiIcon name="code" :size="14" class="text-muted" />
          <span>自定义配置片段</span>
        </button>
        <button
          type="button"
          role="menuitem"
          class="studio-menu-item justify-start"
          @click="close(); emit('import-fragment')"
        >
          <UiIcon name="upload" :size="14" class="text-muted" />
          <span>从文件导入片段…</span>
        </button>
      </template>
    </UiDropdown>
  </div>
</template>

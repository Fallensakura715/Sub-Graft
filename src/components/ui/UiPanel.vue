<script setup>
import FormattedLabel from "./FormattedLabel.vue";

defineProps({
  title: { type: String, required: true },
  rawTitle: { type: Boolean, default: false },
  collapsible: { type: Boolean, default: false },
  open: { type: Boolean, default: true },
  note: { type: String, default: "" },
  closedNote: { type: String, default: "" },
  headerOnly: { type: Boolean, default: false },
  list: { type: Boolean, default: false },
});
</script>

<template>
  <section
    :class="[
      list ? 'subgraft-list-panel' : 'subgraft-panel overflow-hidden',
    ]"
  >
    <header
      :class="[
        'flex flex-wrap items-center justify-between gap-3',
        list ? 'subgraft-list-panel-head' : 'px-4 py-3',
      ]"
    >
      <h2 class="min-w-0 text-md leading-snug font-semibold text-ink-strong">
        <FormattedLabel :text="title" :raw="rawTitle" />
      </h2>
      <div v-if="$slots.action" class="flex shrink-0 items-center gap-2">
        <slot name="action" />
      </div>
    </header>

    <p
      v-if="note"
      :class="[
        'text-xs leading-relaxed text-muted',
        list ? 'subgraft-list-panel-note' : '-mt-1.5 px-4 pt-0 pb-3',
      ]"
    >
      {{ note }}
    </p>

    <template v-if="collapsible">
      <div class="subgraft-collapse" :data-open="open ? 'true' : 'false'">
        <div class="subgraft-collapse-inner" :inert="!open">
          <div :class="['space-y-2.5', list ? 'subgraft-list-panel-body' : 'px-4 pt-0.5 pb-4']">
            <slot />
          </div>
        </div>
      </div>
      <div
        v-if="closedNote"
        class="subgraft-collapse"
        :data-open="!open ? 'true' : 'false'"
      >
        <div class="subgraft-collapse-inner" :inert="open">
          <p
            :class="[
              'text-xs leading-relaxed text-muted',
              list ? 'px-0.5 pb-2' : 'px-4 pt-0 pb-3',
            ]"
          >
            {{ closedNote }}
          </p>
        </div>
      </div>
    </template>

    <div
      v-else-if="!headerOnly"
      :class="['space-y-2.5', list ? 'subgraft-list-panel-body' : 'px-4 pt-0.5 pb-4']"
    >
      <slot />
    </div>
  </section>
</template>

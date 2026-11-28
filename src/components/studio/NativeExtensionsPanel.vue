<script setup>
import { computed } from "vue";
import { useStudio } from "@/stores";
import { CLIENTS, isEntryEnabled } from "@/shared/model.js";
import { fragmentDisplayName } from "@/utils/format-label.js";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiField from "@/components/ui/UiField.vue";
import CodeEditor from "@/components/studio/CodeEditor.vue";

const props = defineProps({
  sectionKey: { type: String, required: true },
  title: { type: String, required: true },
  filterFn: { type: Function, default: () => true },
  embedded: { type: Boolean, default: false },
});

const store = useStudio();

const format = computed(() => CLIENTS[store.state.project.client].ext);

const entries = computed(() => {
  const all = store.cfg.value.nativeExtensionEntries?.[props.sectionKey] || [];
  return all
    .map((item, originalIndex) => ({ item, originalIndex }))
    .filter(({ item }) => props.filterFn(item));
});
</script>

<template>
  <UiEntryList
    v-if="entries.length"
    :aria-label="`${title} 自定义配置`"
    :class="[
      'flex flex-col gap-2',
      embedded ? '' : 'studio-tray',
    ]"
  >
    <UiEntryCard
      v-for="{ item, originalIndex } in entries"
      :key="item.id"
      :kind="`extensions:${sectionKey}`"
      :item-id="item.id"
      :name="fragmentDisplayName(item)"
      :disabled="!isEntryEnabled(store.cfg.value, `extensions:${sectionKey}`, item, originalIndex)"
      :sort-zone="`extensions:${sectionKey}`"
      :sort-index="originalIndex"
    >
      <template #controls>
        <UiSwitch
          :model-value="isEntryEnabled(store.cfg.value, `extensions:${sectionKey}`, item, originalIndex)"
          label="启用条目"
          @update:model-value="
            store.toggleEntryEnabled(`extensions:${sectionKey}`, item, originalIndex, $event)
          "
        />
        <UiButton
          variant="danger"
          size="xs"
          icon-only
          title="删除"
          aria-label="删除自定义片段"
          @click="store.deleteNativeExtension(sectionKey, item.id)"
        >
          <UiIcon name="trash" :size="14" />
        </UiButton>
      </template>

      <UiField
        label="条目名称（选填）"
        :model-value="item.name"
        @update:model-value="item.name = $event"
        @typing="store.saveTyping(`ext-name:${item.id}`, { markCustom: true })"
        @commit="store.endEditGroup()"
      />
      <div class="space-y-1.5">
        <span class="block text-sm font-medium text-ink">配置片段</span>
        <CodeEditor
          :model-value="item.values"
          :format="format"
          scope="fragment"
          :section="sectionKey"
          :rows="4"
          @update:model-value="item.values = $event"
          @typing="store.saveTyping(`ext-val:${item.id}`, { markCustom: true })"
        />
      </div>
    </UiEntryCard>
  </UiEntryList>
</template>

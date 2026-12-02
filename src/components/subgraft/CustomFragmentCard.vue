<script setup>
import { useSubGraft } from "@/stores";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiField from "@/components/ui/UiField.vue";
import CodeEditor from "@/components/subgraft/CodeEditor.vue";

defineProps({
  kind: { type: String, required: true },
  item: { type: Object, required: true },
  index: { type: Number, required: true },
  name: { type: String, required: true },
  typeBadge: { type: String, required: true },
  enabled: { type: Boolean, default: true },
  sortZone: { type: String, required: true },
  format: { type: String, required: true },
  scope: { type: String, default: "fragment" },
  section: { type: String, required: true },
  typingPrefix: { type: String, required: true },
  switchLabel: { type: String, default: "启用条目" },
  deleteLabel: { type: String, default: "删除条目" },
  showCodeLabel: { type: Boolean, default: true },
});

const emit = defineEmits(["toggle", "delete"]);

const store = useSubGraft();
</script>

<template>
  <UiEntryCard
    :kind="kind"
    :item-id="item.id ?? index"
    :name="name"
    :type-badge="typeBadge"
    :disabled="!enabled"
    :sort-zone="sortZone"
    :sort-index="index"
  >
    <template #controls>
      <UiSwitch
        :model-value="enabled"
        :label="switchLabel"
        @update:model-value="emit('toggle', $event)"
      />
      <UiButton
        variant="danger"
        size="xs"
        icon-only
        title="删除"
        :aria-label="deleteLabel"
        @click="emit('delete')"
      >
        <UiIcon name="trash" :size="14" />
      </UiButton>
    </template>

    <UiField
      label="条目名称（选填）"
      :model-value="item.name"
      @update:model-value="item.name = $event"
      @typing="store.saveTyping(`${typingPrefix}-n:${item.id}`, { markCustom: true })"
      @commit="store.endEditGroup()"
    />
    <div class="space-y-1.5">
      <span v-if="showCodeLabel" class="block text-sm font-medium text-ink">配置片段</span>
      <CodeEditor
        :model-value="item.values"
        :format="format"
        :scope="scope"
        :section="section"
        :rows="4"
        @update:model-value="item.values = $event"
        @typing="store.saveTyping(`${typingPrefix}-v:${item.id}`, { markCustom: true })"
      />
    </div>
  </UiEntryCard>
</template>

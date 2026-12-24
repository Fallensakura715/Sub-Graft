<script setup>
import { ref } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { useTextEntryList } from "@/composables/use-text-entry-list.js";
import { isEntryEnabled } from "@/shared/model.js";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiAddRow from "@/components/ui/UiAddRow.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";

const props = defineProps({
  path: { type: String, required: true },
  label: { type: String, required: true },
});

const store = useSubGraft();
const { t } = useI18n();
const editing = ref(null);

const {
  kind,
  draftValues,
  pendingIndex,
  addPos,
  entries,
  addPending,
  commitRow,
  deleteRow,
} = useTextEntryList({
  store,
  kind: () => "dns.textServers:" + props.path,
  idPrefix: "dns-row",
  getValues: () => store.dnsTextServerValues(props.path),
  setValues: (values) => store.setDnsTextServerValues(props.path, values),
  getPendingIndex: () =>
    store.state.pendingDnsServer?.client === store.state.project.client &&
    store.state.pendingDnsServer.path === props.path
      ? (store.state.pendingDnsServer.index ??
        store.dnsTextServerValues(props.path).length)
      : null,
  setPending: (pos) => {
    store.state.pendingDnsServer = {
      client: store.state.project.client,
      path: props.path,
      index: pos,
    };
  },
  clearPending: () => {
    store.state.pendingDnsServer = null;
  },
  resetSource: () => [store.state.project.client, props.path],
  onReset: () => { editing.value = null; },
});

function handleEditKey(event, row) {
  if (event.isComposing || !["Enter", "Escape"].includes(event.key)) return;
  event.preventDefault();
  event.stopPropagation();
  // Blur is the single commit path, including when a pending row is cancelled.
  if (event.key === "Escape") event.target.value = row.value;
  event.target.blur();
}

function finishEdit(row, input) {
  if (!row.isPending && editing.value !== row.rowId) return;
  editing.value = null;
  const value = input.value.trim();
  delete draftValues.value[row.rowId];
  if (!value) {
    if (row.isPending) deleteRow(row);
  } else if (value !== row.value) {
    commitRow(row, value);
  }
}

const vFocus = {
  mounted(input) {
    input.focus();
    input.select();
  },
};
</script>

<template>
  <div class="flex flex-col gap-1.5" :aria-label="label">
    <UiEntryList class="flex flex-col gap-1.5">
      <template v-for="entry in entries" :key="entry.key">
        <UiAddRow
          v-if="entry.isAdd"
          :sort-zone="pendingIndex !== null ? '' : kind"
          :add-index="addPos"
          :aria-label="t('添加 DNS 服务器', 'Add DNS server')"
          @add="addPending"
          @fragment="store.addNativeExtension('dns', $event)"
        />

        <UiEntryCard
          v-else
          :kind="kind"
          :item-id="entry.item.rowId"
          inline-edit
          :name="entry.item.value"
          @edit="editing = entry.item.rowId"
          :disabled="entry.item.value ? !isEntryEnabled(store.cfg.value, kind, entry.item.value, entry.item.rawIdx) : false"
          :sort-zone="entry.item.isPending ? '' : kind"
          :sort-index="entry.item.isPending ? undefined : entry.item.rawIdx"
        >
          <template #controls>
            <UiSwitch
              v-if="entry.item.value"
              :model-value="isEntryEnabled(store.cfg.value, kind, entry.item.value, entry.item.rawIdx)"
              :label="t('启用条目', 'Enable entry')"
              @update:model-value="store.toggleEntryEnabled(kind, entry.item.value, entry.item.rawIdx, $event)"
            />
            <UiButton
              variant="danger"
              size="xs"
              icon-only
              :title="t('删除', 'Delete')"
              :aria-label="t('删除 DNS 服务器', 'Delete DNS server')"
              @click="deleteRow(entry.item)"
            >
              <UiIcon name="trash" :size="14" />
            </UiButton>
          </template>

          <template v-if="entry.item.isPending || editing === entry.item.rowId" #editor>
            <input
              v-focus
              :id="`dns-srv-${path}-${entry.item.rowId}`"
              :name="`dns-srv-${path}-${entry.item.rowId}`"
              type="text"
              :aria-label="t('服务器地址', 'Server Address')"
              :value="draftValues[entry.item.rowId] ?? entry.item.value"
              @input="draftValues[entry.item.rowId] = $event.target.value"
              class="subgraft-input h-8"
              @blur="finishEdit(entry.item, $event.target)"
              @keydown="handleEditKey($event, entry.item)"
            />
          </template>
        </UiEntryCard>
      </template>
    </UiEntryList>
  </div>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { entryStateKey, isEntryEnabled } from "@/shared/model.js";
import { withAddRow } from "@/utils/format-label.js";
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
const draftValues = ref({});
const savedRowIds = ref([]);
const pendingRowId = ref(null);
let nextLocalId = 0;
let prevValues = [];

function allocRowId() {
  return `dns-row-${++nextLocalId}`;
}

function sameArray(a, b) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

const kind = computed(() => "dns.textServers:" + props.path);

const savedValues = computed(() => store.dnsTextServerValues(props.path));

const pendingIndex = computed(() =>
  store.state.pendingDnsServer?.client === store.state.project.client &&
  store.state.pendingDnsServer.path === props.path
    ? Math.max(
        0,
        Math.min(
          savedValues.value.length,
          store.state.pendingDnsServer.index ?? savedValues.value.length,
        ),
      )
    : null,
);

watch(
  () => [store.state.project.client, props.path],
  () => {
    draftValues.value = {};
    pendingRowId.value = null;
    const current = savedValues.value;
    savedRowIds.value = current.map(() => allocRowId());
    prevValues = [...current];
  },
  { immediate: true, flush: "sync" },
);

watch(
  savedValues,
  (next) => {
    if (sameArray(next, prevValues) && savedRowIds.value.length === next.length) {
      return;
    }
    const oldIds = savedRowIds.value;
    const buckets = new Map();
    for (let i = 0; i < prevValues.length; i++) {
      const val = prevValues[i];
      const id = oldIds[i];
      if (!id) continue;
      let q = buckets.get(val);
      if (!q) {
        q = [];
        buckets.set(val, q);
      }
      q.push(id);
    }

    if (next.length === prevValues.length) {
      const clonedBuckets = new Map(
        [...buckets.entries()].map(([k, q]) => [k, [...q]]),
      );
      const reordered = [];
      let isPermutation = true;
      for (const val of next) {
        const q = clonedBuckets.get(val);
        if (q && q.length) {
          reordered.push(q.shift());
        } else {
          isPermutation = false;
          break;
        }
      }
      savedRowIds.value = isPermutation
        ? reordered
        : next.map((_, i) => oldIds[i] || allocRowId());
    } else {
      savedRowIds.value = next.map((val) => {
        const q = buckets.get(val);
        return q && q.length ? q.shift() : allocRowId();
      });
    }
    prevValues = [...next];
  },
  { flush: "sync" },
);

watch(
  pendingIndex,
  (idx) => {
    if (idx === null) {
      pendingRowId.value = null;
    } else if (!pendingRowId.value) {
      pendingRowId.value = allocRowId();
    }
  },
  { immediate: true, flush: "sync" },
);

const rows = computed(() => {
  const list = savedValues.value.map((val, rawIdx) => {
    const rowId = savedRowIds.value[rawIdx] || `saved-fallback:${rawIdx}`;
    return {
      value: val,
      rawIdx,
      isPending: false,
      rowId,
      key: rowId,
    };
  });
  if (pendingIndex.value !== null) {
    const rowId = pendingRowId.value || `pending-fallback:${pendingIndex.value}`;
    list.splice(pendingIndex.value, 0, {
      value: "",
      rawIdx: pendingIndex.value,
      isPending: true,
      rowId,
      key: rowId,
    });
  }
  return list;
});

const addPos = computed(() =>
  store.addPosition(kind.value, savedValues.value.length, 0),
);
const entries = computed(() =>
  withAddRow(rows.value, addPos.value, (row) => row.key),
);

function addPending() {
  const pos = addPos.value;
  const rowId = allocRowId();
  pendingRowId.value = rowId;
  store.state.pendingDnsServer = {
    client: store.state.project.client,
    path: props.path,
    index: pos,
  };
  store.setExpanded(store.entryKey(kind.value, rowId), true);
  store.checkpoint();
}

function commitRow(row, rawText) {
  const value = String(rawText || "").trim();
  const values = [...savedValues.value];
  if (value) {
    const oldVal = row.isPending ? "" : values[row.rawIdx];
    if (row.isPending) {
      values.splice(row.rawIdx, 0, value);
      const nextIds = [...savedRowIds.value];
      nextIds.splice(row.rawIdx, 0, row.rowId);
      savedRowIds.value = nextIds;
      prevValues = [...values];
      pendingRowId.value = null;
      store.state.pendingDnsServer = null;
    } else {
      values[row.rawIdx] = value;
      prevValues = [...values];
    }
    if (oldVal && oldVal !== value) {
      const oldStateKey = entryStateKey(kind.value, oldVal, row.rawIdx);
      const nextStateKey = entryStateKey(kind.value, value, row.rawIdx);
      const map = store.cfg.value.entryEnabled;
      if (map && Object.hasOwn(map, oldStateKey)) {
        map[nextStateKey] = map[oldStateKey];
        delete map[oldStateKey];
      }
    }
    delete draftValues.value[row.rowId];
    store.setDnsTextServerValues(props.path, values);
    store.save({ markCustom: true });
  } else if (!row.isPending) {
    delete draftValues.value[row.rowId];
  }
}

function deleteRow(row) {
  delete draftValues.value[row.rowId];
  store.setExpanded(store.entryKey(kind.value, row.rowId), false);
  if (row.isPending) {
    pendingRowId.value = null;
    store.state.pendingDnsServer = null;
  } else {
    const values = [...savedValues.value];
    values.splice(row.rawIdx, 1);
    const nextIds = [...savedRowIds.value];
    nextIds.splice(row.rawIdx, 1);
    savedRowIds.value = nextIds;
    prevValues = [...values];
    store.setDnsTextServerValues(props.path, values);
  }
  store.save({ markCustom: true });
}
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
        />

        <UiEntryCard
          v-else
          :kind="kind"
          :item-id="entry.item.rowId"
          :name="(draftValues[entry.item.rowId] ?? entry.item.value) || t('新 DNS 服务器', 'New DNS Server')"
          :preview="entry.item.value ? '' : t('填写解析器地址', 'Enter resolver address')"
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

          <label class="flex flex-col gap-1.5">
            <span class="text-sm font-medium text-ink">{{ t("服务器地址", "Server Address") }}</span>
            <input
              :id="`dns-srv-${path}-${entry.item.rowId}`"
              :name="`dns-srv-${path}-${entry.item.rowId}`"
              type="text"
              :value="draftValues[entry.item.rowId] ?? entry.item.value"
              :placeholder="t('例如 https://1.1.1.1/dns-query', 'e.g. https://1.1.1.1/dns-query')"
              class="subgraft-input"
              @input="draftValues[entry.item.rowId] = $event.target.value"
              @change="commitRow(entry.item, $event.target.value)"
            />
          </label>
        </UiEntryCard>
      </template>
    </UiEntryList>
  </div>
</template>

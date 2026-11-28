<script setup>
import { computed, ref } from "vue";
import { useStudio } from "@/stores";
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

const store = useStudio();
const draftValues = ref({});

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

const rows = computed(() => {
  const seen = new Map();
  const list = savedValues.value.map((val, rawIdx) => {
    const occ = seen.get(val) || 0;
    seen.set(val, occ + 1);
    return {
      value: val,
      rawIdx,
      isPending: false,
      key: `saved:${val}:${occ}`,
    };
  });
  if (pendingIndex.value !== null) {
    list.splice(pendingIndex.value, 0, {
      value: "",
      rawIdx: pendingIndex.value,
      isPending: true,
      key: `pending:${pendingIndex.value}`,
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
  store.state.pendingDnsServer = {
    client: store.state.project.client,
    path: props.path,
    index: pos,
  };
  store.setExpanded(store.entryKey(kind.value, `pending:${pos}`), true);
  store.checkpoint();
}

function commitRow(row, rawText) {
  const value = String(rawText || "").trim();
  const values = [...savedValues.value];
  if (value) {
    const oldVal = row.isPending ? "" : values[row.rawIdx];
    if (row.isPending) {
      values.splice(row.rawIdx, 0, value);
      store.state.pendingDnsServer = null;
    } else {
      values[row.rawIdx] = value;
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
    store.setDnsTextServerValues(props.path, values);
    delete draftValues.value[row.key];
    store.save({ markCustom: true });
  } else if (!row.isPending) {
    delete draftValues.value[row.key];
  }
}

function deleteRow(row) {
  if (row.isPending) {
    store.state.pendingDnsServer = null;
  } else {
    const values = [...savedValues.value];
    values.splice(row.rawIdx, 1);
    store.setDnsTextServerValues(props.path, values);
  }
  store.save({ markCustom: true });
}
</script>

<template>
  <div class="flex flex-col gap-1.5" :aria-label="label">
    <UiEntryList class="flex flex-col gap-1.5">
      <template v-for="entry in entries">
        <UiAddRow
          v-if="entry.isAdd"
          :key="entry.key"
          :sort-zone="pendingIndex !== null ? '' : kind"
          :add-index="addPos"
          aria-label="添加 DNS 服务器"
          @add="addPending"
        />

        <UiEntryCard
          v-else
          :key="entry.key"
          :kind="kind"
          :item-id="entry.item.isPending ? `pending:${entry.item.rawIdx}` : entry.item.value"
          :name="(draftValues[entry.item.key] ?? entry.item.value) || '新 DNS 服务器'"
          :preview="entry.item.value ? '' : '填写解析器地址'"
          :disabled="entry.item.value ? !isEntryEnabled(store.cfg.value, kind, entry.item.value, entry.item.rawIdx) : false"
          :sort-zone="entry.item.isPending ? '' : kind"
          :sort-index="entry.item.isPending ? undefined : entry.item.rawIdx"
        >
          <template #controls>
            <UiSwitch
              v-if="entry.item.value"
              :model-value="isEntryEnabled(store.cfg.value, kind, entry.item.value, entry.item.rawIdx)"
              label="启用条目"
              @update:model-value="store.toggleEntryEnabled(kind, entry.item.value, entry.item.rawIdx, $event)"
            />
            <UiButton
              variant="danger"
              size="xs"
              icon-only
              title="删除"
              aria-label="删除 DNS 服务器"
              @click="deleteRow(entry.item)"
            >
              <UiIcon name="trash" :size="14" />
            </UiButton>
          </template>

          <label class="flex flex-col gap-1.5">
            <span class="text-sm font-medium text-ink">服务器地址</span>
            <input
              :id="`dns-srv-${path}-${entry.item.key}`"
              :name="`dns-srv-${path}-${entry.item.key}`"
              type="text"
              :value="draftValues[entry.item.key] ?? entry.item.value"
              placeholder="例如 https://1.1.1.1/dns-query"
              class="studio-input"
              @input="draftValues[entry.item.key] = $event.target.value"
              @change="commitRow(entry.item, $event.target.value)"
            />
          </label>
        </UiEntryCard>
      </template>
    </UiEntryList>
  </div>
</template>

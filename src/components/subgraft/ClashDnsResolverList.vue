<script setup>
import { computed, nextTick, ref } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiAddRow from "@/components/ui/UiAddRow.vue";
import UiField from "@/components/ui/UiField.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import { CLASH_DNS_RESOLVERS, lines, uid } from "@/shared/model.js";
import { withAddRow } from "@/utils/format-label.js";

const store = useSubGraft();
const { t } = useI18n();
const zone = "dns.resolvers";
const options = Object.entries(CLASH_DNS_RESOLVERS);
const rows = store.dnsResolverRows;
const addPos = computed(() => store.addPosition(zone, rows.value.length, 0));
const entries = computed(() => withAddRow(rows.value, addPos.value, (item) => item.id));
const list = ref(null);

async function addEntry() {
  const index = addPos.value;
  const item = { id: uid(), field: "nameservers", value: "", enabled: true };
  store.setDnsResolverRows(rows.value.toSpliced(index, 0, item));
  store.setExpanded(store.entryKey(zone, item.id), true);
  await nextTick();
  list.value?.querySelector(`article[data-sort-index="${index}"] input`)?.focus();
}

function update(index, change) {
  const item = { ...rows.value[index], ...change };
  store.setDnsResolverRows(rows.value.with(index, item));
  if ("value" in change) store.saveTyping(`${zone}:${item.id}`, { markCustom: true });
  else store.save({ markCustom: true });
}

function finishEdit(index) {
  const item = rows.value[index];
  // Split pasted lists only on blur so clearing a field never loses focus.
  const addresses = lines(item.value);
  if (addresses.length && addresses[0] !== item.value) {
    const items = addresses.map((value, i) => ({ ...item, value, id: i ? uid() : item.id }));
    store.setDnsResolverRows(rows.value.toSpliced(index, 1, ...items));
  }
  store.endEditGroup();
}

function remove(index) {
  store.setExpanded(store.entryKey(zone, rows.value[index].id), false);
  if (index < addPos.value) store.setAddPosition(zone, addPos.value - 1);
  store.setDnsResolverRows(rows.value.toSpliced(index, 1));
  store.save({ markCustom: true });
}
</script>

<template>
  <div ref="list">
    <UiEntryList class="flex flex-col gap-1.5">
      <template v-for="{ isAdd, key, item, idx } in entries" :key="key">
        <UiAddRow
          v-if="isAdd"
          :sort-zone="zone"
          :add-index="addPos"
          :aria-label="t('添加 DNS 解析器', 'Add DNS resolver')"
          @add="addEntry"
          @fragment="store.addNativeExtension('dns', $event)"
        />
        <UiEntryCard
          v-else
          :kind="zone"
          :item-id="item.id"
          :name="item.value || t('新增解析器', 'New resolver')"
          :target-badge="CLASH_DNS_RESOLVERS[item.field]"
          :sort-zone="zone"
          :sort-index="idx"
          :disabled="!item.enabled"
        >
          <template #controls>
            <UiSwitch
              :model-value="item.enabled"
              :label="t('启用条目', 'Enable entry')"
              @update:model-value="update(idx, { enabled: $event })"
            />
            <UiButton
              variant="danger" size="xs" icon-only
              :title="t('删除', 'Delete')"
              :aria-label="t('删除 DNS 解析器', 'Delete DNS resolver')"
              @click="remove(idx)"
            >
              <UiIcon name="trash" :size="14" />
            </UiButton>
          </template>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(13rem,1fr)_2fr]">
            <UiField
              :label="t('解析器类型', 'Resolver Type')"
              :model-value="item.field"
              :options="options"
              dropdown
              @update:model-value="update(idx, { field: $event })"
            />
            <UiField
              :label="t('解析器地址', 'Resolver Address')"
              :model-value="item.value"
              placeholder="https://dns.example/dns-query"
              @update:model-value="update(idx, { value: $event })"
              @commit="finishEdit(idx)"
            />
          </div>
        </UiEntryCard>
      </template>
    </UiEntryList>
  </div>
</template>

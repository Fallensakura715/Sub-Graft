<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { isEntryEnabled } from "@/shared/model.js";
import { fragmentDisplayName, withAddRow } from "@/utils/format-label.js";
import { readUpload } from "@/utils/backup.js";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiAddRow from "@/components/ui/UiAddRow.vue";
import CustomFragmentCard from "@/components/subgraft/CustomFragmentCard.vue";
import SingboxInboundCard from "./SingboxInboundCard.vue";

const store = useSubGraft();
const c = computed(() => store.cfg.value);

const inboundsList = computed(() =>
  Array.isArray(c.value.inbounds) ? c.value.inbounds : [],
);

function ensureInboundsArray() {
  if (!Array.isArray(c.value.inbounds)) {
    c.value.inbounds = inboundsList.value;
  }
  return c.value.inbounds;
}

function setInboundField(idx, key, value) {
  const target = ensureInboundsArray()[idx];
  if (target) target[key] = value;
}

function toggleInboundEnabled(item, idx, checked) {
  const list = ensureInboundsArray();
  store.toggleItemEnabled("inbounds", list[idx] || item, idx, checked);
}

function deleteInbound(idx) {
  ensureInboundsArray();
  store.deleteInboundItem("inbounds", idx);
}

const inboundAddPos = computed(() => {
  const len = inboundsList.value.length;
  return store.addPosition("inbounds", len, len);
});

const inboundEntries = computed(() =>
  withAddRow(inboundsList.value, inboundAddPos.value, (item, idx) =>
    item.type === "custom" ? `custom:${item.id ?? idx}` : item.id ?? idx,
  ),
);

function openAddInboundModal() {
  ensureInboundsArray();
  store.openModal("add-item", "添加 sing-box 入站", {
    target: "singbox-inbound",
    index: inboundAddPos.value,
  });
}

function addCustomInbound() {
  ensureInboundsArray();
  store.addInboundItem("inbounds", "custom", inboundAddPos.value, "");
}

async function importCustom() {
  const text = await readUpload(".json,.txt");
  if (text !== null) {
    ensureInboundsArray();
    store.addInboundItem("inbounds", "custom", inboundAddPos.value, text);
  }
}
</script>

<template>
  <UiPanel
    title="入站监听 · inbounds"
    note="管理 Mixed、TUN、SOCKS5、HTTP 等入站，拖动条目可调整顺序。"
    list
  >
    <div class="flex flex-col gap-2">
      <UiEntryList class="flex flex-col gap-2">
        <template v-for="entry in inboundEntries" :key="entry.key">
          <UiAddRow
            v-if="entry.isAdd"
            sort-zone="inbounds"
            :add-index="inboundAddPos"
            aria-label="在此添加入站"
            show-fragment-menu
            @add="openAddInboundModal"
            @add-custom="addCustomInbound"
            @import-fragment="importCustom"
          />

          <CustomFragmentCard
            v-else-if="entry.item.type === 'custom'"
            kind="inbounds"
            :item="entry.item"
            :index="entry.idx"
            :name="fragmentDisplayName(entry.item)"
            type-badge="JSON"
            :enabled="isEntryEnabled(c, 'inbounds', entry.item, entry.idx)"
            sort-zone="inbounds"
            format="json"
            scope="fragment"
            section="inbounds"
            typing-prefix="sbi"
            switch-label="启用入站"
            delete-label="删除入站"
            @toggle="toggleInboundEnabled(entry.item, entry.idx, $event)"
            @delete="deleteInbound(entry.idx)"
          />

          <SingboxInboundCard
            v-else
            :item="entry.item"
            :index="entry.idx"
            @set-field="(k, v) => setInboundField(entry.idx, k, v)"
            @toggle="toggleInboundEnabled(entry.item, entry.idx, $event)"
            @delete="deleteInbound(entry.idx)"
          />
        </template>
      </UiEntryList>

      <Transition name="subgraft-fade">
        <div v-if="!inboundsList.length" class="subgraft-empty">
          还没有配置入站。点击上方「在此添加」创建 Mixed、TUN、SOCKS5、HTTP 等入站。
        </div>
      </Transition>
    </div>
  </UiPanel>
</template>

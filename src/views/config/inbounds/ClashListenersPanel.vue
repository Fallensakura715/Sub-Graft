<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { isEntryEnabled } from "@/shared/model.js";
import { fragmentDisplayName, withAddRow } from "@/utils/format-label.js";
import { readUpload } from "@/utils/backup.js";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";
import UiAddRow from "@/components/ui/UiAddRow.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import CustomFragmentCard from "@/components/subgraft/CustomFragmentCard.vue";

const LISTENER_LABELS = {
  mixed: "Mixed 监听",
  socks: "SOCKS5 监听",
  http: "HTTP 监听",
  redir: "Redir 监听",
  tproxy: "TProxy 监听",
  tunnel: "Tunnel 转发",
};

const store = useSubGraft();
const c = computed(() => store.cfg.value);
const proxyOptions = computed(() => store.policies());

const listenerAddPos = computed(() => {
  const len = (c.value.listeners || []).length;
  return store.addPosition("listeners", len, len);
});

const listenerEntries = computed(() =>
  withAddRow(c.value.listeners || [], listenerAddPos.value, (item, idx) =>
    item.type === "custom" ? `custom:${item.id ?? idx}` : item.id ?? idx,
  ),
);

async function importCustomListener() {
  const text = await readUpload(".yaml,.yml,.txt");
  if (text !== null) {
    store.addInboundItem("listeners", "custom", listenerAddPos.value, text);
  }
}
</script>

<template>
  <UiPanel
    title="多入站监听 · listeners"
    note="可同时监听多个独立端口并分别指定协议或绑定出站策略。"
    list
  >
    <div class="flex flex-col gap-2">
      <UiEntryList class="flex flex-col gap-2">
        <template v-for="entry in listenerEntries" :key="entry.key">
          <UiAddRow
            v-if="entry.isAdd"
            sort-zone="listeners"
            :add-index="listenerAddPos"
            aria-label="在此添加监听入站"
            show-fragment-menu
            @add="
              store.openModal('add-item', '添加 Clash 监听入站', {
                target: 'clash-listener',
                index: listenerAddPos,
              })
            "
            @add-custom="store.addInboundItem('listeners', 'custom', listenerAddPos, '')"
            @import-fragment="importCustomListener"
          />

          <CustomFragmentCard
            v-else-if="entry.item.type === 'custom'"
            kind="listeners"
            :item="entry.item"
            :index="entry.idx"
            :name="fragmentDisplayName(entry.item)"
            type-badge="YAML"
            :enabled="isEntryEnabled(c, 'listeners', entry.item, entry.idx)"
            sort-zone="listeners"
            format="yaml"
            scope="listener"
            section="inbounds"
            typing-prefix="ml"
            switch-label="启用监听"
            delete-label="删除监听"
            :show-code-label="false"
            @toggle="store.toggleItemEnabled('listeners', entry.item, entry.idx, $event)"
            @delete="store.deleteInboundItem('listeners', entry.idx)"
          />

          <UiEntryCard
            v-else
            kind="listeners"
            :item-id="entry.item.id ?? entry.idx"
            :name="String(entry.item.name || '').trim() || LISTENER_LABELS[entry.item.type] || entry.item.type"
            :type-badge="entry.item.type"
            :preview="`${entry.item.listen || '0.0.0.0'}:${entry.item.port ?? ''}`"
            :target-badge="entry.item.proxy || ''"
            :disabled="!isEntryEnabled(c, 'listeners', entry.item, entry.idx)"
            sort-zone="listeners"
            :sort-index="entry.idx"
          >
            <template #controls>
              <UiSwitch
                :model-value="isEntryEnabled(c, 'listeners', entry.item, entry.idx)"
                label="启用监听"
                @update:model-value="store.toggleItemEnabled('listeners', entry.item, entry.idx, $event)"
              />
              <UiButton variant="danger" size="xs" icon-only title="删除" aria-label="删除监听" @click="store.deleteInboundItem('listeners', entry.idx)">
                <UiIcon name="trash" :size="14" />
              </UiButton>
            </template>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <UiField label="名称 · name" :model-value="entry.item.name" placeholder="例如 mixed-in" @update:model-value="entry.item.name = $event" @typing="store.saveTyping(`ml-n:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="监听地址 · listen" :model-value="entry.item.listen" placeholder="127.0.0.1" @update:model-value="entry.item.listen = $event" @typing="store.saveTyping(`ml-l:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="端口 · port" :model-value="entry.item.port" type="number" placeholder="7891" @update:model-value="entry.item.port = $event" @typing="store.saveTyping(`ml-p:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="绑定出站 · proxy（可选）" :model-value="entry.item.proxy || ''" :options="proxyOptions" dropdown clearable placeholder="走分流规则" @update:model-value="entry.item.proxy = $event" @commit="store.save({ markCustom: true })" />
              <UiField label="子规则名称 · rule（可选）" :model-value="entry.item.rule" placeholder="匹配 sub-rules 名称" @update:model-value="entry.item.rule = $event" @typing="store.saveTyping(`ml-r:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <template v-if="entry.item.type === 'tunnel'">
                <UiField label="转发目标 · target" :model-value="entry.item.target" placeholder="例如 1.1.1.1:53" @update:model-value="entry.item.target = $event" @typing="store.saveTyping(`ml-t:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
                <UiField label="网络协议 · network" :model-value="entry.item.network || 'tcp,udp'" :options="['tcp,udp', 'tcp', 'udp']" inline compact @update:model-value="entry.item.network = $event" @commit="store.save({ markCustom: true })" />
              </template>
              <template v-if="['mixed', 'socks', 'http'].includes(entry.item.type)">
                <UiField label="认证用户名（可选）" :model-value="entry.item.username" sensitive @update:model-value="entry.item.username = $event" @typing="store.saveTyping(`ml-u:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
                <UiField label="认证密码" :model-value="entry.item.password" type="password" sensitive @update:model-value="entry.item.password = $event" @typing="store.saveTyping(`ml-pw:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              </template>
            </div>
            <UiToggleRow v-if="['mixed', 'socks', 'tproxy'].includes(entry.item.type)" label="允许 UDP · udp" :model-value="entry.item.udp !== false" @update:model-value="entry.item.udp = $event; store.save({ markCustom: true })" />
          </UiEntryCard>
        </template>
      </UiEntryList>
    </div>
  </UiPanel>
</template>

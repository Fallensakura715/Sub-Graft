<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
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

const store = useSubGraft();
const { t, locale } = useI18n();
const c = computed(() => store.cfg.value);
const proxyOptions = computed(() => store.policies());

const listenerLabels = computed(() => ({
  mixed: t("Mixed 监听", "Mixed Listener"),
  socks: t("SOCKS5 监听", "SOCKS5 Listener"),
  http: t("HTTP 监听", "HTTP Listener"),
  redir: t("Redir 监听", "Redir Listener"),
  tproxy: t("TProxy 监听", "TProxy Listener"),
  tunnel: t("Tunnel 转发", "Tunnel Forward"),
}));

const networkOptions = computed(() => [
  ["tcp,udp", t("tcp,udp", "TCP & UDP")],
  ["tcp", t("tcp", "TCP")],
  ["udp", t("udp", "UDP")],
]);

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
    :title="t('多入站监听 · listeners', 'Multi-Port Listeners')"
    :note="t('可同时监听多个独立端口并分别指定协议或绑定出站策略。', 'Listen on multiple independent ports with per-listener protocols or bound outbounds.')"
    list
  >
    <div class="flex flex-col gap-2">
      <UiEntryList class="flex flex-col gap-2">
        <template v-for="entry in listenerEntries" :key="entry.key">
          <UiAddRow
            v-if="entry.isAdd"
            sort-zone="listeners"
            :add-index="listenerAddPos"
            :aria-label="t('在此添加监听入站', 'Add listener here')"
            show-fragment-menu
            @add="
              store.openModal('add-item', t('添加 Clash 监听入站', 'Add Clash Listener'), {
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
            :name="fragmentDisplayName(entry.item, locale)"
            type-badge="YAML"
            :enabled="isEntryEnabled(c, 'listeners', entry.item, entry.idx)"
            sort-zone="listeners"
            format="yaml"
            scope="listener"
            section="inbounds"
            typing-prefix="ml"
            :switch-label="t('启用监听', 'Enable listener')"
            :delete-label="t('删除监听', 'Delete listener')"
            :show-code-label="false"
            @toggle="store.toggleItemEnabled('listeners', entry.item, entry.idx, $event)"
            @delete="store.deleteInboundItem('listeners', entry.idx)"
          />

          <UiEntryCard
            v-else
            kind="listeners"
            :item-id="entry.item.id ?? entry.idx"
            :name="String(entry.item.name || '').trim() || listenerLabels[entry.item.type] || entry.item.type"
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
                :label="t('启用监听', 'Enable listener')"
                @update:model-value="store.toggleItemEnabled('listeners', entry.item, entry.idx, $event)"
              />
              <UiButton variant="danger" size="xs" icon-only :title="t('删除', 'Delete')" :aria-label="t('删除监听', 'Delete listener')" @click="store.deleteInboundItem('listeners', entry.idx)">
                <UiIcon name="trash" :size="14" />
              </UiButton>
            </template>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <UiField :label="t('名称 · name', 'Name')" :model-value="entry.item.name" :placeholder="t('例如 mixed-in', 'e.g. mixed-in')" @update:model-value="entry.item.name = $event" @typing="store.saveTyping(`ml-n:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField :label="t('监听地址 · listen', 'Listen Address')" :model-value="entry.item.listen" placeholder="127.0.0.1" @update:model-value="entry.item.listen = $event" @typing="store.saveTyping(`ml-l:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField :label="t('端口 · port', 'Port')" :model-value="entry.item.port" type="number" placeholder="7891" @update:model-value="entry.item.port = $event" @typing="store.saveTyping(`ml-p:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField :label="t('绑定出站 · proxy（可选）', 'Bound Outbound (Optional)')" :model-value="entry.item.proxy || ''" :options="proxyOptions" dropdown clearable :placeholder="t('走分流规则', 'Follow routing rules')" @update:model-value="entry.item.proxy = $event" @commit="store.save({ markCustom: true })" />
              <UiField :label="t('子规则名称 · rule（可选）', 'Sub-Rule Name (Optional)')" :model-value="entry.item.rule" :placeholder="t('匹配 sub-rules 名称', 'Matching sub-rule name')" @update:model-value="entry.item.rule = $event" @typing="store.saveTyping(`ml-r:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <template v-if="entry.item.type === 'tunnel'">
                <UiField :label="t('转发目标 · target', 'Forward Target')" :model-value="entry.item.target" :placeholder="t('例如 1.1.1.1:53', 'e.g. 1.1.1.1:53')" @update:model-value="entry.item.target = $event" @typing="store.saveTyping(`ml-t:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
                <UiField :label="t('网络协议 · network', 'Network')" :model-value="entry.item.network || 'tcp,udp'" :options="networkOptions" inline compact @update:model-value="entry.item.network = $event" @commit="store.save({ markCustom: true })" />
              </template>
              <template v-if="['mixed', 'socks', 'http'].includes(entry.item.type)">
                <UiField :label="t('认证用户名（可选）', 'Auth Username (Optional)')" :model-value="entry.item.username" sensitive @update:model-value="entry.item.username = $event" @typing="store.saveTyping(`ml-u:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
                <UiField :label="t('认证密码', 'Auth Password')" :model-value="entry.item.password" type="password" sensitive @update:model-value="entry.item.password = $event" @typing="store.saveTyping(`ml-pw:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              </template>
            </div>
            <UiToggleRow v-if="['mixed', 'socks', 'tproxy'].includes(entry.item.type)" :label="t('允许 UDP · udp', 'Allow UDP')" :model-value="entry.item.udp !== false" @update:model-value="entry.item.udp = $event; store.save({ markCustom: true })" />
          </UiEntryCard>
        </template>
      </UiEntryList>
    </div>
  </UiPanel>
</template>

<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import {
  SINGBOX_GROUP_TYPES,
  SINGBOX_OUTBOUND_TYPES,
  SUBSCRIPTION_ALL_ID,
  SUBSCRIPTION_MANUAL_ID,
  isEntryEnabled,
  supportsOptionalSubscriptionNodes,
  supportsRemoteSubscriptions,
} from "@/shared/model.js";
import { withAddRow } from "@/utils/format-label.js";
import SectionHeader from "@/components/subgraft/SectionHeader.vue";
import UiTabs from "@/components/ui/UiTabs.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiField from "@/components/ui/UiField.vue";
import UiAddRow from "@/components/ui/UiAddRow.vue";
import NativeExtensionsPanel from "@/components/subgraft/NativeExtensionsPanel.vue";
import SingboxOutboundFields from "./SingboxOutboundFields.vue";
import PolicyGroupFields from "./PolicyGroupFields.vue";
import RemoteSubscriptionsPanel from "./RemoteSubscriptionsPanel.vue";

const store = useSubGraft();
const client = computed(() => store.state.project.client);
const c = computed(() => store.cfg.value);
const supportsRemote = computed(() => supportsRemoteSubscriptions(client.value));
const supportsOptionalSubNodes = computed(() =>
  supportsOptionalSubscriptionNodes(client.value),
);

const activeTab = computed({
  get: () => (supportsRemote.value ? store.currentTab("groups", "local") : "local"),
  set: (v) => {
    if (supportsRemote.value) store.setTab("groups", v);
  },
});

const subNameMap = computed(
  () =>
    new Map(
      (store.state.project.subscriptions || []).map((s) => [
        s.id,
        String(s.name || "").trim() || "未命名订阅",
      ]),
    ),
);

const dnsServerOptions = computed(() =>
  (c.value.dns?.servers || [])
    .filter((s) => s.type !== "fakeip")
    .map((s) => s.tag)
    .filter(Boolean),
);

const groupTypeOptions = computed(() => {
  if (client.value === "singbox") {
    return SINGBOX_OUTBOUND_TYPES;
  }
  if (client.value === "quantumultx") {
    return [
      ["select", "static"],
      ["url-test", "url-latency-benchmark"],
      ["fallback", "available"],
      ["load-balance", "round-robin"],
    ];
  }
  return ["select", "url-test", "fallback", "load-balance"];
});

const isSingboxGroup = (g) =>
  client.value !== "singbox" || SINGBOX_GROUP_TYPES.has(g.type);
const isSingboxDirect = (g) => client.value === "singbox" && g.type === "direct";
const isSingboxCustom = (g) => client.value === "singbox" && g.type === "custom";
const isSingboxProtocol = (g) =>
  client.value === "singbox" &&
  !SINGBOX_GROUP_TYPES.has(g.type) &&
  g.type !== "direct" &&
  g.type !== "custom";

function groupTypeBadge(g) {
  if (client.value === "singbox") {
    if (g.type === "select") return "selector";
    if (g.type === "url-test") return "urltest";
    if (g.type === "custom") return "JSON";
  }
  return g.type;
}

const customPreviewCache = new WeakMap();

function customOutboundPreview(g) {
  const raw = String(g.values || "").trim();
  const cached = customPreviewCache.get(g);
  if (cached && cached.raw === raw) return cached.preview;
  let preview = "自定义 JSON 出站";
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        preview =
          [
            parsed.type,
            parsed.server
              ? `${parsed.server}${parsed.server_port ? `:${parsed.server_port}` : ""}`
              : "",
          ]
            .filter(Boolean)
            .join(" · ") || "自定义 JSON 出站";
      }
    } catch {
      // Ignore parse error in preview text
    }
  }
  customPreviewCache.set(g, { raw, preview });
  return preview;
}

function groupPreview(g) {
  if (isSingboxCustom(g)) return customOutboundPreview(g);
  if (isSingboxDirect(g)) {
    return (
      [
        g.detour ? `detour: ${g.detour}` : "",
        g.domainResolver ? `dns: ${g.domainResolver}` : "",
        g.bindInterface ? `iface: ${g.bindInterface}` : "",
        g.networkStrategy || "",
      ]
        .filter(Boolean)
        .join(" · ") || "直连出站"
    );
  }
  if (isSingboxProtocol(g)) {
    return (
      [
        g.server ? `${g.server}${g.serverPort ? `:${g.serverPort}` : ""}` : "",
        g.detour ? `detour: ${g.detour}` : "",
        g.network || "",
      ]
        .filter(Boolean)
        .join(" · ") || `${g.type} 出站`
    );
  }
  const selectedSubs = Array.isArray(g.includeSubscriptions)
    ? g.includeSubscriptions
    : g.includeNodes
      ? [SUBSCRIPTION_ALL_ID]
      : [];
  let subLabel = "";
  if (selectedSubs.includes(SUBSCRIPTION_ALL_ID)) {
    subLabel = "全部节点";
  } else if (selectedSubs.length) {
    subLabel = selectedSubs
      .map((id) =>
        id === SUBSCRIPTION_MANUAL_ID
          ? "手动导入节点"
          : subNameMap.value.get(id) || "已删除订阅",
      )
      .join(", ");
  }
  const regexBits = [
    g.filter ? `/${g.filter}/` : "",
    g.excludeFilter ? `排除 /${g.excludeFilter}/` : "",
  ].filter(Boolean);
  if (subLabel && regexBits.length) {
    subLabel = `${subLabel} (${regexBits.join(" · ")})`;
  } else if (!subLabel && regexBits.length) {
    subLabel = regexBits.join(" · ");
  }
  return [subLabel, (g.members || []).join(", ")].filter(Boolean).join(" + ");
}

const groupAddPos = computed(() =>
  store.addPosition("groups", c.value.groups.length, 0),
);
const groupEntries = computed(() =>
  withAddRow(c.value.groups, groupAddPos.value, (g, idx) => g.id ?? idx).map(
    (entry) => {
      if (entry.isAdd) return entry;
      const typeBadge = groupTypeBadge(entry.item);
      return {
        ...entry,
        enabled: isEntryEnabled(c.value, "groups", entry.item, entry.idx),
        typeBadge,
        displayName: String(entry.item.name || "").trim() || typeBadge,
        preview: groupPreview(entry.item),
      };
    },
  ),
);

function onGroupTypeChange(g, nextType) {
  g.type = nextType;
  if (
    client.value === "singbox" &&
    nextType === "custom" &&
    !String(g.values || "").trim() &&
    g.nativeObject
  ) {
    g.values = JSON.stringify(g.nativeObject, null, 2);
  }
  store.save({ markCustom: true });
}
</script>

<template>
  <div class="space-y-4">
    <SectionHeader :title="client === 'singbox' ? '策略组与出站' : '策略组'">
      <template v-if="supportsOptionalSubNodes" #actions>
        <div
          class="flex items-center gap-2 rounded-md border border-line/70 bg-surface px-2.5 py-1 text-xs text-muted"
          title="开启时将订阅节点与手动节点一并内嵌；关闭时仅嵌入手动导入的单节点，订阅节点在 Shadowrocket 客户端自行添加"
        >
          <span class="select-none">{{ !c.excludeSubscriptionNodes ? "包含订阅节点" : "仅含手动节点" }}</span>
          <UiSwitch
            :model-value="!c.excludeSubscriptionNodes"
            label="包含订阅节点"
            @update:model-value="store.setExcludeSubscriptionNodes(!$event)"
          />
        </div>
      </template>
    </SectionHeader>

    <UiTabs
      v-if="supportsRemote"
      v-model="activeTab"
      aria-label="策略组配置"
      :tabs="[
        ['local', '策略组'],
        ['remote', '远程代理'],
      ]"
    >
      <template v-if="activeTab === 'remote'" #actions>
        <UiButton
          variant="soft-primary"
          size="sm"
          @click="store.openModal('source', '添加订阅')"
        >
          <UiIcon name="plus" :size="14" />
          <span>添加订阅</span>
        </UiButton>
      </template>
    </UiTabs>

    <Transition name="subgraft-tab" mode="out-in">
      <div v-if="supportsRemote && activeTab === 'remote'" key="remote">
        <RemoteSubscriptionsPanel />
      </div>

      <div v-else key="local" class="flex flex-col gap-2">
        <UiEntryList class="flex flex-col gap-2">
          <template v-for="entry in groupEntries" :key="entry.key">
            <UiAddRow
              v-if="entry.isAdd"
              sort-zone="groups"
              :add-index="groupAddPos"
              aria-label="添加策略组"
              @add="store.addGroup(groupAddPos)"
            />

            <UiEntryCard
              v-else
              kind="groups"
              :item-id="entry.item.id ?? entry.idx"
              :name="entry.displayName"
              :type-badge="entry.typeBadge"
              :preview="entry.preview"
              :disabled="!entry.enabled"
              sort-zone="groups"
              :sort-index="entry.idx"
            >
              <template #controls>
                <UiSwitch
                  :model-value="entry.enabled"
                  label="启用条目"
                  @update:model-value="store.toggleEntryEnabled('groups', entry.item, entry.idx, $event)"
                />
                <UiButton
                  variant="danger"
                  size="xs"
                  icon-only
                  title="删除"
                  aria-label="删除策略组"
                  @click="store.deleteGroup(entry.idx)"
                >
                  <UiIcon name="trash" :size="14" />
                </UiButton>
              </template>

              <!-- 50/50 split between name/tag and group/outbound type -->
              <div class="grid grid-cols-1 items-end gap-x-3 gap-y-2.5 sm:grid-cols-2">
                <UiField
                  :label="client === 'singbox' ? '出站标签 · tag' : '策略组名称'"
                  :model-value="entry.item.name"
                  @update:model-value="entry.item.name = $event"
                  @typing="store.saveTyping(`group-name:${entry.item.id}`, { markCustom: true })"
                  @commit="store.endEditGroup()"
                />
                <UiField
                  :label="client === 'singbox' ? '出站类型 · type' : '组类型'"
                  :model-value="entry.item.type"
                  :options="groupTypeOptions"
                  :dropdown="client === 'singbox'"
                  compact
                  @update:model-value="onGroupTypeChange(entry.item, $event)"
                />
              </div>

              <SingboxOutboundFields
                v-if="!isSingboxGroup(entry.item)"
                :item="entry.item"
                :index="entry.idx"
                :dns-server-options="dnsServerOptions"
              />
              <PolicyGroupFields
                v-else
                :item="entry.item"
                :index="entry.idx"
              />
            </UiEntryCard>
          </template>
        </UiEntryList>

        <NativeExtensionsPanel
          section-key="groups"
          :title="client === 'singbox' ? '策略组与出站' : '策略组'"
        />
      </div>
    </Transition>
  </div>
</template>

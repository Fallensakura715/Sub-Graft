<script setup>
import { computed } from "vue";
import { useStudio } from "@/stores";
import {
  SINGBOX_GROUP_TYPES,
  SINGBOX_OUTBOUND_TYPES,
  SUBSCRIPTION_ALL_ID,
  SUBSCRIPTION_MANUAL_ID,
  isEntryEnabled,
} from "@/shared/model.js";
import { withAddRow } from "@/utils/format-label.js";
import { isRemoteFragment } from "@/utils/remote.js";
import SectionHeader from "@/components/studio/SectionHeader.vue";
import UiTabs from "@/components/ui/UiTabs.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiField from "@/components/ui/UiField.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiDisclosure from "@/components/ui/UiDisclosure.vue";
import UiAddRow from "@/components/ui/UiAddRow.vue";
import CodeEditor from "@/components/studio/CodeEditor.vue";
import GroupSubscriptionsEditor from "@/components/studio/GroupSubscriptionsEditor.vue";
import PolicyMembersEditor from "@/components/studio/PolicyMembersEditor.vue";
import NativeExtensionsPanel from "@/components/studio/NativeExtensionsPanel.vue";

const store = useStudio();
const client = computed(() => store.state.project.client);
const c = computed(() => store.cfg.value);

const activeTab = computed({
  get: () => store.currentTab("groups", "local"),
  set: (v) => store.setTab("groups", v),
});

const isRemote = (item) => isRemoteFragment(item, "groups");
const isLocal = (item) => !isRemote(item);
const hasRemoteEntries = computed(() =>
  (c.value.nativeExtensionEntries?.groups || []).some(isRemote),
);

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

function isSingboxGroup(g) {
  return client.value !== "singbox" || SINGBOX_GROUP_TYPES.has(g.type);
}

function isSingboxDirect(g) {
  return client.value === "singbox" && g.type === "direct";
}

function isSingboxCustom(g) {
  return client.value === "singbox" && g.type === "custom";
}

function isSingboxProtocol(g) {
  return (
    client.value === "singbox" &&
    !SINGBOX_GROUP_TYPES.has(g.type) &&
    g.type !== "direct" &&
    g.type !== "custom"
  );
}

function needsUserPass(type) {
  return ["socks", "http", "naive", "ssh"].includes(type);
}

function needsUuid(type) {
  return ["vmess", "vless", "tuic"].includes(type);
}

function needsMethod(type) {
  return type === "shadowsocks";
}

function needsPasswordOnly(type) {
  return [
    "shadowsocks",
    "trojan",
    "hysteria2",
    "anytls",
    "shadowtls",
    "tuic",
  ].includes(type);
}

function needsNetwork(type) {
  return [
    "socks",
    "shadowsocks",
    "vmess",
    "trojan",
    "vless",
    "hysteria",
    "hysteria2",
    "tuic",
  ].includes(type);
}

function outboundDetourOptions(g, idx) {
  const selfKey = String(g.id ?? idx);
  const selfName = String(g.name || "").trim();
  const seen = new Set();
  const out = [];
  for (let i = 0; i < (c.value.groups || []).length; i++) {
    const item = c.value.groups[i];
    if (String(item.id ?? i) === selfKey) continue;
    const name = String(item.name || "").trim();
    if (name && name !== selfName && !seen.has(name)) {
      seen.add(name);
      out.push(name);
    }
  }
  const current = String(g.detour || "").trim();
  if (current && !seen.has(current)) out.unshift(current);
  return out;
}

function defaultMemberOptions(g) {
  const selfName = String(g.name || "").trim();
  const seen = new Set();
  const out = [];
  const push = (val) => {
    const name = String(val || "").trim();
    if (!name || name === "REJECT" || name === selfName || seen.has(name)) return;
    seen.add(name);
    out.push(name);
  };
  for (const m of g.members || []) push(m);
  for (const p of store.policies({ excludeReject: true })) push(p);
  const includesNodes = Array.isArray(g.includeSubscriptions)
    ? g.includeSubscriptions.length > 0
    : Boolean(g.includeNodes);
  if (includesNodes) {
    for (const n of c.value.nodes || []) push(n?.name || n?.tag);
  }
  if (g.defaultMember) push(g.defaultMember);
  return out;
}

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
  if (isSingboxCustom(g)) {
    return customOutboundPreview(g);
  }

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
    subLabel = "全部订阅";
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
    <SectionHeader :title="client === 'singbox' ? '策略组与出站' : '策略组'" />

    <UiTabs
      v-model="activeTab"
      aria-label="策略组配置"
      :tabs="[
        ['local', client === 'singbox' ? '策略组与出站' : '策略组'],
        ['remote', '远程代理'],
      ]"
    >
      <template v-if="activeTab === 'remote'" #actions>
        <UiButton
          variant="soft-primary"
          size="sm"
          @click="store.addNativeExtension('groups', '', '', undefined, true)"
        >
          <UiIcon name="plus" :size="14" />
          <span>添加</span>
        </UiButton>
      </template>
    </UiTabs>

    <Transition name="studio-tab" mode="out-in">
      <div v-if="activeTab === 'remote'" key="remote">
        <NativeExtensionsPanel
          section-key="groups"
          title="远程代理"
          :filter-fn="isRemote"
        />
        <Transition name="studio-fade">
          <div
            v-if="!hasRemoteEntries"
            class="studio-empty"
          >
            没有远程代理配置。点击右上角的「添加」录入原生配置片段。
          </div>
        </Transition>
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

              <!-- sing-box custom JSON outbound -->
              <template v-if="isSingboxCustom(entry.item)">
                <div class="space-y-1.5">
                  <span class="block text-sm font-medium text-ink">
                    自定义出站 JSON 对象
                  </span>
                  <CodeEditor
                    :model-value="entry.item.values || ''"
                    format="json"
                    scope="fragment"
                    section="groups"
                    :rows="6"
                    @update:model-value="entry.item.values = $event"
                    @typing="store.saveTyping(`group-val:${entry.item.id}`, { markCustom: true })"
                  />
                </div>
              </template>

              <!-- sing-box direct outbound with Dial Fields -->
              <template v-else-if="isSingboxDirect(entry.item)">
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <UiField
                    label="出站 · detour"
                    :model-value="entry.item.detour || ''"
                    :options="outboundDetourOptions(entry.item, entry.idx)"
                    dropdown
                    clearable
                    placeholder="不经代理直接拨号"
                    @update:model-value="entry.item.detour = $event"
                    @commit="store.save({ markCustom: true })"
                  />
                  <UiField
                    label="域名解析器 · domain_resolver"
                    :model-value="entry.item.domainResolver || ''"
                    :options="dnsServerOptions"
                    dropdown
                    clearable
                    placeholder="跟随路由默认"
                    @update:model-value="entry.item.domainResolver = $event"
                    @commit="store.save({ markCustom: true })"
                  />
                  <UiField
                    label="网络策略 · network_strategy"
                    :model-value="entry.item.networkStrategy || ''"
                    :options="['default', 'fallback', 'hybrid']"
                    dropdown
                    clearable
                    placeholder="默认 (default)"
                    @update:model-value="entry.item.networkStrategy = $event"
                    @commit="store.save({ markCustom: true })"
                  />
                  <UiField
                    label="绑定网卡 · bind_interface"
                    :model-value="entry.item.bindInterface"
                    placeholder="留空自动选择"
                    @update:model-value="entry.item.bindInterface = $event"
                    @typing="store.saveTyping(`group-bif:${entry.item.id}`, { markCustom: true })"
                    @commit="store.endEditGroup()"
                  />
                </div>

                <UiDisclosure
                  :disclosure-key="`group-dial-${entry.item.id}`"
                  title="更多拨号参数 · Dial Fields"
                >
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <UiField
                      label="IPv4 绑定地址 · inet4_bind_address"
                      :model-value="entry.item.inet4BindAddress"
                      placeholder="例如 192.168.1.2"
                      @update:model-value="entry.item.inet4BindAddress = $event"
                      @typing="store.saveTyping(`group-i4b:${entry.item.id}`, { markCustom: true })"
                      @commit="store.endEditGroup()"
                    />
                    <UiField
                      label="IPv6 绑定地址 · inet6_bind_address"
                      :model-value="entry.item.inet6BindAddress"
                      placeholder="例如 ::1"
                      @update:model-value="entry.item.inet6BindAddress = $event"
                      @typing="store.saveTyping(`group-i6b:${entry.item.id}`, { markCustom: true })"
                      @commit="store.endEditGroup()"
                    />
                    <UiField
                      label="连接超时 · connect_timeout"
                      :model-value="entry.item.connectTimeout"
                      placeholder="例如 5s"
                      @update:model-value="entry.item.connectTimeout = $event"
                      @typing="store.saveTyping(`group-ct:${entry.item.id}`, { markCustom: true })"
                      @commit="store.endEditGroup()"
                    />
                    <UiField
                      label="路由标记 · routing_mark"
                      :model-value="entry.item.routingMark"
                      placeholder="Linux 可选"
                      @update:model-value="entry.item.routingMark = $event"
                      @typing="store.saveTyping(`group-rm:${entry.item.id}`, { markCustom: true })"
                      @commit="store.endEditGroup()"
                    />
                    <UiField
                      label="保护路径 · protect_path"
                      :model-value="entry.item.protectPath"
                      placeholder="Android 可选"
                      @update:model-value="entry.item.protectPath = $event"
                      @typing="store.saveTyping(`group-pp:${entry.item.id}`, { markCustom: true })"
                      @commit="store.endEditGroup()"
                    />
                    <UiField
                      label="网络命名空间 · netns"
                      :model-value="entry.item.netns"
                      placeholder="Linux 可选"
                      @update:model-value="entry.item.netns = $event"
                      @typing="store.saveTyping(`group-ns:${entry.item.id}`, { markCustom: true })"
                      @commit="store.endEditGroup()"
                    />
                    <UiField
                      label="TCP 保活初始间隔 · tcp_keep_alive"
                      :model-value="entry.item.tcpKeepAlive"
                      placeholder="例如 5m"
                      @update:model-value="entry.item.tcpKeepAlive = $event"
                      @typing="store.saveTyping(`group-tka:${entry.item.id}`, { markCustom: true })"
                      @commit="store.endEditGroup()"
                    />
                    <UiField
                      label="TCP 保活探测间隔 · tcp_keep_alive_interval"
                      :model-value="entry.item.tcpKeepAliveInterval"
                      placeholder="例如 75s"
                      @update:model-value="entry.item.tcpKeepAliveInterval = $event"
                      @typing="store.saveTyping(`group-tkai:${entry.item.id}`, { markCustom: true })"
                      @commit="store.endEditGroup()"
                    />
                    <UiField
                      label="首选网络类型 · network_type"
                      :model-value="entry.item.networkType"
                      placeholder="例如 wifi, cellular"
                      @update:model-value="entry.item.networkType = $event"
                      @typing="store.saveTyping(`group-nt:${entry.item.id}`, { markCustom: true })"
                      @commit="store.endEditGroup()"
                    />
                    <UiField
                      label="回退网络类型 · fallback_network_type"
                      :model-value="entry.item.fallbackNetworkType"
                      placeholder="例如 ethernet, other"
                      @update:model-value="entry.item.fallbackNetworkType = $event"
                      @typing="store.saveTyping(`group-fnt:${entry.item.id}`, { markCustom: true })"
                      @commit="store.endEditGroup()"
                    />
                    <UiField
                      label="回退延迟 · fallback_delay"
                      :model-value="entry.item.fallbackDelay"
                      inline
                      wide
                      narrow
                      placeholder="例如 300ms"
                      @update:model-value="entry.item.fallbackDelay = $event"
                      @typing="store.saveTyping(`group-fd:${entry.item.id}`, { markCustom: true })"
                      @commit="store.endEditGroup()"
                    />
                  </div>
                  <UiToggleRow
                    label="TCP Fast Open · tcp_fast_open"
                    :model-value="Boolean(entry.item.tcpFastOpen)"
                    @update:model-value="entry.item.tcpFastOpen = $event; store.save({ markCustom: true })"
                  />
                  <UiToggleRow
                    label="TCP MultiPath · tcp_multi_path"
                    :model-value="Boolean(entry.item.tcpMultiPath)"
                    @update:model-value="entry.item.tcpMultiPath = $event; store.save({ markCustom: true })"
                  />
                  <UiToggleRow
                    label="UDP 分片 · udp_fragment"
                    :model-value="Boolean(entry.item.udpFragment)"
                    @update:model-value="entry.item.udpFragment = $event; store.save({ markCustom: true })"
                  />
                  <UiToggleRow
                    label="复用地址 · reuse_addr"
                    :model-value="Boolean(entry.item.reuseAddr)"
                    @update:model-value="entry.item.reuseAddr = $event; store.save({ markCustom: true })"
                  />
                  <UiToggleRow
                    label="无端口绑定 · bind_address_no_port"
                    :model-value="Boolean(entry.item.bindAddressNoPort)"
                    @update:model-value="entry.item.bindAddressNoPort = $event; store.save({ markCustom: true })"
                  />
                  <UiToggleRow
                    label="禁用 TCP Keep-Alive · disable_tcp_keep_alive"
                    :model-value="Boolean(entry.item.disableTcpKeepAlive)"
                    @update:model-value="entry.item.disableTcpKeepAlive = $event; store.save({ markCustom: true })"
                  />
                </UiDisclosure>
              </template>

              <!-- sing-box protocol outbounds -->
              <template v-else-if="isSingboxProtocol(entry.item)">
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <UiField
                    label="服务器地址 · server"
                    :model-value="entry.item.server"
                    placeholder="例如 example.com"
                    @update:model-value="entry.item.server = $event"
                    @typing="store.saveTyping(`group-srv:${entry.item.id}`, { markCustom: true })"
                    @commit="store.endEditGroup()"
                  />
                  <UiField
                    label="端口 · server_port"
                    :model-value="entry.item.serverPort"
                    type="number"
                    placeholder="443"
                    @update:model-value="entry.item.serverPort = $event"
                    @typing="store.saveTyping(`group-sp:${entry.item.id}`, { markCustom: true })"
                    @commit="store.endEditGroup()"
                  />
                  <UiField
                    v-if="needsMethod(entry.item.type)"
                    label="加密方式 · method"
                    :model-value="entry.item.method"
                    placeholder="例如 2022-blake3-aes-128-gcm"
                    @update:model-value="entry.item.method = $event"
                    @typing="store.saveTyping(`group-mth:${entry.item.id}`, { markCustom: true })"
                    @commit="store.endEditGroup()"
                  />
                  <UiField
                    v-if="needsUuid(entry.item.type)"
                    label="UUID · uuid"
                    :model-value="entry.item.uuid"
                    sensitive
                    placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                    @update:model-value="entry.item.uuid = $event"
                    @typing="store.saveTyping(`group-uuid:${entry.item.id}`, { markCustom: true })"
                    @commit="store.endEditGroup()"
                  />
                  <template v-if="needsUserPass(entry.item.type)">
                    <UiField
                      label="用户名 · username"
                      :model-value="entry.item.username"
                      sensitive
                      placeholder="可选"
                      @update:model-value="entry.item.username = $event"
                      @typing="store.saveTyping(`group-usr:${entry.item.id}`, { markCustom: true })"
                      @commit="store.endEditGroup()"
                    />
                    <UiField
                      label="密码 · password"
                      :model-value="entry.item.password"
                      type="password"
                      sensitive
                      placeholder="可选"
                      @update:model-value="entry.item.password = $event"
                      @typing="store.saveTyping(`group-pw:${entry.item.id}`, { markCustom: true })"
                      @commit="store.endEditGroup()"
                    />
                  </template>
                  <UiField
                    v-else-if="needsPasswordOnly(entry.item.type)"
                    label="密码 · password"
                    :model-value="entry.item.password"
                    type="password"
                    sensitive
                    placeholder="填写连接密码"
                    @update:model-value="entry.item.password = $event"
                    @typing="store.saveTyping(`group-pw:${entry.item.id}`, { markCustom: true })"
                    @commit="store.endEditGroup()"
                  />
                  <UiField
                    v-if="needsNetwork(entry.item.type)"
                    label="传输网络 · network"
                    :model-value="entry.item.network || ''"
                    :options="['tcp', 'udp']"
                    dropdown
                    clearable
                    placeholder="默认 (tcp & udp)"
                    @update:model-value="entry.item.network = $event"
                    @commit="store.save({ markCustom: true })"
                  />
                </div>

                <UiDisclosure
                  :disclosure-key="`group-proto-${entry.item.id}`"
                  title="拨号与高级 JSON 参数"
                >
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <UiField
                      label="出站 · detour"
                      :model-value="entry.item.detour || ''"
                      :options="outboundDetourOptions(entry.item, entry.idx)"
                      dropdown
                      clearable
                      placeholder="不经代理直接拨号"
                      @update:model-value="entry.item.detour = $event"
                      @commit="store.save({ markCustom: true })"
                    />
                    <UiField
                      label="域名解析器 · domain_resolver"
                      :model-value="entry.item.domainResolver || ''"
                      :options="dnsServerOptions"
                      dropdown
                      clearable
                      placeholder="跟随路由默认"
                      @update:model-value="entry.item.domainResolver = $event"
                      @commit="store.save({ markCustom: true })"
                    />
                    <UiField
                      label="网络策略 · network_strategy"
                      :model-value="entry.item.networkStrategy || ''"
                      :options="['default', 'fallback', 'hybrid']"
                      dropdown
                      clearable
                      placeholder="默认 (default)"
                      @update:model-value="entry.item.networkStrategy = $event"
                      @commit="store.save({ markCustom: true })"
                    />
                    <UiField
                      label="连接超时 · connect_timeout"
                      :model-value="entry.item.connectTimeout"
                      placeholder="例如 5s"
                      @update:model-value="entry.item.connectTimeout = $event"
                      @typing="store.saveTyping(`group-ct:${entry.item.id}`, { markCustom: true })"
                      @commit="store.endEditGroup()"
                    />
                  </div>
                  <UiToggleRow
                    label="TCP Fast Open · tcp_fast_open"
                    :model-value="Boolean(entry.item.tcpFastOpen)"
                    @update:model-value="entry.item.tcpFastOpen = $event; store.save({ markCustom: true })"
                  />
                  <UiToggleRow
                    label="UDP 分片 · udp_fragment"
                    :model-value="Boolean(entry.item.udpFragment)"
                    @update:model-value="entry.item.udpFragment = $event; store.save({ markCustom: true })"
                  />
                  <div class="space-y-1.5 pt-1">
                    <span class="block text-sm font-medium text-ink">
                      附加协议 JSON 字段（合并到当前出站对象）
                    </span>
                    <CodeEditor
                      :model-value="entry.item.values || ''"
                      format="json"
                      scope="fragment"
                      section="groups"
                      :rows="4"
                      @update:model-value="entry.item.values = $event"
                      @typing="store.saveTyping(`group-extra:${entry.item.id}`, { markCustom: true })"
                    />
                  </div>
                </UiDisclosure>
              </template>

              <!-- Policy group (selector / url-test / Mihomo / iOS) -->
              <template v-else-if="isSingboxGroup(entry.item)">
                <!-- Subscription node sources + regex filters -->
                <GroupSubscriptionsEditor :group="entry.item" :group-index="entry.idx" />

                <!-- Draggable member tags + searchable picker + text mode toggle -->
                <PolicyMembersEditor :group="entry.item" :group-index="entry.idx" />

                <div v-if="entry.item.type !== 'select'" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <UiField
                    v-if="client !== 'quantumultx'"
                    label="测速 URL"
                    :model-value="entry.item.url"
                    @update:model-value="entry.item.url = $event"
                    @typing="store.saveTyping(`group-url:${entry.item.id}`, { markCustom: true })"
                    @commit="store.endEditGroup()"
                  />
                  <UiField
                    :label="client === 'singbox' ? '测速间隔（秒或时长）' : '测速间隔（秒）'"
                    :model-value="entry.item.interval"
                    :type="client === 'singbox' ? 'text' : 'number'"
                    :narrow="client === 'quantumultx'"
                    :placeholder="client === 'singbox' ? '300 或 3m' : '300'"
                    @update:model-value="entry.item.interval = $event"
                    @typing="store.saveTyping(`group-int:${entry.item.id}`, { markCustom: true })"
                    @commit="store.endEditGroup()"
                  />
                </div>

                <!-- Mihomo extras -->
                <template v-if="client === 'mihomo'">
                  <UiField
                    v-if="entry.item.type === 'load-balance'"
                    label="负载均衡策略 · strategy"
                    :model-value="entry.item.strategy || 'consistent-hashing'"
                    :options="['consistent-hashing', 'round-robin', 'sticky-sessions']"
                    inline
                    compact
                    @update:model-value="entry.item.strategy = $event"
                    @commit="store.save({ markCustom: true })"
                  />
                  <UiDisclosure :disclosure-key="`group-more-${entry.item.id}`" title="更多策略组参数">
                    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <UiField
                        v-if="entry.item.type === 'url-test'"
                        label="延迟容差（ms）· tolerance"
                        :model-value="entry.item.tolerance"
                        type="number"
                        placeholder="150"
                        @update:model-value="entry.item.tolerance = $event"
                        @typing="store.saveTyping(`group-tol:${entry.item.id}`, { markCustom: true })"
                        @commit="store.endEditGroup()"
                      />
                      <UiField
                        v-if="entry.item.type !== 'select'"
                        label="测速超时（ms）· timeout"
                        :model-value="entry.item.timeout"
                        type="number"
                        placeholder="5000"
                        @update:model-value="entry.item.timeout = $event"
                        @typing="store.saveTyping(`group-to:${entry.item.id}`, { markCustom: true })"
                        @commit="store.endEditGroup()"
                      />
                      <UiField
                        label="引用远程代理集 · use（每行一个）"
                        :model-value="entry.item.use"
                        area
                        auto-grow
                        :rows="2"
                        wide
                        placeholder="填写 proxy-providers 名称"
                        @update:model-value="entry.item.use = $event"
                        @typing="store.saveTyping(`group-use:${entry.item.id}`, { markCustom: true })"
                        @commit="store.endEditGroup()"
                      />
                    </div>
                    <UiToggleRow
                      v-if="entry.item.type !== 'select'"
                      label="惰性测速 · lazy"
                      :model-value="entry.item.lazy !== false"
                      @update:model-value="entry.item.lazy = $event; store.save({ markCustom: true })"
                    />
                    <UiToggleRow
                      label="面板隐藏 · hidden"
                      :model-value="Boolean(entry.item.hidden)"
                      @update:model-value="entry.item.hidden = $event; store.save({ markCustom: true })"
                    />
                    <UiToggleRow
                      label="禁用 UDP · disable-udp"
                      :model-value="Boolean(entry.item.disableUdp)"
                      @update:model-value="entry.item.disableUdp = $event; store.save({ markCustom: true })"
                    />
                  </UiDisclosure>
                </template>

                <!-- sing-box selector / urltest extras -->
                <UiDisclosure
                  v-else-if="client === 'singbox'"
                  :disclosure-key="`group-more-${entry.item.id}`"
                  title="更多出站组参数"
                >
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <UiField
                      v-if="entry.item.type === 'select'"
                      label="默认选中成员 · default"
                      :model-value="entry.item.defaultMember || ''"
                      :options="defaultMemberOptions(entry.item)"
                      dropdown
                      clearable
                      inline
                      wide
                      placeholder="默认首个成员"
                      @update:model-value="entry.item.defaultMember = $event"
                      @commit="store.save({ markCustom: true })"
                    />
                    <template v-else>
                      <UiField
                        label="延迟容差（ms）· tolerance"
                        :model-value="entry.item.tolerance"
                        type="number"
                        placeholder="50"
                        @update:model-value="entry.item.tolerance = $event"
                        @typing="store.saveTyping(`group-tol:${entry.item.id}`, { markCustom: true })"
                        @commit="store.endEditGroup()"
                      />
                      <UiField
                        label="空闲超时 · idle_timeout"
                        :model-value="entry.item.idleTimeout"
                        placeholder="30m"
                        @update:model-value="entry.item.idleTimeout = $event"
                        @typing="store.saveTyping(`group-idle:${entry.item.id}`, { markCustom: true })"
                        @commit="store.endEditGroup()"
                      />
                    </template>
                  </div>
                  <UiToggleRow
                    label="切换时断开已有连接 · interrupt_exist_connections"
                    :model-value="Boolean(entry.item.interruptExistConnections)"
                    @update:model-value="entry.item.interruptExistConnections = $event; store.save({ markCustom: true })"
                  />
                </UiDisclosure>

                <!-- iOS url-test tolerance -->
                <UiField
                  v-else-if="['loon', 'shadowrocket', 'quantumultx'].includes(client) && entry.item.type === 'url-test'"
                  label="延迟容差（ms）· tolerance"
                  :model-value="entry.item.tolerance"
                  type="number"
                  inline
                  wide
                  narrow
                  placeholder="100"
                  @update:model-value="entry.item.tolerance = $event"
                  @typing="store.saveTyping(`group-tol:${entry.item.id}`, { markCustom: true })"
                  @commit="store.endEditGroup()"
                />
              </template>
            </UiEntryCard>
          </template>
        </UiEntryList>

        <NativeExtensionsPanel
          section-key="groups"
          title="策略组与出站"
          :filter-fn="isLocal"
          embedded
        />
      </div>
    </Transition>
  </div>
</template>

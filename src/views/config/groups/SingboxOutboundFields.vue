<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import UiField from "@/components/ui/UiField.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiDisclosure from "@/components/ui/UiDisclosure.vue";
import CodeEditor from "@/components/subgraft/CodeEditor.vue";

const props = defineProps({
  item: { type: Object, required: true },
  index: { type: Number, required: true },
  dnsServerOptions: { type: Array, default: () => [] },
});

const store = useSubGraft();
const c = computed(() => store.cfg.value);

const isCustom = computed(() => props.item.type === "custom");
const isDirect = computed(() => props.item.type === "direct");
const needsServer = computed(
  () => !["tor", "bridge", "tailcat"].includes(props.item.type),
);

const needsUserPass = computed(() =>
  ["socks", "http", "naive", "ssh"].includes(props.item.type),
);
const needsUuid = computed(() =>
  ["vmess", "vless", "tuic"].includes(props.item.type),
);
const needsMethod = computed(() => props.item.type === "shadowsocks");
const needsPasswordOnly = computed(() =>
  ["shadowsocks", "trojan", "hysteria2", "anytls", "shadowtls", "tuic"].includes(
    props.item.type,
  ),
);
const needsNetwork = computed(() =>
  [
    "socks",
    "shadowsocks",
    "vmess",
    "trojan",
    "vless",
    "hysteria",
    "hysteria2",
    "tuic",
  ].includes(props.item.type),
);

const detourOptions = computed(() => {
  const selfKey = String(props.item.id ?? props.index);
  const selfName = String(props.item.name || "").trim();
  const seen = new Set();
  const out = [];
  for (let i = 0; i < (c.value.groups || []).length; i++) {
    const group = c.value.groups[i];
    if (String(group.id ?? i) === selfKey) continue;
    const name = String(group.name || "").trim();
    if (name && name !== selfName && !seen.has(name)) {
      seen.add(name);
      out.push(name);
    }
  }
  const current = String(props.item.detour || "").trim();
  if (current && !seen.has(current)) out.unshift(current);
  return out;
});
</script>

<template>
  <!-- sing-box custom JSON outbound -->
  <div v-if="isCustom" class="space-y-1.5">
    <span class="block text-sm font-medium text-ink">
      自定义出站 JSON 对象
    </span>
    <CodeEditor
      :model-value="item.values || ''"
      format="json"
      scope="outbound"
      section="groups"
      :rows="6"
      @update:model-value="item.values = $event"
      @typing="store.saveTyping(`group-val:${item.id}`, { markCustom: true })"
    />
  </div>

  <!-- sing-box direct outbound with Dial Fields -->
  <template v-else-if="isDirect">
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <UiField
        label="出站 · detour"
        :model-value="item.detour || ''"
        :options="detourOptions"
        dropdown
        clearable
        placeholder="不经代理直接拨号"
        @update:model-value="item.detour = $event"
        @commit="store.save({ markCustom: true })"
      />
      <UiField
        label="域名解析器 · domain_resolver"
        :model-value="item.domainResolver || ''"
        :options="dnsServerOptions"
        dropdown
        clearable
        placeholder="跟随路由默认"
        @update:model-value="item.domainResolver = $event"
        @commit="store.save({ markCustom: true })"
      />
      <UiField
        label="网络策略 · network_strategy"
        :model-value="item.networkStrategy || ''"
        :options="['default', 'fallback', 'hybrid']"
        dropdown
        clearable
        placeholder="默认 (default)"
        @update:model-value="item.networkStrategy = $event"
        @commit="store.save({ markCustom: true })"
      />
      <UiField
        label="绑定网卡 · bind_interface"
        :model-value="item.bindInterface"
        placeholder="留空自动选择"
        @update:model-value="item.bindInterface = $event"
        @typing="store.saveTyping(`group-bif:${item.id}`, { markCustom: true })"
        @commit="store.endEditGroup()"
      />
    </div>

    <UiDisclosure
      :disclosure-key="`group-dial-${item.id}`"
      title="更多拨号参数 · Dial Fields"
    >
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField
          label="IPv4 绑定地址 · inet4_bind_address"
          :model-value="item.inet4BindAddress"
          placeholder="例如 192.168.1.2"
          @update:model-value="item.inet4BindAddress = $event"
          @typing="store.saveTyping(`group-i4b:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="IPv6 绑定地址 · inet6_bind_address"
          :model-value="item.inet6BindAddress"
          placeholder="例如 ::1"
          @update:model-value="item.inet6BindAddress = $event"
          @typing="store.saveTyping(`group-i6b:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="连接超时 · connect_timeout"
          :model-value="item.connectTimeout"
          placeholder="例如 5s"
          @update:model-value="item.connectTimeout = $event"
          @typing="store.saveTyping(`group-ct:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="路由标记 · routing_mark"
          :model-value="item.routingMark"
          placeholder="Linux 可选"
          @update:model-value="item.routingMark = $event"
          @typing="store.saveTyping(`group-rm:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="保护路径 · protect_path"
          :model-value="item.protectPath"
          placeholder="Android 可选"
          @update:model-value="item.protectPath = $event"
          @typing="store.saveTyping(`group-pp:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="网络命名空间 · netns"
          :model-value="item.netns"
          placeholder="Linux 可选"
          @update:model-value="item.netns = $event"
          @typing="store.saveTyping(`group-ns:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="TCP 保活初始间隔 · tcp_keep_alive"
          :model-value="item.tcpKeepAlive"
          placeholder="例如 5m"
          @update:model-value="item.tcpKeepAlive = $event"
          @typing="store.saveTyping(`group-tka:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="TCP 保活探测间隔 · tcp_keep_alive_interval"
          :model-value="item.tcpKeepAliveInterval"
          placeholder="例如 75s"
          @update:model-value="item.tcpKeepAliveInterval = $event"
          @typing="store.saveTyping(`group-tkai:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="首选网络类型 · network_type"
          :model-value="item.networkType"
          placeholder="例如 wifi, cellular"
          @update:model-value="item.networkType = $event"
          @typing="store.saveTyping(`group-nt:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="回退网络类型 · fallback_network_type"
          :model-value="item.fallbackNetworkType"
          placeholder="例如 ethernet, other"
          @update:model-value="item.fallbackNetworkType = $event"
          @typing="store.saveTyping(`group-fnt:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="回退延迟 · fallback_delay"
          :model-value="item.fallbackDelay"
          inline
          wide
          narrow
          placeholder="例如 300ms"
          @update:model-value="item.fallbackDelay = $event"
          @typing="store.saveTyping(`group-fd:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </div>
      <UiToggleRow
        label="TCP Fast Open · tcp_fast_open"
        :model-value="Boolean(item.tcpFastOpen)"
        @update:model-value="item.tcpFastOpen = $event; store.save({ markCustom: true })"
      />
      <UiToggleRow
        label="TCP MultiPath · tcp_multi_path"
        :model-value="Boolean(item.tcpMultiPath)"
        @update:model-value="item.tcpMultiPath = $event; store.save({ markCustom: true })"
      />
      <UiToggleRow
        label="UDP 分片 · udp_fragment"
        :model-value="Boolean(item.udpFragment)"
        @update:model-value="item.udpFragment = $event; store.save({ markCustom: true })"
      />
      <UiToggleRow
        label="复用地址 · reuse_addr"
        :model-value="Boolean(item.reuseAddr)"
        @update:model-value="item.reuseAddr = $event; store.save({ markCustom: true })"
      />
      <UiToggleRow
        label="无端口绑定 · bind_address_no_port"
        :model-value="Boolean(item.bindAddressNoPort)"
        @update:model-value="item.bindAddressNoPort = $event; store.save({ markCustom: true })"
      />
      <UiToggleRow
        label="禁用 TCP Keep-Alive · disable_tcp_keep_alive"
        :model-value="Boolean(item.disableTcpKeepAlive)"
        @update:model-value="item.disableTcpKeepAlive = $event; store.save({ markCustom: true })"
      />
    </UiDisclosure>
  </template>

  <!-- sing-box protocol outbounds -->
  <template v-else>
    <div
      v-if="needsServer || needsMethod || needsUuid || needsUserPass || needsPasswordOnly || needsNetwork"
      class="grid grid-cols-1 gap-3 sm:grid-cols-2"
    >
      <template v-if="needsServer">
        <UiField
          label="服务器地址 · server"
          :model-value="item.server"
          placeholder="例如 example.com"
          @update:model-value="item.server = $event"
          @typing="store.saveTyping(`group-srv:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="端口 · server_port"
          :model-value="item.serverPort"
          type="number"
          placeholder="443"
          @update:model-value="item.serverPort = $event"
          @typing="store.saveTyping(`group-sp:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </template>
      <UiField
        v-if="needsMethod"
        label="加密方式 · method"
        :model-value="item.method"
        placeholder="例如 2022-blake3-aes-128-gcm"
        @update:model-value="item.method = $event"
        @typing="store.saveTyping(`group-mth:${item.id}`, { markCustom: true })"
        @commit="store.endEditGroup()"
      />
      <UiField
        v-if="needsUuid"
        label="UUID · uuid"
        :model-value="item.uuid"
        sensitive
        placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
        @update:model-value="item.uuid = $event"
        @typing="store.saveTyping(`group-uuid:${item.id}`, { markCustom: true })"
        @commit="store.endEditGroup()"
      />
      <template v-if="needsUserPass">
        <UiField
          :label="item.type === 'ssh' ? '用户名 · user' : '用户名 · username'"
          :model-value="item.username"
          sensitive
          placeholder="可选"
          @update:model-value="item.username = $event"
          @typing="store.saveTyping(`group-usr:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
        <UiField
          label="密码 · password"
          :model-value="item.password"
          type="password"
          sensitive
          placeholder="可选"
          @update:model-value="item.password = $event"
          @typing="store.saveTyping(`group-pw:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </template>
      <UiField
        v-else-if="needsPasswordOnly"
        label="密码 · password"
        :model-value="item.password"
        type="password"
        sensitive
        placeholder="填写连接密码"
        @update:model-value="item.password = $event"
        @typing="store.saveTyping(`group-pw:${item.id}`, { markCustom: true })"
        @commit="store.endEditGroup()"
      />
      <UiField
        v-if="needsNetwork"
        label="传输网络 · network"
        :model-value="item.network || ''"
        :options="['tcp', 'udp']"
        dropdown
        clearable
        placeholder="默认 (tcp & udp)"
        @update:model-value="item.network = $event"
        @commit="store.save({ markCustom: true })"
      />
    </div>

    <UiDisclosure
      :disclosure-key="`group-proto-${item.id}`"
      title="拨号与高级 JSON 参数"
    >
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField
          label="出站 · detour"
          :model-value="item.detour || ''"
          :options="detourOptions"
          dropdown
          clearable
          placeholder="不经代理直接拨号"
          @update:model-value="item.detour = $event"
          @commit="store.save({ markCustom: true })"
        />
        <UiField
          label="域名解析器 · domain_resolver"
          :model-value="item.domainResolver || ''"
          :options="dnsServerOptions"
          dropdown
          clearable
          placeholder="跟随路由默认"
          @update:model-value="item.domainResolver = $event"
          @commit="store.save({ markCustom: true })"
        />
        <UiField
          label="网络策略 · network_strategy"
          :model-value="item.networkStrategy || ''"
          :options="['default', 'fallback', 'hybrid']"
          dropdown
          clearable
          placeholder="默认 (default)"
          @update:model-value="item.networkStrategy = $event"
          @commit="store.save({ markCustom: true })"
        />
        <UiField
          label="连接超时 · connect_timeout"
          :model-value="item.connectTimeout"
          placeholder="例如 5s"
          @update:model-value="item.connectTimeout = $event"
          @typing="store.saveTyping(`group-ct:${item.id}`, { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </div>
      <UiToggleRow
        label="TCP Fast Open · tcp_fast_open"
        :model-value="Boolean(item.tcpFastOpen)"
        @update:model-value="item.tcpFastOpen = $event; store.save({ markCustom: true })"
      />
      <UiToggleRow
        label="UDP 分片 · udp_fragment"
        :model-value="Boolean(item.udpFragment)"
        @update:model-value="item.udpFragment = $event; store.save({ markCustom: true })"
      />
      <div class="space-y-1.5 pt-1">
        <span class="block text-sm font-medium text-ink">
          附加协议 JSON 字段（合并到当前出站对象）
        </span>
        <CodeEditor
          :model-value="item.values || ''"
          format="json"
          scope="outbound"
          section="groups"
          :rows="4"
          @update:model-value="item.values = $event"
          @typing="store.saveTyping(`group-extra:${item.id}`, { markCustom: true })"
        />
      </div>
    </UiDisclosure>
  </template>
</template>

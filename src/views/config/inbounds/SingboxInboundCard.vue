<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { isEntryEnabled } from "@/shared/model.js";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiField from "@/components/ui/UiField.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiDisclosure from "@/components/ui/UiDisclosure.vue";

const LABELS = {
  mixed: "Mixed 入站",
  tun: "TUN 虚拟网卡",
  socks: "SOCKS5 入站",
  http: "HTTP 入站",
  direct: "Direct 端口转发",
  redirect: "Redirect 透明代理",
  tproxy: "TProxy 透明代理",
};

const LISTEN_INBOUND_TYPES = new Set([
  "mixed",
  "socks",
  "http",
  "direct",
  "redirect",
  "tproxy",
]);

const props = defineProps({
  item: { type: Object, required: true },
  index: { type: Number, required: true },
});

const emit = defineEmits(["set-field", "toggle", "delete"]);

const store = useSubGraft();
const c = computed(() => store.cfg.value);

const enabled = computed(() =>
  isEntryEnabled(c.value, "inbounds", props.item, props.index),
);

const preview = computed(() => {
  const endpoint =
    props.item.type === "tun"
      ? props.item.device || "自动设备"
      : `${props.item.listen || "127.0.0.1"}:${props.item.port ?? ""}`;
  return `${endpoint}${enabled.value ? "" : " · 未启用"}`;
});

function setField(key, value) {
  emit("set-field", key, value);
}
</script>

<template>
  <UiEntryCard
    kind="inbounds"
    :item-id="item.id ?? index"
    :name="String(item.tag || '').trim() || LABELS[item.type] || item.type"
    :type-badge="item.type"
    :preview="preview"
    :disabled="!enabled"
    sort-zone="inbounds"
    :sort-index="index"
  >
    <template #controls>
      <UiSwitch
        :model-value="enabled"
        label="启用入站"
        @update:model-value="emit('toggle', $event)"
      />
      <UiButton
        variant="danger"
        size="xs"
        icon-only
        title="删除"
        aria-label="删除入站"
        @click="emit('delete')"
      >
        <UiIcon name="trash" :size="14" />
      </UiButton>
    </template>

    <!-- TUN -->
    <template v-if="item.type === 'tun'">
      <p class="text-xs text-muted">运行客户端时需要相应的系统网络权限。</p>
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField label="标签 · tag" :model-value="item.tag" placeholder="tun-in" @update:model-value="setField('tag', $event)" @typing="store.saveTyping(`sbi-tag:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField label="设备名称 · interface_name" :model-value="item.device" placeholder="留空自动选择" @update:model-value="setField('device', $event)" @typing="store.saveTyping(`sbi-dev:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField label="MTU" :model-value="item.mtu ?? 1500" type="number" placeholder="1500" @update:model-value="setField('mtu', $event)" @typing="store.saveTyping(`sbi-mtu:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField label="DNS 地址 · dns_address（可选）" :model-value="item.dnsAddress" placeholder="留空自动推断" @update:model-value="setField('dnsAddress', $event)" @typing="store.saveTyping(`sbi-da:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField label="网卡地址 · address（每行一个）" :model-value="item.address" area auto-grow wide placeholder="172.19.0.1/30" @update:model-value="setField('address', $event)" @typing="store.saveTyping(`sbi-addr:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField
          label="DNS 模式 · dns_mode"
          :model-value="item.dnsMode || 'hijack'"
          :options="['hijack', 'native', 'disabled']"
          inline
          compact
          @update:model-value="setField('dnsMode', $event)"
          @commit="store.save({ markCustom: true })"
        />
      </div>
      <UiToggleRow label="自动路由 · auto_route" :model-value="item.autoRoute !== false" @update:model-value="setField('autoRoute', $event); store.save({ markCustom: true })" />
      <UiToggleRow label="严格路由 · strict_route" :model-value="Boolean(item.strictRoute)" @update:model-value="setField('strictRoute', $event); store.save({ markCustom: true })" />
      <UiDisclosure :disclosure-key="`singbox-tun-more-${item.id ?? index}`" title="更多 TUN 路由与性能参数">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiField label="排除路由网段 · route_exclude_address" :model-value="item.routeExclude" area :rows="2" placeholder="192.168.0.0/16" @update:model-value="setField('routeExclude', $event)" @typing="store.saveTyping(`sbi-re:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="仅代理路由网段 · route_address" :model-value="item.routeAddress" area :rows="2" placeholder="留空代理全部" @update:model-value="setField('routeAddress', $event)" @typing="store.saveTyping(`sbi-ra:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
          <UiField label="UDP 超时 · udp_timeout" :model-value="item.udpTimeout" inline wide narrow placeholder="5m" @update:model-value="setField('udpTimeout', $event)" @typing="store.saveTyping(`sbi-ut:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
        </div>
        <UiToggleRow label="自动重定向 · auto_redirect" :model-value="Boolean(item.autoRedirect)" @update:model-value="setField('autoRedirect', $event); store.save({ markCustom: true })" />
        <UiToggleRow label="UDP 映射 · udp_mapping" :model-value="Boolean(item.udpMapping)" @update:model-value="setField('udpMapping', $event); store.save({ markCustom: true })" />
      </UiDisclosure>
      <p class="rounded-md bg-canvas px-3 py-1.5 text-xs text-muted">
        sing-box 1.15 不使用 TUN stack 字段；网卡地址通过 address 配置。
      </p>
    </template>

    <!-- Mixed / SOCKS / HTTP -->
    <template v-else-if="['mixed', 'socks', 'http'].includes(item.type)">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField label="标签 · tag" :model-value="item.tag" placeholder="mixed-in" @update:model-value="setField('tag', $event)" @typing="store.saveTyping(`sbi-tag:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField label="监听地址 · listen" :model-value="item.listen" placeholder="127.0.0.1" @update:model-value="setField('listen', $event)" @typing="store.saveTyping(`sbi-lis:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField label="端口 · listen_port" :model-value="item.port" type="number" placeholder="7890" @update:model-value="setField('port', $event)" @typing="store.saveTyping(`sbi-port:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField label="认证用户名（可选）" :model-value="item.username" sensitive @update:model-value="setField('username', $event)" @typing="store.saveTyping(`sbi-u:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField label="认证密码" :model-value="item.password" type="password" sensitive @update:model-value="setField('password', $event)" @typing="store.saveTyping(`sbi-pw:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
      </div>
    </template>

    <!-- Direct -->
    <template v-else-if="item.type === 'direct'">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField label="标签 · tag" :model-value="item.tag" placeholder="direct-in" @update:model-value="setField('tag', $event)" @typing="store.saveTyping(`sbi-tag:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField label="监听地址 · listen" :model-value="item.listen" placeholder="127.0.0.1" @update:model-value="setField('listen', $event)" @typing="store.saveTyping(`sbi-lis:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField label="端口 · listen_port" :model-value="item.port" type="number" @update:model-value="setField('port', $event)" @typing="store.saveTyping(`sbi-port:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField label="传输网络 · network" :model-value="item.network || ''" :options="['tcp,udp', 'tcp', 'udp']" omit-value="tcp,udp" inline compact @update:model-value="setField('network', $event)" @commit="store.save({ markCustom: true })" />
        <UiField label="目标覆盖地址 · override_address" :model-value="item.overrideAddress" placeholder="例如 1.1.1.1（可选）" @update:model-value="setField('overrideAddress', $event)" @typing="store.saveTyping(`sbi-oa:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField label="目标覆盖端口 · override_port" :model-value="item.overridePort" type="number" placeholder="例如 53（可选）" @update:model-value="setField('overridePort', $event)" @typing="store.saveTyping(`sbi-op:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
      </div>
    </template>

    <!-- TProxy -->
    <template v-else-if="item.type === 'tproxy'">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <UiField label="标签 · tag" :model-value="item.tag" placeholder="tproxy-in" @update:model-value="setField('tag', $event)" @typing="store.saveTyping(`sbi-tag:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField label="监听地址 · listen" :model-value="item.listen" placeholder="::" @update:model-value="setField('listen', $event)" @typing="store.saveTyping(`sbi-lis:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField label="端口 · listen_port" :model-value="item.port" type="number" @update:model-value="setField('port', $event)" @typing="store.saveTyping(`sbi-port:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
        <UiField label="传输网络 · network" :model-value="item.network || ''" :options="['tcp,udp', 'tcp', 'udp']" omit-value="tcp,udp" inline compact @update:model-value="setField('network', $event)" @commit="store.save({ markCustom: true })" />
      </div>
      <UiToggleRow label="UDP 映射 · udp_mapping" :model-value="Boolean(item.udpMapping)" @update:model-value="setField('udpMapping', $event); store.save({ markCustom: true })" />
    </template>

    <!-- Redirect / Other -->
    <div v-else class="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <UiField label="标签 · tag" :model-value="item.tag" placeholder="redirect-in" @update:model-value="setField('tag', $event)" @typing="store.saveTyping(`sbi-tag:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
      <UiField label="监听地址 · listen" :model-value="item.listen" placeholder="127.0.0.1" @update:model-value="setField('listen', $event)" @typing="store.saveTyping(`sbi-lis:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
      <UiField label="端口 · listen_port" :model-value="item.port" type="number" @update:model-value="setField('port', $event)" @typing="store.saveTyping(`sbi-port:${item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
    </div>

    <UiDisclosure
      v-if="LISTEN_INBOUND_TYPES.has(item.type)"
      :disclosure-key="`singbox-inb-more-${item.id ?? index}`"
      :title="`更多 ${LABELS[item.type] || item.type} 参数`"
    >
      <UiToggleRow
        v-if="['mixed', 'http'].includes(item.type)"
        label="自动设置系统代理 · set_system_proxy"
        :model-value="Boolean(item.setSystemProxy)"
        @update:model-value="setField('setSystemProxy', $event); store.save({ markCustom: true })"
      />
      <UiToggleRow
        label="TCP Fast Open · tcp_fast_open"
        :model-value="Boolean(item.tcpFastOpen)"
        @update:model-value="setField('tcpFastOpen', $event); store.save({ markCustom: true })"
      />
      <UiToggleRow
        label="TCP MultiPath · tcp_multi_path"
        :model-value="Boolean(item.tcpMultiPath)"
        @update:model-value="setField('tcpMultiPath', $event); store.save({ markCustom: true })"
      />
      <UiToggleRow
        label="UDP 分片 · udp_fragment"
        :model-value="Boolean(item.udpFragment)"
        @update:model-value="setField('udpFragment', $event); store.save({ markCustom: true })"
      />
    </UiDisclosure>
  </UiEntryCard>
</template>

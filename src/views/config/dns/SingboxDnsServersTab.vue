<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { isEntryEnabled } from "@/shared/model.js";
import { withAddRow } from "@/utils/format-label.js";
import UiField from "@/components/ui/UiField.vue";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiAddRow from "@/components/ui/UiAddRow.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";

const SERVER_TYPE_OPTIONS = [
  ["udp", "UDP"],
  ["tcp", "TCP"],
  ["https", "DoH · HTTPS"],
  ["tls", "DoT · TLS"],
  ["quic", "DoQ · QUIC"],
  ["h3", "DoH3"],
  ["local", "系统解析"],
  ["hosts", "Hosts · 静态映射"],
  ["dhcp", "DHCP · 自动发现"],
  ["fakeip", "FakeIP"],
];

const store = useSubGraft();
const c = computed(() => store.cfg.value);
const d = computed(() => c.value.dns);

const detourOptions = computed(() =>
  store.policies({ excludeReject: true }).filter((x) => x !== "DIRECT"),
);

const serverAddPos = computed(() =>
  store.addPosition("dns.servers", d.value.servers.length, 0),
);
const serverEntries = computed(() =>
  withAddRow(d.value.servers, serverAddPos.value, (s, idx) => s.id ?? idx),
);

function serverPreview(s) {
  return s.type === "fakeip"
    ? s.inet4 || s.inet6 || "FakeIP"
    : s.type === "local"
      ? "系统解析"
      : s.type === "hosts"
        ? s.hostsPath || (s.predefined ? "静态 Hosts" : "Hosts")
        : s.type === "dhcp"
          ? s.interfaceName || "自动网卡"
          : s.server || "未填写地址";
}

function resolverOptionsFor(s) {
  return d.value.servers
    .filter((x) => x.id !== s.id && x.type !== "fakeip")
    .map((x) => x.tag);
}

function toggleServer(item, idx, checked) {
  if (checked && item && "enabled" in item) delete item.enabled;
  store.toggleEntryEnabled("dns.servers", item, idx, checked);
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <UiEntryList class="flex flex-col gap-2">
      <template v-for="entry in serverEntries" :key="entry.key">
        <UiAddRow
          v-if="entry.isAdd"
          sort-zone="dns.servers"
          :add-index="serverAddPos"
          aria-label="添加 DNS 服务器"
          @add="store.addDnsServer(serverAddPos)"
        />

        <UiEntryCard
          v-else
          kind="dns.servers"
          :item-id="entry.item.id ?? entry.idx"
          :name="String(entry.item.tag || '').trim() || entry.item.type || entry.item.server || 'DNS 服务器'"
          :type-badge="entry.item.type"
          :preview="serverPreview(entry.item)"
          :target-badge="entry.item.detour || ''"
          :disabled="!isEntryEnabled(c, 'dns.servers', entry.item, entry.idx)"
          sort-zone="dns.servers"
          :sort-index="entry.idx"
        >
          <template #controls>
            <UiSwitch
              :model-value="isEntryEnabled(c, 'dns.servers', entry.item, entry.idx)"
              label="启用条目"
              @update:model-value="toggleServer(entry.item, entry.idx, $event)"
            />
            <UiButton
              variant="danger"
              size="xs"
              icon-only
              title="删除"
              aria-label="删除 DNS 服务器"
              @click="store.deleteDnsServer(entry.idx)"
            >
              <UiIcon name="trash" :size="14" />
            </UiButton>
          </template>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <UiField
              label="标签 · tag"
              :model-value="entry.item.tag"
              @update:model-value="entry.item.tag = $event"
              @typing="store.saveTyping(`sbs-tag:${entry.item.id}`, { markCustom: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              label="服务器类型"
              :model-value="entry.item.type"
              :options="SERVER_TYPE_OPTIONS"
              dropdown
              @update:model-value="entry.item.type = $event"
              @commit="store.save({ markCustom: true })"
            />

            <template v-if="entry.item.type === 'fakeip'">
              <UiField label="IPv4 地址段" :model-value="entry.item.inet4" placeholder="198.18.0.0/15" @update:model-value="entry.item.inet4 = $event" @typing="store.saveTyping(`sbs-i4:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="IPv6 地址段" :model-value="entry.item.inet6" placeholder="fc00::/18" @update:model-value="entry.item.inet6 = $event" @typing="store.saveTyping(`sbs-i6:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
            </template>
            <template v-else-if="entry.item.type === 'hosts'">
              <UiField label="静态映射 · predefined（每行一条）" :model-value="entry.item.predefined" area auto-grow :rows="3" wide placeholder="dns.google = 8.8.8.8, 8.8.4.4" @update:model-value="entry.item.predefined = $event" @typing="store.saveTyping(`sbs-pre:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="Hosts 文件路径 · path（可选）" :model-value="entry.item.hostsPath" wide placeholder="例如 /etc/hosts" @update:model-value="entry.item.hostsPath = $event" @typing="store.saveTyping(`sbs-hp:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
            </template>
            <template v-else-if="entry.item.type === 'dhcp'">
              <UiField label="监听网卡 · interface（可选）" :model-value="entry.item.interfaceName" placeholder="留空自动检测" @update:model-value="entry.item.interfaceName = $event" @typing="store.saveTyping(`sbs-if:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="出站 · detour" :model-value="entry.item.detour === 'DIRECT' ? '' : entry.item.detour || ''" :options="detourOptions" dropdown clearable placeholder="DIRECT" @update:model-value="entry.item.detour = $event" @commit="store.save({ markCustom: true })" />
              <UiField label="域名解析器 · domain_resolver" :model-value="entry.item.resolver || ''" :options="resolverOptionsFor(entry.item)" dropdown clearable placeholder="跟随路由默认" @update:model-value="entry.item.resolver = $event" @commit="store.save({ markCustom: true })" />
            </template>
            <template v-else-if="entry.item.type !== 'local'">
              <UiField label="服务器地址 · IP 或域名" :model-value="entry.item.server" @update:model-value="entry.item.server = $event" @typing="store.saveTyping(`sbs-srv:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="端口" :model-value="entry.item.port" type="number" @update:model-value="entry.item.port = $event" @typing="store.saveTyping(`sbs-port:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField v-if="['https', 'h3'].includes(entry.item.type)" label="请求路径" :model-value="entry.item.path" placeholder="/dns-query" @update:model-value="entry.item.path = $event" @typing="store.saveTyping(`sbs-path:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="出站 · detour" :model-value="entry.item.detour === 'DIRECT' ? '' : entry.item.detour || ''" :options="detourOptions" dropdown clearable placeholder="DIRECT" @update:model-value="entry.item.detour = $event" @commit="store.save({ markCustom: true })" />
              <UiField label="域名解析器" :model-value="entry.item.resolver || ''" :options="resolverOptionsFor(entry.item)" dropdown clearable placeholder="跟随路由默认" @update:model-value="entry.item.resolver = $event" @commit="store.save({ markCustom: true })" />
            </template>
          </div>
        </UiEntryCard>
      </template>
    </UiEntryList>
  </div>
</template>

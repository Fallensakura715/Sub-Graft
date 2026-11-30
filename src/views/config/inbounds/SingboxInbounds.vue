<script setup>
import { computed } from "vue";
import { useStudio } from "@/stores";
import {
  entryStateKey,
  isEntryEnabled,
  migrateLegacySingboxInbounds,
} from "@/shared/model.js";
import { fragmentDisplayName, withAddRow } from "@/utils/format-label.js";
import { readUpload } from "@/utils/backup.js";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiAddRow from "@/components/ui/UiAddRow.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiField from "@/components/ui/UiField.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiDisclosure from "@/components/ui/UiDisclosure.vue";
import CodeEditor from "@/components/studio/CodeEditor.vue";

const store = useStudio();
const c = computed(() => store.cfg.value);

const inboundsList = computed(() =>
  Array.isArray(c.value.inbounds)
    ? c.value.inbounds
    : migrateLegacySingboxInbounds(c.value.inbound || {}),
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
  const target = list[idx] || item;
  const next = Boolean(checked);
  target.enabled = next;
  const key = entryStateKey("inbounds", target, idx);
  if (next && c.value.entryEnabled && Object.hasOwn(c.value.entryEnabled, key)) {
    delete c.value.entryEnabled[key];
  }
  store.save({ markCustom: true });
}

function deleteInbound(idx) {
  ensureInboundsArray();
  store.deleteInboundItem("inbounds", idx);
}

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

const LABELS = {
  mixed: "Mixed 入站",
  tun: "TUN 虚拟网卡",
  socks: "SOCKS5 入站",
  http: "HTTP 入站",
  direct: "Direct 端口转发",
  redirect: "Redirect 透明代理",
  tproxy: "TProxy 透明代理",
};

function inboundPreview(item, idx) {
  const enabled = isEntryEnabled(c.value, "inbounds", item, idx);
  const endpoint =
    item.type === "tun"
      ? item.device || "自动设备"
      : `${item.listen || "127.0.0.1"}:${item.port ?? ""}`;
  return `${endpoint}${enabled ? "" : " · 未启用"}`;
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

          <!-- Custom JSON inbound -->
          <UiEntryCard
            v-else-if="entry.item.type === 'custom'"
            kind="inbounds"
            :item-id="entry.item.id ?? entry.idx"
            :name="fragmentDisplayName(entry.item)"
            type-badge="JSON"
            :disabled="!isEntryEnabled(c, 'inbounds', entry.item, entry.idx)"
            sort-zone="inbounds"
            :sort-index="entry.idx"
          >
          <template #controls>
            <UiSwitch
              :model-value="isEntryEnabled(c, 'inbounds', entry.item, entry.idx)"
              label="启用入站"
              @update:model-value="toggleInboundEnabled(entry.item, entry.idx, $event)"
            />
            <UiButton
              variant="danger"
              size="xs"
              icon-only
              title="删除"
              aria-label="删除入站"
              @click="deleteInbound(entry.idx)"
            >
              <UiIcon name="trash" :size="14" />
            </UiButton>
          </template>
          <UiField
            label="条目名称（选填）"
            :model-value="entry.item.name"
            @update:model-value="setInboundField(entry.idx, 'name', $event)"
            @typing="store.saveTyping(`sbi-n:${entry.item.id}`, { markCustom: true })"
            @commit="store.endEditGroup()"
          />
          <div class="space-y-1.5">
            <span class="block text-sm font-medium text-ink">配置片段</span>
            <CodeEditor
              :model-value="entry.item.values"
              format="json"
              scope="fragment"
              section="inbounds"
              :rows="4"
              @update:model-value="setInboundField(entry.idx, 'values', $event)"
              @typing="store.saveTyping(`sbi-v:${entry.item.id}`, { markCustom: true })"
            />
          </div>
        </UiEntryCard>

        <!-- Structured sing-box inbound -->
        <UiEntryCard
          v-else
          :key="entry.key"
          kind="inbounds"
          :item-id="entry.item.id ?? entry.idx"
          :name="String(entry.item.tag || '').trim() || LABELS[entry.item.type] || entry.item.type"
          :type-badge="entry.item.type"
          :preview="inboundPreview(entry.item, entry.idx)"
          :disabled="!isEntryEnabled(c, 'inbounds', entry.item, entry.idx)"
          sort-zone="inbounds"
          :sort-index="entry.idx"
        >
          <template #controls>
            <UiSwitch
              :model-value="isEntryEnabled(c, 'inbounds', entry.item, entry.idx)"
              label="启用入站"
              @update:model-value="toggleInboundEnabled(entry.item, entry.idx, $event)"
            />
            <UiButton
              variant="danger"
              size="xs"
              icon-only
              title="删除"
              aria-label="删除入站"
              @click="deleteInbound(entry.idx)"
            >
              <UiIcon name="trash" :size="14" />
            </UiButton>
          </template>

          <!-- TUN -->
          <template v-if="entry.item.type === 'tun'">
            <p class="text-xs text-muted">运行客户端时需要相应的系统网络权限。</p>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <UiField label="标签 · tag" :model-value="entry.item.tag" placeholder="tun-in" @update:model-value="setInboundField(entry.idx, 'tag', $event)" @typing="store.saveTyping(`sbi-tag:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="设备名称 · interface_name" :model-value="entry.item.device" placeholder="留空自动选择" @update:model-value="setInboundField(entry.idx, 'device', $event)" @typing="store.saveTyping(`sbi-dev:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="MTU" :model-value="entry.item.mtu ?? 1500" type="number" placeholder="1500" @update:model-value="setInboundField(entry.idx, 'mtu', $event)" @typing="store.saveTyping(`sbi-mtu:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="DNS 地址 · dns_address（可选）" :model-value="entry.item.dnsAddress" placeholder="留空自动推断" @update:model-value="setInboundField(entry.idx, 'dnsAddress', $event)" @typing="store.saveTyping(`sbi-da:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="网卡地址 · address（每行一个）" :model-value="entry.item.address" area auto-grow wide placeholder="172.19.0.1/30" @update:model-value="setInboundField(entry.idx, 'address', $event)" @typing="store.saveTyping(`sbi-addr:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField
                label="DNS 模式 · dns_mode"
                :model-value="entry.item.dnsMode || 'hijack'"
                :options="['hijack', 'native', 'disabled']"
                inline
                compact
                @update:model-value="setInboundField(entry.idx, 'dnsMode', $event)"
                @commit="store.save({ markCustom: true })"
              />
            </div>
            <UiToggleRow label="自动路由 · auto_route" :model-value="entry.item.autoRoute !== false" @update:model-value="setInboundField(entry.idx, 'autoRoute', $event); store.save({ markCustom: true })" />
            <UiToggleRow label="严格路由 · strict_route" :model-value="Boolean(entry.item.strictRoute)" @update:model-value="setInboundField(entry.idx, 'strictRoute', $event); store.save({ markCustom: true })" />
            <UiDisclosure :disclosure-key="`singbox-tun-more-${entry.item.id ?? entry.idx}`" title="更多 TUN 路由与性能参数">
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <UiField label="排除路由网段 · route_exclude_address" :model-value="entry.item.routeExclude" area :rows="2" placeholder="192.168.0.0/16" @update:model-value="setInboundField(entry.idx, 'routeExclude', $event)" @typing="store.saveTyping(`sbi-re:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
                <UiField label="仅代理路由网段 · route_address" :model-value="entry.item.routeAddress" area :rows="2" placeholder="留空代理全部" @update:model-value="setInboundField(entry.idx, 'routeAddress', $event)" @typing="store.saveTyping(`sbi-ra:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
                <UiField label="UDP 超时 · udp_timeout" :model-value="entry.item.udpTimeout" inline wide narrow placeholder="5m" @update:model-value="setInboundField(entry.idx, 'udpTimeout', $event)" @typing="store.saveTyping(`sbi-ut:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              </div>
              <UiToggleRow label="自动重定向 · auto_redirect" :model-value="Boolean(entry.item.autoRedirect)" @update:model-value="setInboundField(entry.idx, 'autoRedirect', $event); store.save({ markCustom: true })" />
              <UiToggleRow label="UDP 映射 · udp_mapping" :model-value="Boolean(entry.item.udpMapping)" @update:model-value="setInboundField(entry.idx, 'udpMapping', $event); store.save({ markCustom: true })" />
            </UiDisclosure>
            <p class="rounded-md bg-canvas px-3 py-1.5 text-xs text-muted">
              sing-box 1.15 不使用 TUN stack 字段；网卡地址通过 address 配置。
            </p>
          </template>

          <!-- Mixed / SOCKS / HTTP -->
          <template v-else-if="['mixed', 'socks', 'http'].includes(entry.item.type)">
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <UiField label="标签 · tag" :model-value="entry.item.tag" placeholder="mixed-in" @update:model-value="setInboundField(entry.idx, 'tag', $event)" @typing="store.saveTyping(`sbi-tag:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="监听地址 · listen" :model-value="entry.item.listen" placeholder="127.0.0.1" @update:model-value="setInboundField(entry.idx, 'listen', $event)" @typing="store.saveTyping(`sbi-lis:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="端口 · listen_port" :model-value="entry.item.port" type="number" placeholder="7890" @update:model-value="setInboundField(entry.idx, 'port', $event)" @typing="store.saveTyping(`sbi-port:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="认证用户名（可选）" :model-value="entry.item.username" sensitive @update:model-value="setInboundField(entry.idx, 'username', $event)" @typing="store.saveTyping(`sbi-u:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="认证密码" :model-value="entry.item.password" type="password" sensitive @update:model-value="setInboundField(entry.idx, 'password', $event)" @typing="store.saveTyping(`sbi-pw:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
            </div>
            <UiDisclosure :disclosure-key="`singbox-inb-more-${entry.item.id ?? entry.idx}`" :title="`更多 ${LABELS[entry.item.type] || entry.item.type} 参数`">
              <UiToggleRow v-if="['mixed', 'http'].includes(entry.item.type)" label="自动设置系统代理 · set_system_proxy" :model-value="Boolean(entry.item.setSystemProxy)" @update:model-value="setInboundField(entry.idx, 'setSystemProxy', $event); store.save({ markCustom: true })" />
              <UiToggleRow label="TCP Fast Open · tcp_fast_open" :model-value="Boolean(entry.item.tcpFastOpen)" @update:model-value="setInboundField(entry.idx, 'tcpFastOpen', $event); store.save({ markCustom: true })" />
              <UiToggleRow v-if="entry.item.type === 'mixed'" label="TCP MultiPath · tcp_multi_path" :model-value="Boolean(entry.item.tcpMultiPath)" @update:model-value="setInboundField(entry.idx, 'tcpMultiPath', $event); store.save({ markCustom: true })" />
              <UiToggleRow v-if="['mixed', 'socks'].includes(entry.item.type)" label="UDP 分片 · udp_fragment" :model-value="Boolean(entry.item.udpFragment)" @update:model-value="setInboundField(entry.idx, 'udpFragment', $event); store.save({ markCustom: true })" />
            </UiDisclosure>
          </template>

          <!-- Direct -->
          <template v-else-if="entry.item.type === 'direct'">
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <UiField label="标签 · tag" :model-value="entry.item.tag" placeholder="direct-in" @update:model-value="setInboundField(entry.idx, 'tag', $event)" @typing="store.saveTyping(`sbi-tag:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="监听地址 · listen" :model-value="entry.item.listen" placeholder="127.0.0.1" @update:model-value="setInboundField(entry.idx, 'listen', $event)" @typing="store.saveTyping(`sbi-lis:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="端口 · listen_port" :model-value="entry.item.port" type="number" @update:model-value="setInboundField(entry.idx, 'port', $event)" @typing="store.saveTyping(`sbi-port:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="传输网络 · network" :model-value="entry.item.network || ''" :options="['tcp,udp', 'tcp', 'udp']" omit-value="tcp,udp" inline compact @update:model-value="setInboundField(entry.idx, 'network', $event)" @commit="store.save({ markCustom: true })" />
              <UiField label="目标覆盖地址 · override_address" :model-value="entry.item.overrideAddress" placeholder="例如 1.1.1.1（可选）" @update:model-value="setInboundField(entry.idx, 'overrideAddress', $event)" @typing="store.saveTyping(`sbi-oa:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="目标覆盖端口 · override_port" :model-value="entry.item.overridePort" type="number" placeholder="例如 53（可选）" @update:model-value="setInboundField(entry.idx, 'overridePort', $event)" @typing="store.saveTyping(`sbi-op:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
            </div>
          </template>

          <!-- TProxy -->
          <template v-else-if="entry.item.type === 'tproxy'">
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <UiField label="标签 · tag" :model-value="entry.item.tag" placeholder="tproxy-in" @update:model-value="setInboundField(entry.idx, 'tag', $event)" @typing="store.saveTyping(`sbi-tag:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="监听地址 · listen" :model-value="entry.item.listen" placeholder="::" @update:model-value="setInboundField(entry.idx, 'listen', $event)" @typing="store.saveTyping(`sbi-lis:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="端口 · listen_port" :model-value="entry.item.port" type="number" @update:model-value="setInboundField(entry.idx, 'port', $event)" @typing="store.saveTyping(`sbi-port:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <UiField label="传输网络 · network" :model-value="entry.item.network || ''" :options="['tcp,udp', 'tcp', 'udp']" omit-value="tcp,udp" inline compact @update:model-value="setInboundField(entry.idx, 'network', $event)" @commit="store.save({ markCustom: true })" />
            </div>
            <UiToggleRow label="UDP 映射 · udp_mapping" :model-value="Boolean(entry.item.udpMapping)" @update:model-value="setInboundField(entry.idx, 'udpMapping', $event); store.save({ markCustom: true })" />
          </template>

          <!-- Redirect / Other -->
          <div v-else class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <UiField label="标签 · tag" :model-value="entry.item.tag" placeholder="redirect-in" @update:model-value="setInboundField(entry.idx, 'tag', $event)" @typing="store.saveTyping(`sbi-tag:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
            <UiField label="监听地址 · listen" :model-value="entry.item.listen" placeholder="127.0.0.1" @update:model-value="setInboundField(entry.idx, 'listen', $event)" @typing="store.saveTyping(`sbi-lis:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
            <UiField label="端口 · listen_port" :model-value="entry.item.port" type="number" @update:model-value="setInboundField(entry.idx, 'port', $event)" @typing="store.saveTyping(`sbi-port:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
          </div>
        </UiEntryCard>
        </template>
      </UiEntryList>

      <Transition name="studio-fade">
        <div
          v-if="!inboundsList.length"
          class="studio-empty"
        >
          还没有配置入站。点击上方「在此添加」创建 Mixed、TUN、SOCKS5、HTTP 等入站。
        </div>
      </Transition>
    </div>
  </UiPanel>
</template>

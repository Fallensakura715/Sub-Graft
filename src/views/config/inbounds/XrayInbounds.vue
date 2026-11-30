<script setup>
import { computed } from "vue";
import { useStudio } from "@/stores";
import { XRAY_SNIFF_PROTOCOLS, entryStateKey, isEntryEnabled } from "@/shared/model.js";
import { fragmentDisplayName, withAddRow } from "@/utils/format-label.js";
import { readUpload } from "@/utils/backup.js";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";
import UiMultiSelect from "@/components/ui/UiMultiSelect.vue";
import FormattedLabel from "@/components/ui/FormattedLabel.vue";
import UiAddRow from "@/components/ui/UiAddRow.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import CodeEditor from "@/components/studio/CodeEditor.vue";

const store = useStudio();
const c = computed(() => store.cfg.value);
const i = computed(() => c.value.inbound);
const order = computed(
  () => store.state.project.uiOrder.xray?.inboundEntries || ["socks", "http", "tun", "dns"],
);

const extraAddPos = computed(() => {
  const len = (c.value.extraInbounds || []).length;
  return store.addPosition("extraInbounds", len, len);
});

const extraEntries = computed(() =>
  withAddRow(c.value.extraInbounds || [], extraAddPos.value, (item, idx) =>
    item.type === "custom" ? `custom:${item.id ?? idx}` : item.id ?? idx,
  ),
);

const sniffDestList = computed({
  get: () =>
    String(i.value.sniffDestOverride || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  set: (next) => {
    i.value.sniffDestOverride = (next || []).join(",");
    store.save({ markCustom: true });
  },
});

function toggleExtraInboundEnabled(item, idx, checked) {
  const next = Boolean(checked);
  item.enabled = next;
  const key = entryStateKey("extraInbounds", item, idx);
  if (next && c.value.entryEnabled && Object.hasOwn(c.value.entryEnabled, key)) {
    delete c.value.entryEnabled[key];
  }
  store.save({ markCustom: true });
}

async function importCustomXrayInbound() {
  const text = await readUpload(".json,.txt");
  if (text !== null) {
    store.addInboundItem("extraInbounds", "custom", extraAddPos.value, text);
  }
}
</script>

<template>
  <div class="space-y-4">
    <!-- Built-in inbounds (unified UiPanel) -->
    <UiPanel
      title="内置入站 · inbounds"
      note="拖动条目可调整入站顺序。"
      list
    >
      <UiEntryList class="flex flex-col gap-2">
        <template v-for="(entry, idx) in order">
          <!-- SOCKS5 -->
          <UiEntryCard
            v-if="entry === 'socks'"
            key="socks"
            kind="inbound.entries"
            item-id="socks"
            name="SOCKS5 入站"
            type-badge="socks"
            :preview="`${i.socksTag || 'socks-in'} · ${i.socksListen}:${i.socksPort}${i.socks ? '' : ' · 未启用'}`"
            :disabled="!i.socks"
            sort-zone="inbound.entries"
            :sort-index="idx"
          >
            <template #controls>
              <UiSwitch :model-value="Boolean(i.socks)" label="启用 SOCKS5 入站" @update:model-value="i.socks = $event; store.save({ markCustom: true })" />
            </template>
            <p class="text-xs text-muted">本机 SOCKS5 代理端口，支持 TCP 与 UDP 转发。</p>
            <div class="studio-collapse" :data-open="i.socks ? 'true' : 'false'">
              <div class="studio-collapse-inner" :inert="!i.socks">
                <div class="space-y-2.5 px-0.5 pb-1">
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <UiField label="标签 · tag" :model-value="i.socksTag || 'socks-in'" placeholder="socks-in" @update:model-value="i.socksTag = $event" @typing="store.saveTyping('xi.st', { markCustom: true })" @commit="store.endEditGroup()" />
                    <UiField label="监听地址 · listen" :model-value="i.socksListen" placeholder="127.0.0.1" @update:model-value="i.socksListen = $event" @typing="store.saveTyping('xi.sl', { markCustom: true })" @commit="store.endEditGroup()" />
                    <UiField label="端口 · port" :model-value="i.socksPort" type="number" placeholder="10808" @update:model-value="i.socksPort = $event" @typing="store.saveTyping('xi.sp', { markCustom: true })" @commit="store.endEditGroup()" />
                    <UiField label="认证方式 · auth" :model-value="i.socksAuth || 'noauth'" :options="['noauth', 'password']" inline compact @update:model-value="i.socksAuth = $event" @commit="store.save({ markCustom: true })" />
                  </div>
                  <div class="studio-collapse" :data-open="i.socksAuth === 'password' ? 'true' : 'false'">
                    <div class="studio-collapse-inner" :inert="i.socksAuth !== 'password'">
                      <div class="grid grid-cols-1 gap-3 px-0.5 pb-1 sm:grid-cols-2">
                        <UiField label="用户名" :model-value="i.socksUsername" sensitive @update:model-value="i.socksUsername = $event" @typing="store.saveTyping('xi.su', { markCustom: true })" @commit="store.endEditGroup()" />
                        <UiField label="密码" :model-value="i.socksPassword" type="password" sensitive @update:model-value="i.socksPassword = $event" @typing="store.saveTyping('xi.spw', { markCustom: true })" @commit="store.endEditGroup()" />
                      </div>
                    </div>
                  </div>
                  <UiToggleRow label="允许 UDP 转发 · udp" :model-value="i.socksUdp !== false" @update:model-value="i.socksUdp = $event; store.save({ markCustom: true })" />
                </div>
              </div>
            </div>
          </UiEntryCard>

          <!-- HTTP -->
          <UiEntryCard
            v-else-if="entry === 'http'"
            key="http"
            kind="inbound.entries"
            item-id="http"
            name="HTTP 入站"
            type-badge="http"
            :preview="`${i.httpTag || 'http-in'} · ${i.httpListen}:${i.httpPort}${i.http ? '' : ' · 未启用'}`"
            :disabled="!i.http"
            sort-zone="inbound.entries"
            :sort-index="idx"
          >
            <template #controls>
              <UiSwitch :model-value="Boolean(i.http)" label="启用 HTTP 入站" @update:model-value="i.http = $event; store.save({ markCustom: true })" />
            </template>
            <p class="text-xs text-muted">本机 HTTP / HTTPS 代理端口。</p>
            <div class="studio-collapse" :data-open="i.http ? 'true' : 'false'">
              <div class="studio-collapse-inner" :inert="!i.http">
                <div class="space-y-2.5 px-0.5 pb-1">
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <UiField label="标签 · tag" :model-value="i.httpTag || 'http-in'" placeholder="http-in" @update:model-value="i.httpTag = $event" @typing="store.saveTyping('xi.ht', { markCustom: true })" @commit="store.endEditGroup()" />
                    <UiField label="监听地址 · listen" :model-value="i.httpListen" placeholder="127.0.0.1" @update:model-value="i.httpListen = $event" @typing="store.saveTyping('xi.hl', { markCustom: true })" @commit="store.endEditGroup()" />
                    <UiField label="端口 · port" :model-value="i.httpPort" type="number" placeholder="10809" @update:model-value="i.httpPort = $event" @typing="store.saveTyping('xi.hp', { markCustom: true })" @commit="store.endEditGroup()" />
                    <UiField label="认证用户名（可选）" :model-value="i.httpUsername" sensitive @update:model-value="i.httpUsername = $event" @typing="store.saveTyping('xi.hu', { markCustom: true })" @commit="store.endEditGroup()" />
                    <UiField label="认证密码" :model-value="i.httpPassword" type="password" sensitive @update:model-value="i.httpPassword = $event" @typing="store.saveTyping('xi.hpw', { markCustom: true })" @commit="store.endEditGroup()" />
                  </div>
                  <UiToggleRow label="允许透明代理 · allowTransparent" :model-value="Boolean(i.httpAllowTransparent)" @update:model-value="i.httpAllowTransparent = $event; store.save({ markCustom: true })" />
                </div>
              </div>
            </div>
          </UiEntryCard>

          <!-- TUN -->
          <UiEntryCard
            v-else-if="entry === 'tun'"
            key="tun"
            kind="inbound.entries"
            item-id="tun"
            name="TUN 虚拟网卡"
            type-badge="tun"
            :preview="`${i.tunTag || 'tun-in'} · ${i.tunName || 'xray0'}${i.tun ? '' : ' · 未启用'}`"
            :disabled="!i.tun"
            sort-zone="inbound.entries"
            :sort-index="idx"
          >
            <template #controls>
              <UiSwitch :model-value="Boolean(i.tun)" label="启用 TUN 入站" @update:model-value="i.tun = $event; store.save({ markCustom: true })" />
            </template>
            <p class="text-xs text-muted">运行 Xray 客户端时需要管理员 / root 网络权限。</p>
            <div class="studio-collapse" :data-open="i.tun ? 'true' : 'false'">
              <div class="studio-collapse-inner" :inert="!i.tun">
                <div class="space-y-2.5 px-0.5 pb-1">
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <UiField label="标签 · tag" :model-value="i.tunTag || 'tun-in'" placeholder="tun-in" @update:model-value="i.tunTag = $event" @typing="store.saveTyping('xi.tt', { markCustom: true })" @commit="store.endEditGroup()" />
                    <UiField label="网卡名称 · name" :model-value="i.tunName" placeholder="xray0" @update:model-value="i.tunName = $event" @typing="store.saveTyping('xi.tn', { markCustom: true })" @commit="store.endEditGroup()" />
                    <UiField label="MTU" :model-value="i.tunMtu ?? 1500" type="number" placeholder="1500" @update:model-value="i.tunMtu = $event" @typing="store.saveTyping('xi.tm', { markCustom: true })" @commit="store.endEditGroup()" />
                    <UiField label="网关地址 · gateway（每行一个）" :model-value="i.tunGateway" area :rows="2" placeholder="172.19.0.1/30" @update:model-value="i.tunGateway = $event" @typing="store.saveTyping('xi.tg', { markCustom: true })" @commit="store.endEditGroup()" />
                    <UiField label="网卡 DNS · dns（每行一个）" :model-value="i.tunDns" area :rows="2" placeholder="172.19.0.2" @update:model-value="i.tunDns = $event" @typing="store.saveTyping('xi.td', { markCustom: true })" @commit="store.endEditGroup()" />
                    <UiField label="自动出站网卡 · autoOutboundsInterface" :model-value="i.tunAutoOutboundsInterface" wide placeholder="留空自动选择" @update:model-value="i.tunAutoOutboundsInterface = $event" @typing="store.saveTyping('xi.taoi', { markCustom: true })" @commit="store.endEditGroup()" />
                  </div>
                  <UiToggleRow label="自动接管系统 DNS · autoSystemDnsToGateway" :model-value="Boolean(i.tunAutoSystemDns)" @update:model-value="i.tunAutoSystemDns = $event; store.save({ markCustom: true })" />
                </div>
              </div>
            </div>
          </UiEntryCard>

          <!-- DNS inbound -->
          <UiEntryCard
            v-else
            key="dns"
            kind="inbound.entries"
            item-id="dns"
            name="本地 DNS 入站"
            type-badge="dokodemo"
            :preview="`${i.dnsTag || 'dns-in'} · ${i.dnsListen}:${i.dnsPort}${i.dnsInbound ? '' : ' · 未启用'}`"
            :disabled="!i.dnsInbound"
            sort-zone="inbound.entries"
            :sort-index="idx"
          >
            <template #controls>
              <UiSwitch :model-value="Boolean(i.dnsInbound)" label="启用本地 DNS 隧道入站" @update:model-value="i.dnsInbound = $event; store.save({ markCustom: true })" />
            </template>
            <p class="text-xs text-muted">将发往本机 DNS 端口的查询转发到 Xray 内置 dns-out（FakeDNS 常用）。</p>
            <div class="studio-collapse" :data-open="i.dnsInbound ? 'true' : 'false'">
              <div class="studio-collapse-inner" :inert="!i.dnsInbound">
                <div class="grid grid-cols-1 gap-3 px-0.5 pb-1 sm:grid-cols-2">
                  <UiField label="标签 · tag" :model-value="i.dnsTag || 'dns-in'" placeholder="dns-in" @update:model-value="i.dnsTag = $event" @typing="store.saveTyping('xi.dt', { markCustom: true })" @commit="store.endEditGroup()" />
                  <UiField label="监听地址 · listen" :model-value="i.dnsListen" placeholder="127.0.0.1" @update:model-value="i.dnsListen = $event" @typing="store.saveTyping('xi.dl', { markCustom: true })" @commit="store.endEditGroup()" />
                  <UiField label="监听端口 · port" :model-value="i.dnsPort ?? 1053" type="number" placeholder="1053" @update:model-value="i.dnsPort = $event" @typing="store.saveTyping('xi.dp', { markCustom: true })" @commit="store.endEditGroup()" />
                  <UiField label="目标 DNS · address" :model-value="i.dnsAddress" placeholder="1.1.1.1" @update:model-value="i.dnsAddress = $event" @typing="store.saveTyping('xi.da', { markCustom: true })" @commit="store.endEditGroup()" />
                  <UiField label="目标端口" :model-value="i.dnsTargetPort ?? 53" type="number" placeholder="53" @update:model-value="i.dnsTargetPort = $event" @typing="store.saveTyping('xi.dtp', { markCustom: true })" @commit="store.endEditGroup()" />
                  <UiField label="传输协议 · network" :model-value="i.dnsNetwork || 'tcp,udp'" :options="['tcp,udp', 'udp', 'tcp']" inline compact @update:model-value="i.dnsNetwork = $event" @commit="store.save({ markCustom: true })" />
                </div>
              </div>
            </div>
          </UiEntryCard>
        </template>
      </UiEntryList>
    </UiPanel>

    <!-- Extra inbounds (unified UiPanel) -->
    <UiPanel
      title="扩展入站 · extra inbounds"
      note="可额外添加多个 SOCKS5、HTTP、Tunnel 或自定义 JSON 入站。"
      list
    >
      <div class="flex flex-col gap-2">
        <UiEntryList class="flex flex-col gap-2">
          <template v-for="entry in extraEntries" :key="entry.key">
            <UiAddRow
              v-if="entry.isAdd"
              sort-zone="extraInbounds"
              :add-index="extraAddPos"
              aria-label="在此添加扩展入站"
              show-fragment-menu
              @add="
                store.openModal('add-item', '添加 Xray 扩展入站', {
                  target: 'xray-inbound',
                  index: extraAddPos,
                })
              "
              @add-custom="store.addInboundItem('extraInbounds', 'custom', extraAddPos, '')"
              @import-fragment="importCustomXrayInbound"
            />

            <UiEntryCard
              v-else-if="entry.item.type === 'custom'"
              kind="extraInbounds"
              :item-id="entry.item.id ?? entry.idx"
              :name="fragmentDisplayName(entry.item)"
              type-badge="JSON"
              :disabled="!isEntryEnabled(c, 'extraInbounds', entry.item, entry.idx)"
              sort-zone="extraInbounds"
              :sort-index="entry.idx"
            >
              <template #controls>
                <UiSwitch
                  :model-value="isEntryEnabled(c, 'extraInbounds', entry.item, entry.idx)"
                  label="启用入站"
                  @update:model-value="toggleExtraInboundEnabled(entry.item, entry.idx, $event)"
                />
                <UiButton variant="danger" size="xs" icon-only title="删除" aria-label="删除入站" @click="store.deleteInboundItem('extraInbounds', entry.idx)">
                  <UiIcon name="trash" :size="14" />
                </UiButton>
              </template>
              <UiField label="条目名称（选填）" :model-value="entry.item.name" @update:model-value="entry.item.name = $event" @typing="store.saveTyping(`xei-n:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
              <CodeEditor :model-value="entry.item.values" format="json" scope="fragment" section="inbounds" :rows="4" @update:model-value="entry.item.values = $event" @typing="store.saveTyping(`xei-v:${entry.item.id}`, { markCustom: true })" />
            </UiEntryCard>

            <UiEntryCard
              v-else
              kind="extraInbounds"
              :item-id="entry.item.id ?? entry.idx"
              :name="String(entry.item.tag || '').trim() || `${entry.item.type}-in`"
              :type-badge="entry.item.type"
              :preview="`${entry.item.listen || '127.0.0.1'}:${entry.item.port ?? ''}`"
              :disabled="!isEntryEnabled(c, 'extraInbounds', entry.item, entry.idx)"
              sort-zone="extraInbounds"
              :sort-index="entry.idx"
            >
              <template #controls>
                <UiSwitch
                  :model-value="isEntryEnabled(c, 'extraInbounds', entry.item, entry.idx)"
                  label="启用入站"
                  @update:model-value="toggleExtraInboundEnabled(entry.item, entry.idx, $event)"
                />
                <UiButton variant="danger" size="xs" icon-only title="删除" aria-label="删除入站" @click="store.deleteInboundItem('extraInbounds', entry.idx)">
                  <UiIcon name="trash" :size="14" />
                </UiButton>
              </template>
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <UiField label="标签 · tag" :model-value="entry.item.tag" placeholder="extra-in" @update:model-value="entry.item.tag = $event" @typing="store.saveTyping(`xei-t:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
                <UiField label="监听地址 · listen" :model-value="entry.item.listen" placeholder="127.0.0.1" @update:model-value="entry.item.listen = $event" @typing="store.saveTyping(`xei-l:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
                <UiField label="端口 · port" :model-value="entry.item.port" type="number" @update:model-value="entry.item.port = $event" @typing="store.saveTyping(`xei-p:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />

                <UiField v-if="entry.item.type === 'socks'" label="认证方式 · auth" :model-value="entry.item.auth || 'noauth'" :options="['noauth', 'password']" inline compact @update:model-value="entry.item.auth = $event" @commit="store.save({ markCustom: true })" />
                <template v-else-if="entry.item.type === 'http'">
                  <UiField label="认证用户名（可选）" :model-value="entry.item.username" sensitive @update:model-value="entry.item.username = $event" @typing="store.saveTyping(`xei-u:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
                  <UiField label="认证密码" :model-value="entry.item.password" type="password" sensitive @update:model-value="entry.item.password = $event" @typing="store.saveTyping(`xei-pw:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
                </template>
                <template v-else>
                  <UiField label="目标地址 · address" :model-value="entry.item.address" placeholder="例如 1.1.1.1" @update:model-value="entry.item.address = $event" @typing="store.saveTyping(`xei-a:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
                  <UiField label="目标端口 · port" :model-value="entry.item.targetPort ?? 53" type="number" @update:model-value="entry.item.targetPort = $event" @typing="store.saveTyping(`xei-tp:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
                  <UiField label="传输协议 · network" :model-value="entry.item.network || 'tcp,udp'" :options="['tcp,udp', 'udp', 'tcp']" inline compact @update:model-value="entry.item.network = $event" @commit="store.save({ markCustom: true })" />
                </template>
              </div>
              <div
                v-if="entry.item.type === 'socks'"
                class="studio-collapse"
                :data-open="entry.item.auth === 'password' ? 'true' : 'false'"
              >
                <div class="studio-collapse-inner" :inert="entry.item.auth !== 'password'">
                  <div class="grid grid-cols-1 gap-3 px-0.5 pb-1 sm:grid-cols-2">
                    <UiField label="用户名" :model-value="entry.item.username" sensitive @update:model-value="entry.item.username = $event" @typing="store.saveTyping(`xei-u:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
                    <UiField label="密码" :model-value="entry.item.password" type="password" sensitive @update:model-value="entry.item.password = $event" @typing="store.saveTyping(`xei-pw:${entry.item.id}`, { markCustom: true })" @commit="store.endEditGroup()" />
                  </div>
                </div>
              </div>
              <UiToggleRow v-if="entry.item.type === 'socks'" label="允许 UDP 转发 · udp" :model-value="entry.item.udp !== false" @update:model-value="entry.item.udp = $event; store.save({ markCustom: true })" />
              <UiToggleRow v-else-if="entry.item.type === 'http'" label="允许透明代理 · allowTransparent" :model-value="Boolean(entry.item.allowTransparent)" @update:model-value="entry.item.allowTransparent = $event; store.save({ markCustom: true })" />
              <UiToggleRow v-else label="透明重定向 · followRedirect" :model-value="Boolean(entry.item.followRedirect)" @update:model-value="entry.item.followRedirect = $event; store.save({ markCustom: true })" />
            </UiEntryCard>
          </template>
        </UiEntryList>
      </div>
    </UiPanel>

    <!-- Sniffing panel -->
    <UiPanel
      title="入站流量嗅探 · sniffing"
      collapsible
      :open="i.sniffEnabled !== false"
      note="自动应用于 SOCKS、HTTP 与 TUN 入站，识别真实目标域名。"
    >
      <template #action>
        <UiSwitch
          :model-value="i.sniffEnabled !== false"
          label="启用流量嗅探"
          @update:model-value="i.sniffEnabled = $event; store.save({ markCustom: true })"
        />
      </template>
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div
          class="col-span-full flex min-w-0 flex-col gap-1.5 py-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-x-4"
        >
          <div class="inline-flex flex-wrap items-baseline gap-x-1 text-sm leading-snug font-medium text-ink-strong">
            <FormattedLabel text="嗅探协议 · destOverride" />
          </div>
          <div class="w-full min-w-0 sm:max-w-sm">
            <UiMultiSelect
              v-model="sniffDestList"
              :options="XRAY_SNIFF_PROTOCOLS"
              placeholder="留空不覆盖目标"
              aria-label="嗅探协议"
            />
          </div>
        </div>
        <UiField
          label="排除嗅探域名 · domainsExcluded（每行一个）"
          :model-value="i.sniffDomainsExcluded"
          area
          auto-grow
          :rows="2"
          wide
          @update:model-value="i.sniffDomainsExcluded = $event"
          @typing="store.saveTyping('xi.sde', { markCustom: true })"
          @commit="store.endEditGroup()"
        />
      </div>
      <UiToggleRow label="仅用于路由分流 · routeOnly" :model-value="Boolean(i.sniffRouteOnly)" @update:model-value="i.sniffRouteOnly = $event; store.save({ markCustom: true })" />
      <UiToggleRow label="仅使用元数据 · metadataOnly" :model-value="Boolean(i.sniffMetadataOnly)" @update:model-value="i.sniffMetadataOnly = $event; store.save({ markCustom: true })" />
    </UiPanel>
  </div>
</template>

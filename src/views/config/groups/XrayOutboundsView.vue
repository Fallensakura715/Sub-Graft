<script setup>
import GroupSubscriptionsEditor from "@/components/subgraft/GroupSubscriptionsEditor.vue";
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { SUBSCRIPTION_ALL_ID, SUBSCRIPTION_MANUAL_ID, isEntryEnabled } from "@/shared/model.js";
import { withAddRow } from "@/utils/format-label.js";
import SectionHeader from "@/components/subgraft/SectionHeader.vue";
import UiTabs from "@/components/ui/UiTabs.vue";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiField from "@/components/ui/UiField.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiSegmented from "@/components/ui/UiSegmented.vue";
import UiDisclosure from "@/components/ui/UiDisclosure.vue";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiAddRow from "@/components/ui/UiAddRow.vue";
import NativeExtensionsPanel from "@/components/subgraft/NativeExtensionsPanel.vue";

const store = useSubGraft();
const c = computed(() => store.cfg.value);
const o = computed(() => c.value.outbound || {});
const nodes = computed(() => c.value.nodes || []);

function updateOutbound(key, value) {
  (c.value.outbound ??= {})[key] = value;
}

const nodeKeys = new WeakMap();
let nextNodeKey = 1;
function nodeKey(node) {
  if (!node || typeof node !== "object") return String(node);
  let id = nodeKeys.get(node);
  if (!id) {
    id = `xnode-${nextNodeKey++}`;
    nodeKeys.set(node, id);
  }
  return id;
}

const activeTab = computed({
  get: () => store.currentTab("xray-outbounds", "outbounds"),
  set: (v) => store.setTab("xray-outbounds", v),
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

function balancerPreview(b) {
  const selectedSubs = Array.isArray(b.includeSubscriptions)
    ? b.includeSubscriptions
    : b.includeNodes
      ? [SUBSCRIPTION_ALL_ID]
      : [];
  const subLabel = selectedSubs.includes(SUBSCRIPTION_ALL_ID)
    ? "全部节点"
    : selectedSubs
        .map((id) =>
          id === SUBSCRIPTION_MANUAL_ID
            ? "手动导入节点"
            : subNameMap.value.get(id) || "已删除订阅",
        )
        .join(", ");
  const selectorText = String(b.selector || "").trim().replace(/\s+/g, ", ");
  return [b.strategy || "random", subLabel, selectorText].filter(Boolean).join(" · ");
}

const balancerAddPos = computed(() =>
  store.addPosition("balancers", (c.value.balancers || []).length, 0),
);
const balancerEntries = computed(() =>
  withAddRow(c.value.balancers || [], balancerAddPos.value, (b, idx) => b.id ?? idx),
);

function nodeSummary(node) {
  const target =
    node.settings?.vnext?.[0] ||
    node.settings?.servers?.[0] ||
    node.settings;
  const addr = target?.address
    ? `${target.address}${target.port ? `:${target.port}` : ""}`
    : "";
  const net = node.streamSettings?.network;
  const sec = node.streamSettings?.security;
  return [node.protocol, addr, net, sec && sec !== "none" ? sec : ""]
    .filter(Boolean)
    .join(" · ");
}

function deleteXrayNode(index) {
  c.value.nodes?.splice(index, 1);
  store.clearClientManualText("xray");
  store.save({ markCustom: true });
}
</script>

<template>
  <div class="space-y-4">
    <SectionHeader title="代理出站">
      <template #actions>
        <UiButton
          variant="soft-primary"
          size="sm"
          @click="store.openModal('nodes', '导入节点', { mode: 'import' })"
        >
          <UiIcon name="plus" :size="14" />
          <span>导入出站</span>
        </UiButton>
      </template>
    </SectionHeader>

    <UiTabs
      v-model="activeTab"
      aria-label="Xray 出站配置"
      :tabs="[
        ['outbounds', '出站与基础策略'],
        ['balancers', '负载均衡 · Balancers'],
      ]"
    />

    <Transition name="subgraft-tab" mode="out-in">
      <!-- Balancers tab -->
      <div v-if="activeTab === 'balancers'" key="balancers" class="flex flex-col gap-2">
        <UiEntryList class="flex flex-col gap-2">
          <template v-for="entry in balancerEntries" :key="entry.key">
            <UiAddRow
              v-if="entry.isAdd"
              sort-zone="balancers"
              :add-index="balancerAddPos"
              aria-label="添加负载均衡器"
              @add="store.addBalancer(balancerAddPos)"
            />

            <UiEntryCard
              v-else
              kind="balancers"
              :item-id="entry.item.id ?? entry.idx"
              :name="String(entry.item.tag || '').trim() || '负载均衡器'"
              :preview="balancerPreview(entry.item)"
              :disabled="!isEntryEnabled(c, 'balancers', entry.item, entry.idx)"
              sort-zone="balancers"
              :sort-index="entry.idx"
            >
              <template #controls>
                <UiSwitch
                  :model-value="isEntryEnabled(c, 'balancers', entry.item, entry.idx)"
                  label="启用条目"
                  @update:model-value="store.toggleEntryEnabled('balancers', entry.item, entry.idx, $event)"
                />
                <UiButton
                  variant="danger"
                  size="xs"
                  icon-only
                  title="删除"
                  aria-label="删除负载均衡器"
                  @click="store.deleteBalancer(entry.idx)"
                >
                  <UiIcon name="trash" :size="14" />
                </UiButton>
              </template>

              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <UiField
                  label="标签 · tag"
                  :model-value="entry.item.tag"
                  placeholder="例如 balancer-proxy"
                  @update:model-value="entry.item.tag = $event"
                  @typing="store.saveTyping(`bal-tag:${entry.item.id}`, { markCustom: true })"
                  @commit="store.endEditGroup()"
                />
                <UiField
                  label="回退标签 · fallbackTag（可选）"
                  :model-value="entry.item.fallbackTag"
                  placeholder="全部不可用时的出站标签"
                  @update:model-value="entry.item.fallbackTag = $event"
                  @typing="store.saveTyping(`bal-fb:${entry.item.id}`, { markCustom: true })"
                  @commit="store.endEditGroup()"
                />
                <UiField
                  label="调度策略 · strategy"
                  :model-value="entry.item.strategy || 'random'"
                  :options="['random', 'roundRobin', 'leastPing', 'leastLoad']"
                  inline
                  compact
                  @update:model-value="entry.item.strategy = $event"
                  @commit="store.save({ markCustom: true })"
                />
                <UiField
                  label="匹配出站前缀 · selector（每行一个）"
                  :model-value="entry.item.selector"
                  area
                  :rows="2"
                  wide
                  placeholder="可直接添加指定前缀的出站"
                  @update:model-value="entry.item.selector = $event"
                  @typing="store.saveTyping(`bal-sel:${entry.item.id}`, { markCustom: true })"
                  @commit="store.endEditGroup()"
                />
              </div>
              <GroupSubscriptionsEditor :group="entry.item" :group-index="entry.idx" />
            </UiEntryCard>
          </template>
        </UiEntryList>

        <Transition name="subgraft-fade">
          <div
            v-if="!(c.balancers || []).length"
            class="subgraft-empty"
          >
            还没有负载均衡器。使用 leastPing / leastLoad 时，请在「常规设置」中启用节点连接观测。
          </div>
        </Transition>
      </div>

      <!-- Outbounds tab -->
      <div v-else key="outbounds" class="space-y-3.5">
        <UiPanel :title="`代理出站节点 · ${nodes.length}`" raw-title>
          <div>
            <UiEntryList
              tag="ul"
              :class="[
                'm-0 list-none p-0',
                nodes.length ? 'subgraft-subcard rounded-lg' : '',
              ]"
            >
              <li
                v-for="(node, idx) in nodes"
                :key="nodeKey(node)"
                :class="[
                  'flex items-center gap-3 px-3 py-2',
                  idx > 0 ? 'border-t border-line-subtle' : '',
                ]"
              >
                <UiIcon name="network" :size="15" class="text-accent" />
                <div class="min-w-0 flex-1">
                  <strong class="block truncate text-sm font-medium text-ink-strong">
                    {{ node.tag || "未命名出站" }}
                  </strong>
                  <small class="block truncate font-mono text-xs text-muted">
                    {{ nodeSummary(node) }}
                  </small>
                </div>
                <UiButton
                  variant="danger"
                  size="xs"
                  icon-only
                  title="删除出站"
                  aria-label="删除出站"
                  @click="deleteXrayNode(idx)"
                >
                  <UiIcon name="trash" :size="14" />
                </UiButton>
              </li>
            </UiEntryList>
            <Transition name="subgraft-fade" mode="out-in">
              <p v-if="nodes.length" key="hint" class="mt-2.5 text-xs text-muted">
                首个代理出站将作为 Xray 默认出站（PROXY）。可在「订阅发布」刷新订阅，或点击右上角导入原生 JSON 出站。
              </p>
              <div
                v-else
                key="empty"
                class="subgraft-subcard rounded-lg border-dashed py-8 text-center text-xs text-muted"
              >
                尚无代理出站节点。可在「订阅发布」添加订阅自动转换，或点击右上角「导入出站」粘贴原生 Xray JSON。
              </div>
            </Transition>
          </div>
        </UiPanel>

        <UiPanel title="直连出站 · DIRECT (freedom)">
          <UiField
            label="目标地址解析策略 · domainStrategy"
            :model-value="o.directDomainStrategy || 'AsIs'"
            :options="[
              ['AsIs', 'AsIs'],
              ['UseIP', 'UseIP'],
              ['UseIPv4', 'UseIPv4'],
              ['UseIPv6', 'UseIPv6'],
            ]"
            inline
            @update:model-value="updateOutbound('directDomainStrategy', $event)"
            @commit="store.save({ markCustom: true })"
          />

          <UiDisclosure disclosure-key="xray-direct-fragment" title="TCP / TLS 分片抗干扰 · fragment">
            <UiToggleRow
              label="启用直连分片"
              :model-value="Boolean(o.fragmentEnabled)"
              @update:model-value="updateOutbound('fragmentEnabled', $event); store.save({ markCustom: true })"
            />
            <div class="subgraft-collapse" :data-open="o.fragmentEnabled ? 'true' : 'false'">
              <div class="subgraft-collapse-inner" :inert="!o.fragmentEnabled">
                <div class="grid grid-cols-1 gap-x-4 gap-y-2.5 px-0.5 pt-2 pb-1 sm:grid-cols-2">
                  <UiField
                    label="分片包范围 · packets"
                    :model-value="o.fragmentPackets || 'tlshello'"
                    :options="['tlshello', '1-3', '1-5']"
                    inline
                    @update:model-value="updateOutbound('fragmentPackets', $event)"
                    @commit="store.save({ markCustom: true })"
                  />
                  <UiField
                    label="分片长度（字节）· length"
                    :model-value="o.fragmentLength || '100-200'"
                    @update:model-value="updateOutbound('fragmentLength', $event)"
                    @typing="store.saveTyping('out.fragLen', { markCustom: true })"
                    @commit="store.endEditGroup()"
                  />
                  <UiField
                    label="分片间隔（毫秒）· interval"
                    :model-value="o.fragmentInterval || '10-20'"
                    @update:model-value="updateOutbound('fragmentInterval', $event)"
                    @typing="store.saveTyping('out.fragInt', { markCustom: true })"
                    @commit="store.endEditGroup()"
                  />
                </div>
              </div>
            </div>
          </UiDisclosure>
        </UiPanel>

        <UiPanel title="拦截出站 · REJECT (blackhole)" header-only>
          <template #action>
            <UiSegmented
              :model-value="o.rejectResponse || 'none'"
              :options="['none', 'http']"
              label="拦截响应类型 · response.type"
              @update:model-value="updateOutbound('rejectResponse', $event); store.save({ markCustom: true })"
            />
          </template>
        </UiPanel>

        <UiPanel
          title="Mux 多路复用 · mux"
          collapsible
          :open="Boolean(o.muxEnabled)"
          note="为未单独配置 mux 的代理节点统一附加多路复用参数（Vision/Reality 节点通常无需开启）。"
        >
          <template #action>
            <UiSwitch
              :model-value="Boolean(o.muxEnabled)"
              label="为代理出站启用 Mux"
              @update:model-value="updateOutbound('muxEnabled', $event); store.save({ markCustom: true })"
            />
          </template>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <UiField
              label="最大并发数 · concurrency"
              :model-value="o.muxConcurrency ?? 8"
              type="number"
              @update:model-value="updateOutbound('muxConcurrency', $event)"
              @typing="store.saveTyping('out.muxC', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              label="XUDP 并发数 · xudpConcurrency"
              :model-value="o.xudpConcurrency ?? 16"
              type="number"
              @update:model-value="updateOutbound('xudpConcurrency', $event)"
              @typing="store.saveTyping('out.xudpC', { markCustom: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              label="UDP 443 流量处理 · xudpProxyUDP443"
              :model-value="o.xudpProxyUDP443 || 'reject'"
              :options="['reject', 'allow', 'skip']"
              inline
              @update:model-value="updateOutbound('xudpProxyUDP443', $event)"
              @commit="store.save({ markCustom: true })"
            />
          </div>
        </UiPanel>

        <NativeExtensionsPanel section-key="groups" title="代理出站" />
      </div>
    </Transition>
  </div>
</template>

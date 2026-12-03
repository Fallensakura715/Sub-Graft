<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { SUBSCRIPTION_ALL_ID, isEntryEnabled } from "@/shared/model.js";
import {
  groupIncludedSubscriptions,
  iniRemoteSubscriptions,
  mihomoSubscriptions,
} from "@/shared/compiler.js";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiField from "@/components/ui/UiField.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiDisclosure from "@/components/ui/UiDisclosure.vue";

const store = useSubGraft();
const client = computed(() => store.state.project.client);
const c = computed(() => store.cfg.value);
const subscriptions = computed(() => store.state.project.subscriptions || []);
const isInlineMode = computed(() => Boolean(c.value?.inlineNodes));

const TRI_STATE_OPTIONS = [
  ["", "默认"],
  ["true", "开启"],
  ["false", "关闭"],
];

const OVERRIDE_TRI_STATE_OPTIONS = [
  ["", "不覆写"],
  ["true", "开启"],
  ["false", "关闭"],
];

const mihomoProxyOptions = computed(() => [
  "DIRECT",
  ...store.policies({ excludeReject: true }).filter((p) => p !== "DIRECT"),
]);

const providerTagMap = computed(() => {
  const subs = subscriptions.value.map((s) => ({
    id: s.id,
    name: s.name,
    url: s.url || "https://example.invalid",
  }));
  if (client.value === "mihomo") {
    const built = mihomoSubscriptions(subs, c.value.groups || [], c.value.remoteProviders);
    return new Map(built.map((item) => [item.id, item.tag]));
  }
  const { remoteProxies } = iniRemoteSubscriptions(
    subs,
    client.value,
    c.value.groups || [],
    c.value.nodes || [],
    c.value.remoteProviders,
  );
  return new Map(remoteProxies.map((item) => [item.id, item.tag]));
});

function optOf(subId) {
  const map = c.value.remoteProviders;
  return map && Object.hasOwn(map, subId) && map[subId] && typeof map[subId] === "object"
    ? map[subId]
    : {};
}

function hasCustomOptions(subId) {
  return Object.keys(optOf(subId)).length > 0;
}

function referencingGroups(subId) {
  const out = [];
  for (const [idx, g] of (c.value.groups || []).entries()) {
    if (!isEntryEnabled(c.value, "groups", g, idx)) continue;
    const ids = groupIncludedSubscriptions(g);
    if (ids.includes(SUBSCRIPTION_ALL_ID) || ids.includes(subId)) {
      if (g.name) out.push(g.name);
    }
  }
  return out;
}

function providerSummary(sub, opt, groups) {
  const parts = [];
  if (!sub.url) {
    parts.push("未填写链接");
  }
  if (groups.length) {
    parts.push(`被 ${groups.length} 个策略组引用`);
  } else {
    parts.push("未被策略组引用");
  }
  if (client.value === "mihomo") {
    if (opt.interval) parts.push(`间隔 ${opt.interval}s`);
    if (opt.proxy) parts.push(`代理 ${opt.proxy}`);
    if (opt.healthCheckEnable === false) parts.push("关闭测速");
    else if (opt.healthCheckInterval) parts.push(`测速 ${opt.healthCheckInterval}s`);
    if (opt.filter || opt.excludeFilter || opt.excludeType) parts.push("含节点过滤");
    if (
      opt.overridePrefix ||
      opt.overrideSuffix ||
      opt.overrideUdp ||
      opt.overrideTfo ||
      opt.overrideMptcp ||
      opt.overrideSkipCertVerify ||
      opt.overrideUdpOverTcp ||
      opt.overrideDialerProxy ||
      opt.overrideInterfaceName ||
      opt.overrideRoutingMark !== undefined
    ) {
      parts.push("含覆写参数");
    }
  } else if (client.value === "loon") {
    if (opt.udp) parts.push(`udp=${opt.udp}`);
    if (opt.fastOpen) parts.push(`fast-open=${opt.fastOpen}`);
    if (opt.parserEnabled) parts.push(`parser=${opt.parserEnabled}`);
    if (opt.imgUrl) parts.push("含图标");
  } else if (client.value === "quantumultx") {
    if (opt.updateInterval) parts.push(`间隔 ${opt.updateInterval}s`);
    if (opt.optParser) parts.push(`opt-parser=${opt.optParser}`);
    if (opt.udpRelay) parts.push(`udp-relay=${opt.udpRelay}`);
    if (opt.viaInterface) parts.push(`接口 ${opt.viaInterface}`);
    if (opt.serverTagRegex) parts.push("含节点过滤");
  }
  return parts.join(" · ");
}

const providerCards = computed(() =>
  subscriptions.value.map((sub) => {
    const opt = optOf(sub.id);
    const groups = referencingGroups(sub.id);
    const tag = providerTagMap.value.get(sub.id) || sub.name || sub.id;
    const typeBadge = !sub.url
      ? "待填链接"
      : client.value === "mihomo"
        ? "proxy-provider"
        : client.value === "loon"
          ? "Remote Proxy"
          : "server_remote";
    return {
      sub,
      opt,
      tag,
      groups,
      enabled: opt.enabled !== false,
      customized: hasCustomOptions(sub.id),
      displayName: String(sub.name || "").trim() || "未命名订阅",
      typeBadge,
      preview: providerSummary(sub, opt, groups),
    };
  }),
);

function setOpt(subId, field, value, { typing = false } = {}) {
  store.setRemoteProviderOption(subId, field, value, { typing });
}
</script>

<template>
  <div class="space-y-3">
    <!-- Notice when inlineNodes mode is currently enabled -->
    <div
      v-if="isInlineMode"
      class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/35 bg-warning-soft px-3.5 py-2.5 text-xs leading-relaxed text-ink"
    >
      <div class="min-w-0 flex-1">
        当前已开启「内嵌节点」模式，订阅节点会直接内嵌进配置，不会输出远程代理集；关闭后以下参数将自动生效。
      </div>
      <UiButton
        variant="default"
        size="xs"
        class="shrink-0"
        @click="store.setInlineNodes(false)"
      >
        切换为远程订阅链接
      </UiButton>
    </div>

    <!-- Empty state -->
    <div v-if="!providerCards.length" class="subgraft-empty space-y-2.5">
      <p>
        尚未添加订阅链接。订阅页添加的订阅会自动同步到此处作为远程代理集，避免重复维护。
      </p>
      <div>
        <UiButton
          variant="soft-primary"
          size="sm"
          @click="store.openModal('source', '添加订阅')"
        >
          <UiIcon name="plus" :size="14" />
          <span>添加订阅</span>
        </UiButton>
      </div>
    </div>

    <!-- Bound subscription provider cards -->
    <UiEntryList v-else aria-label="远程代理列表" class="flex flex-col gap-2">
      <UiEntryCard
        v-for="entry in providerCards"
        :key="entry.sub.id"
        kind="remoteProviders"
        :item-id="entry.sub.id"
        :name="entry.displayName"
        :type-badge="entry.typeBadge"
        :preview="entry.preview"
        :disabled="!entry.enabled"
      >
        <template #controls>
          <UiSwitch
            :model-value="entry.enabled"
            label="启用远程代理"
            @update:model-value="setOpt(entry.sub.id, 'enabled', $event)"
          />
          <UiButton
            variant="ghost"
            size="xs"
            icon-only
            title="编辑订阅名称与链接"
            :aria-label="`编辑 ${entry.displayName}`"
            @click="store.openModal('source', '编辑订阅链接', { sourceId: entry.sub.id })"
          >
            <UiIcon name="edit" :size="14" />
          </UiButton>
        </template>

        <!-- Single-source-of-truth binding summary -->
        <div class="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line-subtle bg-canvas/70 px-3 py-2 text-xs">
          <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-muted">
            <span class="inline-flex items-center gap-1.5">
              <span>导出标识</span>
              <code class="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink-strong">{{ entry.tag }}</code>
            </span>
            <span class="inline-flex min-w-0 items-center gap-1">
              <span>引用策略组：</span>
              <span class="truncate text-ink">
                {{ entry.groups.length ? entry.groups.join("、") : "暂无" }}
              </span>
            </span>
          </div>
          <div class="flex flex-none items-center gap-1.5">
            <UiButton
              v-if="entry.customized"
              variant="ghost"
              size="xs"
              @click="store.resetRemoteProvider(entry.sub.id)"
            >
              恢复默认
            </UiButton>
            <UiButton
              variant="default"
              size="xs"
              @click="store.openModal('source', '编辑订阅链接', { sourceId: entry.sub.id })"
            >
              <UiIcon name="link" :size="12" />
              <span>{{ entry.sub.url ? "编辑订阅" : "填写链接" }}</span>
            </UiButton>
          </div>
        </div>

        <!-- Mihomo proxy-providers visual parameters -->
        <template v-if="client === 'mihomo'">
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <UiField
              label="更新间隔（秒）· interval"
              :model-value="entry.opt.interval ?? ''"
              type="number"
              placeholder="3600"
              @update:model-value="setOpt(entry.sub.id, 'interval', $event, { typing: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              label="拉取代理 · proxy"
              :model-value="entry.opt.proxy || ''"
              :options="mihomoProxyOptions"
              dropdown
              clearable
              placeholder="默认直连"
              @update:model-value="setOpt(entry.sub.id, 'proxy', $event)"
            />
            <UiField
              label="缓存路径 · path"
              :model-value="entry.opt.path || ''"
              placeholder="./proxy_providers/sub.yaml（可选）"
              @update:model-value="setOpt(entry.sub.id, 'path', $event, { typing: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              label="文件大小上限（字节）· size-limit"
              :model-value="entry.opt.sizeLimit ?? ''"
              type="number"
              placeholder="不限制"
              @update:model-value="setOpt(entry.sub.id, 'sizeLimit', $event, { typing: true })"
              @commit="store.endEditGroup()"
            />
          </div>

          <div class="space-y-2 border-t border-line-subtle pt-2">
            <UiToggleRow
              label="启用健康检查 · health-check.enable"
              :model-value="entry.opt.healthCheckEnable !== false"
              @update:model-value="setOpt(entry.sub.id, 'healthCheckEnable', $event)"
            />
            <template v-if="entry.opt.healthCheckEnable !== false">
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <UiField
                  label="测速 URL · health-check.url"
                  :model-value="entry.opt.healthCheckUrl || ''"
                  wide
                  placeholder="https://www.gstatic.com/generate_204"
                  @update:model-value="setOpt(entry.sub.id, 'healthCheckUrl', $event, { typing: true })"
                  @commit="store.endEditGroup()"
                />
                <UiField
                  label="测速间隔（秒）· health-check.interval"
                  :model-value="entry.opt.healthCheckInterval ?? ''"
                  type="number"
                  placeholder="300"
                  @update:model-value="setOpt(entry.sub.id, 'healthCheckInterval', $event, { typing: true })"
                  @commit="store.endEditGroup()"
                />
                <UiField
                  label="测速超时（ms）· health-check.timeout"
                  :model-value="entry.opt.healthCheckTimeout ?? ''"
                  type="number"
                  placeholder="5000"
                  @update:model-value="setOpt(entry.sub.id, 'healthCheckTimeout', $event, { typing: true })"
                  @commit="store.endEditGroup()"
                />
                <UiField
                  label="期望状态码 · health-check.expected-status"
                  :model-value="entry.opt.healthCheckExpectedStatus || ''"
                  placeholder="204"
                  @update:model-value="setOpt(entry.sub.id, 'healthCheckExpectedStatus', $event, { typing: true })"
                  @commit="store.endEditGroup()"
                />
              </div>
              <UiToggleRow
                label="惰性测速 · health-check.lazy"
                :model-value="entry.opt.healthCheckLazy !== false"
                @update:model-value="setOpt(entry.sub.id, 'healthCheckLazy', $event)"
              />
            </template>
          </div>

          <UiDisclosure
            :disclosure-key="`rp-adv-${entry.sub.id}`"
            title="节点过滤、请求头与覆写参数"
          >
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <UiField
                label="包含节点正则 · filter"
                :model-value="entry.opt.filter || ''"
                placeholder="可选正则"
                @update:model-value="setOpt(entry.sub.id, 'filter', $event, { typing: true })"
                @commit="store.endEditGroup()"
              />
              <UiField
                label="排除节点正则 · exclude-filter"
                :model-value="entry.opt.excludeFilter || ''"
                placeholder="可选正则"
                @update:model-value="setOpt(entry.sub.id, 'excludeFilter', $event, { typing: true })"
                @commit="store.endEditGroup()"
              />
              <UiField
                label="排除协议类型 · exclude-type"
                :model-value="entry.opt.excludeType || ''"
                placeholder="如 ss|http"
                @update:model-value="setOpt(entry.sub.id, 'excludeType', $event, { typing: true })"
                @commit="store.endEditGroup()"
              />
              <UiField
                label="请求 User-Agent · header.User-Agent"
                :model-value="entry.opt.userAgent || ''"
                placeholder="如 clash.meta（可选）"
                @update:model-value="setOpt(entry.sub.id, 'userAgent', $event, { typing: true })"
                @commit="store.endEditGroup()"
              />
              <UiField
                label="自定义请求头 · header（每行 Key: Value）"
                :model-value="entry.opt.headers || ''"
                area
                auto-grow
                mono
                :rows="2"
                wide
                placeholder="例如：Accept: */*"
                @update:model-value="setOpt(entry.sub.id, 'headers', $event, { typing: true })"
                @commit="store.endEditGroup()"
              />
            </div>

            <div class="space-y-2.5 border-t border-line-subtle pt-2.5">
              <div class="text-xs font-semibold text-muted">节点覆写 · override</div>
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <UiField
                  label="节点名前缀 · additional-prefix"
                  :model-value="entry.opt.overridePrefix || ''"
                  placeholder="可选前缀"
                  @update:model-value="setOpt(entry.sub.id, 'overridePrefix', $event, { typing: true })"
                  @commit="store.endEditGroup()"
                />
                <UiField
                  label="节点名后缀 · additional-suffix"
                  :model-value="entry.opt.overrideSuffix || ''"
                  placeholder="可选后缀"
                  @update:model-value="setOpt(entry.sub.id, 'overrideSuffix', $event, { typing: true })"
                  @commit="store.endEditGroup()"
                />
                <UiField
                  label="前置代理 · dialer-proxy"
                  :model-value="entry.opt.overrideDialerProxy || ''"
                  placeholder="节点或策略组名"
                  @update:model-value="setOpt(entry.sub.id, 'overrideDialerProxy', $event, { typing: true })"
                  @commit="store.endEditGroup()"
                />
                <UiField
                  label="出口网卡 · interface-name"
                  :model-value="entry.opt.overrideInterfaceName || ''"
                  placeholder="如 eth0"
                  @update:model-value="setOpt(entry.sub.id, 'overrideInterfaceName', $event, { typing: true })"
                  @commit="store.endEditGroup()"
                />
                <UiField
                  label="路由标记 · routing-mark"
                  :model-value="entry.opt.overrideRoutingMark ?? ''"
                  type="number"
                  placeholder="可选整数"
                  @update:model-value="setOpt(entry.sub.id, 'overrideRoutingMark', $event, { typing: true })"
                  @commit="store.endEditGroup()"
                />
              </div>
              <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <UiField
                  label="UDP 转发 · udp"
                  :model-value="entry.opt.overrideUdp || ''"
                  :options="OVERRIDE_TRI_STATE_OPTIONS"
                  compact
                  @update:model-value="setOpt(entry.sub.id, 'overrideUdp', $event)"
                />
                <UiField
                  label="TCP Fast Open · tfo"
                  :model-value="entry.opt.overrideTfo || ''"
                  :options="OVERRIDE_TRI_STATE_OPTIONS"
                  compact
                  @update:model-value="setOpt(entry.sub.id, 'overrideTfo', $event)"
                />
                <UiField
                  label="多路径 TCP · mptcp"
                  :model-value="entry.opt.overrideMptcp || ''"
                  :options="OVERRIDE_TRI_STATE_OPTIONS"
                  compact
                  @update:model-value="setOpt(entry.sub.id, 'overrideMptcp', $event)"
                />
                <UiField
                  label="跳过证书验证 · skip-cert-verify"
                  :model-value="entry.opt.overrideSkipCertVerify || ''"
                  :options="OVERRIDE_TRI_STATE_OPTIONS"
                  compact
                  @update:model-value="setOpt(entry.sub.id, 'overrideSkipCertVerify', $event)"
                />
                <UiField
                  label="UDP over TCP · udp-over-tcp"
                  :model-value="entry.opt.overrideUdpOverTcp || ''"
                  :options="OVERRIDE_TRI_STATE_OPTIONS"
                  compact
                  @update:model-value="setOpt(entry.sub.id, 'overrideUdpOverTcp', $event)"
                />
              </div>
            </div>
          </UiDisclosure>
        </template>

        <!-- Loon [Remote Proxy] visual parameters -->
        <template v-else-if="client === 'loon'">
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <UiField
              label="图标地址 · img-url"
              :model-value="entry.opt.imgUrl || ''"
              wide
              placeholder="https://...（可选）"
              @update:model-value="setOpt(entry.sub.id, 'imgUrl', $event, { typing: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              label="UDP 转发 · udp"
              :model-value="entry.opt.udp || ''"
              :options="TRI_STATE_OPTIONS"
              compact
              @update:model-value="setOpt(entry.sub.id, 'udp', $event)"
            />
            <UiField
              label="TCP Fast Open · fast-open"
              :model-value="entry.opt.fastOpen || ''"
              :options="TRI_STATE_OPTIONS"
              compact
              @update:model-value="setOpt(entry.sub.id, 'fastOpen', $event)"
            />
            <UiField
              label="VMess AEAD · vmess-aead"
              :model-value="entry.opt.vmessAead || ''"
              :options="TRI_STATE_OPTIONS"
              compact
              @update:model-value="setOpt(entry.sub.id, 'vmessAead', $event)"
            />
            <UiField
              label="屏蔽 QUIC · block-quic"
              :model-value="entry.opt.blockQuic || ''"
              :options="TRI_STATE_OPTIONS"
              compact
              @update:model-value="setOpt(entry.sub.id, 'blockQuic', $event)"
            />
            <UiField
              label="资源解析器 · parser-enabled"
              :model-value="entry.opt.parserEnabled || ''"
              :options="TRI_STATE_OPTIONS"
              compact
              @update:model-value="setOpt(entry.sub.id, 'parserEnabled', $event)"
            />
          </div>

          <UiDisclosure
            :disclosure-key="`rp-adv-${entry.sub.id}`"
            title="更多原生参数"
          >
            <UiField
              label="额外参数（每行 key=value）"
              :model-value="entry.opt.extraParams || ''"
              area
              auto-grow
              mono
              :rows="2"
              wide
              placeholder="例如：skip-cert-verify=true"
              @update:model-value="setOpt(entry.sub.id, 'extraParams', $event, { typing: true })"
              @commit="store.endEditGroup()"
            />
          </UiDisclosure>
        </template>

        <!-- Quantumult X [server_remote] visual parameters -->
        <template v-else-if="client === 'quantumultx'">
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <UiField
              label="更新间隔（秒）· update-interval"
              :model-value="entry.opt.updateInterval ?? ''"
              type="number"
              placeholder="默认（如 86400）"
              @update:model-value="setOpt(entry.sub.id, 'updateInterval', $event, { typing: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              label="出口接口 / 策略 · via-interface"
              :model-value="entry.opt.viaInterface || ''"
              placeholder="如 %TUN%（可选）"
              @update:model-value="setOpt(entry.sub.id, 'viaInterface', $event, { typing: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              label="图标地址 · img-url"
              :model-value="entry.opt.imgUrl || ''"
              wide
              placeholder="https://...（可选）"
              @update:model-value="setOpt(entry.sub.id, 'imgUrl', $event, { typing: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              label="节点名过滤正则 · server-tag-regex"
              :model-value="entry.opt.serverTagRegex || ''"
              wide
              placeholder="可选正则"
              @update:model-value="setOpt(entry.sub.id, 'serverTagRegex', $event, { typing: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              label="资源解析器 · opt-parser"
              :model-value="entry.opt.optParser || ''"
              :options="TRI_STATE_OPTIONS"
              compact
              @update:model-value="setOpt(entry.sub.id, 'optParser', $event)"
            />
            <UiField
              label="UDP 转发 · udp-relay"
              :model-value="entry.opt.udpRelay || ''"
              :options="TRI_STATE_OPTIONS"
              compact
              @update:model-value="setOpt(entry.sub.id, 'udpRelay', $event)"
            />
            <UiField
              label="TCP Fast Open · fast-open"
              :model-value="entry.opt.fastOpen || ''"
              :options="TRI_STATE_OPTIONS"
              compact
              @update:model-value="setOpt(entry.sub.id, 'fastOpen', $event)"
            />
          </div>

          <UiDisclosure
            :disclosure-key="`rp-adv-${entry.sub.id}`"
            title="更多原生参数"
          >
            <UiField
              label="额外参数（每行 key=value）"
              :model-value="entry.opt.extraParams || ''"
              area
              auto-grow
              mono
              :rows="2"
              wide
              placeholder="例如：insert=false"
              @update:model-value="setOpt(entry.sub.id, 'extraParams', $event, { typing: true })"
              @commit="store.endEditGroup()"
            />
          </UiDisclosure>
        </template>
      </UiEntryCard>
    </UiEntryList>
  </div>
</template>

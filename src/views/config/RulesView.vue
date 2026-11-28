<script setup>
import { computed } from "vue";
import { useStudio } from "@/stores";
import {
  CLIENTS,
  SINGBOX_ROUTE_ACTIONS,
  SINGBOX_SNIFF_PROTOCOLS,
  configuredRuleSources,
  fileTag,
  isEntryEnabled,
  lines,
  ruleTypeField,
  ruleTypeLabel,
  ruleTypesFor,
  singboxRuleAction,
} from "@/shared/model.js";
import { ruleDisplayName, withAddRow } from "@/utils/format-label.js";
import { isRemoteFragment } from "@/utils/remote.js";
import { readUpload } from "@/utils/backup.js";
import SectionHeader from "@/components/studio/SectionHeader.vue";
import UiTabs from "@/components/ui/UiTabs.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiField from "@/components/ui/UiField.vue";
import UiMultiSelect from "@/components/ui/UiMultiSelect.vue";
import FormattedLabel from "@/components/ui/FormattedLabel.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiDisclosure from "@/components/ui/UiDisclosure.vue";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiAddRow from "@/components/ui/UiAddRow.vue";
import CodeEditor from "@/components/studio/CodeEditor.vue";
import NativeExtensionsPanel from "@/components/studio/NativeExtensionsPanel.vue";

const store = useStudio();
const client = computed(() => store.state.project.client);
const c = computed(() => store.cfg.value);
const rt = computed(() => (c.value.route ??= {}));
const hasOnline = computed(() => client.value !== "xray");
const canRenameTags = computed(() => Boolean(CLIENTS[client.value]?.ruleSetNames));
const types = computed(() => ruleTypesFor(client.value));

const activeTab = computed({
  get: () =>
    hasOnline.value ? store.currentTab("rules", "arrange") : "arrange",
  set: (v) => store.setTab("rules", v),
});

const isRemote = (item) => isRemoteFragment(item, "rules");
const isLocal = (item) => !isRemote(item);

const onlineSources = computed(() => configuredRuleSources(c.value));
const hasRemoteFragments = computed(() =>
  (c.value.nativeExtensionEntries?.rules || []).some(isRemote),
);

const finalPolicyOptions = computed(() =>
  store.policies({ excludeReject: client.value === "singbox" }),
);

const ruleDownloadOptions = computed(() =>
  store.policies({ excludeReject: true }),
);

const defaultDomainResolverOptions = computed(() =>
  (c.value.dns?.servers || [])
    .filter((s) => s.type !== "fakeip")
    .map((s) => s.tag),
);

const singboxOutboundOptions = computed(() =>
  store.policies({ excludeReject: true }),
);

const singboxDnsServerOptions = computed(() =>
  (c.value.dns?.servers || []).map((s) => s.tag),
);

const ruleAddPos = computed(() =>
  store.addPosition("rules", c.value.rules.length, 0),
);

const ruleEntries = computed(() =>
  withAddRow(c.value.rules, ruleAddPos.value, (r) =>
    r.type === "custom" ? `custom:${r.id}` : r.id,
  ),
);

function typeOptionsFor(rule) {
  const base =
    client.value === "singbox"
      ? [...types.value, ["all", ruleTypeLabel("all", "singbox")]]
      : types.value;
  return base.some(([t]) => t === rule.type)
    ? base
    : [[rule.type, ruleTypeLabel(rule.type, client.value)], ...base];
}

function ruleAction(rule) {
  if (rule?.action === "") return "route";
  return singboxRuleAction(rule);
}

function ruleActionValue(rule) {
  if (rule?.action !== undefined) return rule.action || "";
  if (rule?.policy === "REJECT") return "reject";
  if (rule?.nativeRule?.action) return String(rule.nativeRule.action);
  return "";
}

function setRuleAction(rule, nextAction) {
  rule.action = nextAction || "";
  if (rule.nativeRule && "action" in rule.nativeRule) {
    delete rule.nativeRule.action;
  }
  if (!rule.action || rule.action === "route") {
    const allowed = singboxOutboundOptions.value;
    if (!rule.policy || rule.policy === "REJECT" || !allowed.includes(rule.policy)) {
      rule.policy = c.value.final || allowed[0] || "DIRECT";
    }
  } else if (rule.action === "bypass") {
    if (rule.policy === "REJECT") rule.policy = "";
  }
  store.save({ markCustom: true });
}

function ruleTargetBadge(r) {
  if (client.value === "singbox") {
    const act = ruleAction(r);
    if (act === "route") return r.policy || "";
    if (act === "bypass") return r.policy ? `bypass · ${r.policy}` : "bypass";
    return act;
  }
  return r.policy || "";
}

function ruleSummary(r, idx) {
  const enabled = isEntryEnabled(c.value, "rules", r, idx);
  const displayName = ruleDisplayName(r, client.value);
  let val =
    r.type === "ruleset"
      ? r.sources.map((f) => f.tag || f.name || f.path).join(", ")
      : r.type === "all"
        ? ""
        : r.values || JSON.stringify(r.nativeRule || {});
  val = String(val).replace(/\s+/g, " ").trim();
  const count = r.type === "ruleset" ? r.sources.length : 0;
  // Avoid repeating single-value content identically when it already serves as the title
  const content =
    val === displayName ? "" : `${count > 1 ? `${count} 个规则集 · ` : ""}${val}`;
  if (!enabled) return content ? `${content} · 已停用` : "已停用";
  return content;
}

function toggleRename(ruleId) {
  if (store.state.renamingRuleIds.has(ruleId)) {
    store.state.renamingRuleIds.delete(ruleId);
  } else {
    store.state.renamingRuleIds.add(ruleId);
  }
}

function removeSource(rule, idx) {
  rule.sources.splice(idx, 1);
  if (!rule.sources.length) store.state.renamingRuleIds.delete(rule.id);
  store.save({ markCustom: true });
}

async function importRuleFragment() {
  const ext = CLIENTS[client.value].ext;
  const text = await readUpload(
    ext === "yaml" ? ".yaml,.yml,.txt" : `.${ext},.txt`,
  );
  if (text !== null) {
    store.addRuleAt(ruleAddPos.value, "custom", text);
  }
}
</script>

<template>
  <div class="space-y-4">
    <SectionHeader title="分流规则" />

    <UiTabs
      v-if="hasOnline"
      v-model="activeTab"
      aria-label="规则配置"
      :tabs="[
        ['arrange', '规则编排'],
        ['online', '在线规则集'],
      ]"
    >
      <template v-if="activeTab === 'online'" #actions>
        <UiButton
          variant="soft-primary"
          size="sm"
          @click="store.openRulePicker(null)"
        >
          <UiIcon name="plus" :size="14" />
          <span>添加</span>
        </UiButton>
      </template>
    </UiTabs>

    <div :key="activeTab" class="animate-studio-tab space-y-3">
      <!-- Online rulesets tab -->
      <template v-if="activeTab === 'online'">
        <div
          v-if="onlineSources.length"
          class="studio-tray"
        >
          <UiEntryList
            tag="ul"
            class="m-0 list-none overflow-hidden rounded-lg border border-line/70 bg-surface p-0 text-sm shadow-card"
          >
            <li
              v-for="file in onlineSources"
              :key="file.url"
              class="flex min-h-10 items-center gap-2.5 border-t border-line-subtle px-3 py-1.5 transition-colors duration-150 ease-studio first:border-t-0 hover:bg-hover/45"
            >
              <span class="studio-ext-tag">
                <span>{{ file.ext }}</span>
              </span>
              <strong
                :title="file.path || file.name"
                class="max-w-[45%] min-w-0 flex-initial truncate font-semibold text-ink-strong"
              >
                {{ file.name || file.tag || file.path }}
              </strong>
              <a
                v-if="/^https?:\/\//i.test(file.url)"
                :href="file.url"
                :title="file.url"
                target="_blank"
                rel="noopener noreferrer"
                class="min-w-0 flex-1 truncate text-left text-xs text-muted transition-colors duration-150 hover:text-accent hover:underline"
              >
                {{ file.url }}
              </a>
              <small
                v-else
                :title="file.url"
                class="min-w-0 flex-1 truncate text-left text-xs text-muted"
              >
                {{ file.url }}
              </small>
            </li>
          </UiEntryList>
        </div>

        <div
          v-else-if="!hasRemoteFragments"
          class="studio-empty"
        >
          还没有在线规则集。点击右上角的「添加」，从仓库选择文件。
        </div>

        <NativeExtensionsPanel
          section-key="rules"
          title="远程规则"
          :filter-fn="isRemote"
        />
      </template>

      <!-- Rule arrangement tab -->
      <template v-else>
        <section class="studio-panel p-3.5">
          <div class="flex flex-wrap items-center gap-x-5 gap-y-2.5">
            <div class="min-w-[260px] flex-1 sm:max-w-xs">
              <UiField
                :label="client === 'xray' ? '默认出站 · final' : '未命中以上规则'"
                :model-value="c.final"
                :options="finalPolicyOptions"
                dropdown
                inline
                @update:model-value="c.final = $event"
                @commit="store.save({ markCustom: true })"
              />
            </div>

            <div v-if="client === 'singbox'" class="min-w-[260px] flex-1 sm:max-w-xs">
              <UiField
                label="规则集下载"
                :model-value="c.ruleDownload || 'PROXY'"
                :options="ruleDownloadOptions"
                dropdown
                inline
                @update:model-value="c.ruleDownload = $event"
                @commit="store.save({ markCustom: true })"
              />
            </div>

            <UiField
              v-if="client === 'xray'"
              label="域名策略 · domainStrategy"
              :model-value="c.routing?.domainStrategy || 'AsIs'"
              :options="['AsIs', 'IPIfNonMatch', 'IPOnDemand']"
              inline
              compact
              @update:model-value="(c.routing ??= {}).domainStrategy = $event"
              @commit="store.save({ markCustom: true })"
            />
          </div>

          <UiDisclosure
            v-if="client === 'singbox'"
            disclosure-key="singbox-route-options"
            title="路由全局选项 · route"
          >
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <UiField
                label="默认域名解析器 · default_domain_resolver"
                :model-value="rt.defaultDomainResolver || ''"
                :options="defaultDomainResolverOptions"
                dropdown
                clearable
                placeholder="自动选择首个非 FakeIP 服务器"
                @update:model-value="rt.defaultDomainResolver = $event"
                @commit="store.save({ markCustom: true })"
              />
              <UiField
                label="默认出站网卡 · default_interface"
                :model-value="rt.defaultInterface"
                placeholder="留空自动检测"
                @update:model-value="rt.defaultInterface = $event"
                @typing="store.saveTyping('route.defaultInterface', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
              <UiField
                label="默认网络策略 · default_network_strategy"
                :model-value="rt.defaultNetworkStrategy || ''"
                :options="[
                  ['default', 'default'],
                  ['fallback', 'fallback'],
                  ['hybrid', 'hybrid'],
                ]"
                inline
                omit-value="default"
                @update:model-value="rt.defaultNetworkStrategy = $event"
                @commit="store.save({ markCustom: true })"
              />
            </div>
            <UiToggleRow
              label="自动检测网卡 · auto_detect_interface"
              :model-value="rt.autoDetectInterface !== false"
              @update:model-value="rt.autoDetectInterface = $event; store.save({ markCustom: true })"
            />
            <UiToggleRow
              label="匹配进程 · find_process"
              :model-value="Boolean(rt.findProcess)"
              @update:model-value="rt.findProcess = $event; store.save({ markCustom: true })"
            />
            <UiToggleRow
              label="覆盖 Android VPN · override_android_vpn"
              :model-value="Boolean(rt.overrideAndroidVpn)"
              @update:model-value="rt.overrideAndroidVpn = $event; store.save({ markCustom: true })"
            />
          </UiDisclosure>
        </section>

        <section class="studio-tray flex flex-col gap-2">
          <UiEntryList class="flex flex-col gap-2">
            <template v-for="entry in ruleEntries">
              <UiAddRow
                v-if="entry.isAdd"
                :key="entry.key"
                sort-zone="rules"
                :add-index="ruleAddPos"
                aria-label="在此添加规则"
                show-fragment-menu
                @add="store.openModal('add-item', '添加分流规则', { target: 'rule', index: ruleAddPos })"
                @add-custom="store.addRuleAt(ruleAddPos, 'custom', '')"
                @import-fragment="importRuleFragment"
              />

              <!-- Custom fragment rule -->
              <UiEntryCard
                v-else-if="entry.item.type === 'custom'"
                :key="entry.key"
                kind="rules"
                :item-id="entry.item.id"
                :name="ruleDisplayName(entry.item, client)"
                :type-badge="ruleTypeField('custom', client)"
                :disabled="!isEntryEnabled(c, 'rules', entry.item, entry.idx)"
                sort-zone="rules"
                :sort-index="entry.idx"
              >
                <template #controls>
                  <UiSwitch
                    :model-value="Boolean(entry.item.enabled)"
                    label="启用规则"
                    @update:model-value="entry.item.enabled = $event; store.save({ markCustom: true })"
                  />
                  <UiButton
                    variant="danger"
                    size="xs"
                    icon-only
                    title="删除"
                    aria-label="删除规则"
                    @click="store.deleteRule(entry.item.id)"
                  >
                    <UiIcon name="trash" :size="14" />
                  </UiButton>
                </template>

                <UiField
                  label="条目名称（选填）"
                  :model-value="entry.item.name"
                  @update:model-value="entry.item.name = $event"
                  @typing="store.saveTyping(`rule-name:${entry.item.id}`, { markCustom: true })"
                  @commit="store.endEditGroup()"
                />
                <div class="space-y-1.5">
                  <span class="block text-sm font-medium text-ink">配置片段</span>
                  <CodeEditor
                    :model-value="entry.item.values"
                    :format="CLIENTS[client].ext"
                    scope="rule"
                    section="rules"
                    :rows="4"
                    @update:model-value="entry.item.values = $event"
                    @typing="store.saveTyping(`rule-val:${entry.item.id}`, { markCustom: true })"
                  />
                </div>
              </UiEntryCard>

              <!-- Structured rule with 3-segment flex layout (never truncating target policy) -->
              <UiEntryCard
                v-else
                :key="entry.key"
                kind="rules"
                :item-id="entry.item.id"
                :name="ruleDisplayName(entry.item, client)"
                :name-badge="
                  entry.item.type === 'ruleset' && entry.item.sources.length > 1
                    ? `+${entry.item.sources.length - 1}`
                    : ''
                "
                :type-badge="ruleTypeField(entry.item.type, client)"
                :preview="ruleSummary(entry.item, entry.idx)"
                :target-badge="ruleTargetBadge(entry.item)"
                :disabled="!isEntryEnabled(c, 'rules', entry.item, entry.idx)"
                sort-zone="rules"
                :sort-index="entry.idx"
              >
                <template #controls>
                  <UiSwitch
                    :model-value="Boolean(entry.item.enabled)"
                    label="启用规则"
                    @update:model-value="entry.item.enabled = $event; store.save({ markCustom: true })"
                  />
                  <UiButton
                    variant="danger"
                    size="xs"
                    icon-only
                    title="删除"
                    aria-label="删除规则"
                    @click="store.deleteRule(entry.item.id)"
                  >
                    <UiIcon name="trash" :size="14" />
                  </UiButton>
                </template>

                <!-- sing-box 1.15 rule editor with optional action field -->
                <template v-if="client === 'singbox'">
                  <div class="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
                    <UiField
                      label="匹配类型"
                      :model-value="entry.item.type"
                      :options="typeOptionsFor(entry.item)"
                      dropdown
                      @update:model-value="entry.item.type = $event"
                      @commit="store.save({ markCustom: true })"
                    />
                    <UiField
                      label="动作 · action"
                      :model-value="ruleActionValue(entry.item)"
                      :options="SINGBOX_ROUTE_ACTIONS"
                      dropdown
                      clearable
                      placeholder="不填（默认路由）"
                      @update:model-value="setRuleAction(entry.item, $event)"
                    />

                    <UiField
                      v-if="ruleAction(entry.item) === 'route' || ruleAction(entry.item) === 'bypass'"
                      :label="ruleAction(entry.item) === 'bypass' ? '绕过出站 · outbound' : '目标策略 · outbound'"
                      :model-value="entry.item.policy === 'REJECT' ? '' : entry.item.policy || ''"
                      :options="singboxOutboundOptions"
                      dropdown
                      wide
                      :clearable="ruleAction(entry.item) === 'bypass'"
                      :placeholder="ruleAction(entry.item) === 'bypass' ? '不指定（默认）' : '选择目标策略'"
                      @update:model-value="entry.item.policy = $event"
                      @commit="store.save({ markCustom: true })"
                    />

                    <UiField
                      v-else-if="ruleAction(entry.item) === 'reject'"
                      label="拒绝方式 · method"
                      :model-value="entry.item.rejectMethod || ''"
                      :options="['default', 'drop', 'reply']"
                      omit-value="default"
                      inline
                      compact
                      @update:model-value="entry.item.rejectMethod = $event"
                      @commit="store.save({ markCustom: true })"
                    />

                    <template v-else-if="ruleAction(entry.item) === 'sniff'">
                      <div class="flex min-w-0 flex-col gap-1.5">
                        <div class="inline-flex flex-wrap items-baseline gap-x-1 text-sm leading-snug font-medium text-ink">
                          <FormattedLabel text="嗅探协议 · sniffer" />
                        </div>
                        <UiMultiSelect
                          :model-value="lines(entry.item.sniffer)"
                          :options="SINGBOX_SNIFF_PROTOCOLS"
                          placeholder="留空嗅探全部协议"
                          aria-label="嗅探协议"
                          @update:model-value="entry.item.sniffer = ($event || []).join('\n'); store.save({ markCustom: true })"
                        />
                      </div>
                      <UiField
                        label="嗅探超时 · timeout"
                        :model-value="entry.item.actionTimeout"
                        placeholder="例如 300ms（可选）"
                        @update:model-value="entry.item.actionTimeout = $event"
                        @typing="store.saveTyping(`rule-to:${entry.item.id}`, { markCustom: true })"
                        @commit="store.endEditGroup()"
                      />
                    </template>

                    <template v-else-if="ruleAction(entry.item) === 'resolve'">
                      <UiField
                        label="DNS 服务器 · server"
                        :model-value="entry.item.resolveServer || ''"
                        :options="singboxDnsServerOptions"
                        dropdown
                        clearable
                        placeholder="使用默认解析器"
                        @update:model-value="entry.item.resolveServer = $event"
                        @commit="store.save({ markCustom: true })"
                      />
                      <UiField
                        label="解析策略 · strategy"
                        :model-value="entry.item.resolveStrategy || ''"
                        :options="['as_is', 'prefer_ipv4', 'prefer_ipv6', 'ipv4_only', 'ipv6_only']"
                        dropdown
                        clearable
                        placeholder="默认 (as_is)"
                        @update:model-value="entry.item.resolveStrategy = $event"
                        @commit="store.save({ markCustom: true })"
                      />
                    </template>
                  </div>

                  <UiToggleRow
                    v-if="ruleAction(entry.item) === 'reject'"
                    label="禁用自动丢弃 · no_drop"
                    :model-value="Boolean(entry.item.noDrop)"
                    @update:model-value="entry.item.noDrop = $event; store.save({ markCustom: true })"
                  />
                </template>

                <!-- Other clients: type + policy -->
                <div v-else class="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
                  <UiField
                    label="匹配类型"
                    :model-value="entry.item.type"
                    :options="typeOptionsFor(entry.item)"
                    dropdown
                    @update:model-value="entry.item.type = $event"
                    @commit="store.save({ markCustom: true })"
                  />
                  <UiField
                    label="目标策略"
                    :model-value="entry.item.policy"
                    :options="store.policies()"
                    dropdown
                    @update:model-value="entry.item.policy = $event"
                    @commit="store.save({ markCustom: true })"
                  />
                </div>

                <!-- Ruleset chips / rename editor (flat style matching PolicyMembersEditor) -->
                <div
                  v-if="entry.item.type === 'ruleset'"
                  class="flex min-w-0 flex-col gap-2"
                >
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="inline-flex items-center gap-1.5 text-sm font-medium text-ink">
                      <span>已选规则集</span>
                      <span
                        v-if="entry.item.sources.length"
                        class="rounded-sm bg-canvas px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium text-muted tabular-nums"
                      >
                        {{ entry.item.sources.length }}
                      </span>
                    </div>
                    <div class="flex flex-none items-center gap-1.5">
                      <UiButton
                        v-if="canRenameTags && entry.item.sources.length"
                        variant="ghost"
                        size="xs"
                        @click="toggleRename(entry.item.id)"
                      >
                        <UiIcon name="edit" :size="12" />
                        <span>
                          {{
                            store.state.renamingRuleIds.has(entry.item.id)
                              ? "完成重命名"
                              : "重命名标签"
                          }}
                        </span>
                      </UiButton>
                      <UiButton
                        variant="soft-primary"
                        size="xs"
                        @click="store.openRulePicker(entry.item.id)"
                      >
                        <UiIcon name="plus" :size="13" />
                        <span>选择规则集</span>
                      </UiButton>
                    </div>
                  </div>

                  <div
                    v-if="canRenameTags && entry.item.sources.length && store.state.renamingRuleIds.has(entry.item.id)"
                    class="space-y-1.5"
                  >
                    <div
                      v-for="(f, j) in entry.item.sources"
                      :key="f.url"
                      class="flex items-center gap-2"
                    >
                      <input
                        :id="`rs-tag-${entry.item.id}-${j}`"
                        :name="`rs-tag-${entry.item.id}-${j}`"
                        type="text"
                        :value="f.tag || f.name || fileTag(f)"
                        :aria-label="`规则集名称 ${j + 1}`"
                        placeholder="规则集标签"
                        class="studio-input min-h-8 w-52 font-mono text-xs"
                        @input="
                          f.tag = $event.target.value;
                          store.saveTyping(`rs-tag:${entry.item.id}:${j}`, { markCustom: true });
                        "
                        @blur="store.endEditGroup()"
                      />
                      <small
                        :title="f.path || f.name || f.url"
                        class="min-w-0 flex-1 truncate text-xs text-muted"
                      >
                        {{ f.name || f.path }}
                      </small>
                      <UiButton
                        variant="danger"
                        size="xs"
                        icon-only
                        aria-label="移除规则集"
                        @click="removeSource(entry.item, j)"
                      >
                        <UiIcon name="close" :size="13" />
                      </UiButton>
                    </div>
                  </div>

                  <UiEntryList v-else-if="entry.item.sources.length" class="flex flex-wrap gap-1.5">
                    <span
                      v-for="(f, j) in entry.item.sources"
                      :key="f.url"
                      class="inline-flex min-h-7 max-w-full items-center gap-1 rounded-md border border-line/70 bg-canvas/75 py-0.5 pr-1 pl-2.5 text-xs font-medium text-ink-strong transition-colors duration-150 ease-studio hover:border-line-control dark:border-white/[0.08] dark:bg-control/80"
                    >
                      <button
                        v-if="canRenameTags"
                        type="button"
                        :title="`${f.path || f.url}（点击可重命名标签）`"
                        class="min-w-0 truncate text-left hover:text-accent hover:underline hover:underline-offset-2"
                        @click="toggleRename(entry.item.id)"
                      >
                        {{ f.tag || f.name || fileTag(f) }}
                      </button>
                      <span v-else :title="f.path || f.url" class="min-w-0 truncate">
                        {{ f.name || f.path }}
                      </span>
                      <button
                        type="button"
                        aria-label="移除规则集"
                        class="inline-flex size-5 flex-none items-center justify-center rounded-sm text-muted transition-colors duration-150 ease-studio hover:bg-danger-soft hover:text-danger"
                        @click="removeSource(entry.item, j)"
                      >
                        <UiIcon name="close" :size="12" />
                      </button>
                    </span>
                  </UiEntryList>
                  <p v-else class="text-xs text-muted">
                    尚未选择规则集，点击右上角「选择规则集」添加。
                  </p>
                </div>

                <p v-else-if="entry.item.type === 'all'" class="text-xs text-muted">
                  不限定匹配条件，对所有经过此位置的流量执行选定动作（常用于 sniff / resolve）。
                </p>

                <UiField
                  v-else
                  label="匹配值（每行一个）"
                  :model-value="entry.item.values"
                  area
                  auto-grow
                  mono
                  :rows="2"
                  wide
                  @update:model-value="entry.item.values = $event"
                  @typing="store.saveTyping(`rule-val:${entry.item.id}`, { markCustom: true })"
                  @commit="store.endEditGroup()"
                />
              </UiEntryCard>
            </template>
          </UiEntryList>

          <div
            v-if="!c.rules.length"
            class="py-6 text-center text-sm text-muted"
          >
            没有分流规则。可通过“在此添加”创建规则{{ hasOnline ? "，或从仓库选择规则集" : "" }}。
          </div>

          <NativeExtensionsPanel
            section-key="rules"
            title="分流规则"
            :filter-fn="isLocal"
            embedded
          />
        </section>
      </template>
    </div>
  </div>
</template>

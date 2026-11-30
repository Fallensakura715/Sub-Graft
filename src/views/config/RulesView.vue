<script setup>
import { computed } from "vue";
import { useStudio } from "@/stores";
import {
  CLIENTS,
  SINGBOX_ROUTE_ACTIONS,
  SINGBOX_SNIFF_PROTOCOLS,
  configuredRuleSources,
  entryStateKey,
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
import RuleSourcesEditor from "@/components/studio/RuleSourcesEditor.vue";

const store = useStudio();
const client = computed(() => store.state.project.client);
const c = computed(() => store.cfg.value);
const rt = computed(() => c.value.route || {});
const hasOnline = computed(() => client.value !== "xray");
const types = computed(() => ruleTypesFor(client.value));

function updateRoute(key, value) {
  (c.value.route ??= {})[key] = value;
}

function toggleRuleEnabled(item, idx, checked) {
  const next = Boolean(checked);
  item.enabled = next;
  const key = entryStateKey("rules", item, idx);
  if (next && c.value.entryEnabled && Object.hasOwn(c.value.entryEnabled, key)) {
    delete c.value.entryEnabled[key];
  }
  store.save({ markCustom: true });
}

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
  ).map((entry) => {
    if (entry.isAdd) return entry;
    const r = entry.item;
    const enabled = isEntryEnabled(c.value, "rules", r, entry.idx);
    const displayName = ruleDisplayName(r, client.value);
    const typeField = ruleTypeField(r.type, client.value);
    if (r.type === "custom") {
      return { ...entry, enabled, displayName, typeField };
    }
    const action = client.value === "singbox" ? ruleAction(r) : "";
    const actionValue = client.value === "singbox" ? ruleActionValue(r) : "";
    const targetBadge =
      client.value === "singbox"
        ? action === "route"
          ? r.policy || ""
          : action === "bypass"
            ? r.policy
              ? `bypass · ${r.policy}`
              : "bypass"
            : action
        : r.policy || "";
    const nameBadge =
      r.type === "ruleset" && r.sources.length > 1
        ? `+${r.sources.length - 1}`
        : "";
    return {
      ...entry,
      enabled,
      displayName,
      typeField,
      action,
      actionValue,
      targetBadge,
      nameBadge,
      summary: ruleSummary(r, enabled, displayName),
    };
  }),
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

function setRuleClashMode(rule, value) {
  (rule.nativeRule ??= {}).clash_mode = value;
  store.saveTyping(`rule-mode:${rule.id}`, { markCustom: true });
}

function ruleSummary(r, enabled, displayName) {
  let val =
    r.type === "ruleset"
      ? r.sources.map((f) => f.tag || f.name || f.path).join(", ")
      : r.type === "all"
        ? ""
        : r.values || JSON.stringify(r.nativeRule || {});
  val = String(val).replace(/\s+/g, " ").trim();
  // Avoid repeating single-value content identically when it already serves as the title
  const content = val === displayName ? "" : val;
  if (!enabled) return content ? `${content} · 已停用` : "已停用";
  return content;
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

    <Transition name="studio-tab" mode="out-in">
      <!-- Online rulesets tab -->
      <div v-if="activeTab === 'online'" key="online">
        <div>
          <UiEntryList
            tag="ul"
            :class="[
              'm-0 list-none p-0 text-sm',
              onlineSources.length
                ? 'rounded-lg border border-line/70 bg-surface shadow-card'
                : '',
            ]"
          >
            <li
              v-for="(file, idx) in onlineSources"
              :key="file.url"
              :class="[
                'flex min-h-10 items-center gap-2.5 px-3 py-1.5 transition-colors duration-150 ease-studio hover:bg-hover/45',
                idx > 0 ? 'border-t border-line-subtle' : 'rounded-t-lg',
                idx === onlineSources.length - 1 ? 'rounded-b-lg' : '',
              ]"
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
            <li
              v-if="!onlineSources.length && !hasRemoteFragments"
              key="empty"
              class="studio-empty"
            >
              还没有在线规则集。点击右上角的「添加」，从仓库选择文件。
            </li>
          </UiEntryList>
        </div>

        <NativeExtensionsPanel
          section-key="rules"
          title="远程规则"
          :filter-fn="isRemote"
          :class="onlineSources.length ? 'mt-3' : ''"
        />
      </div>

      <!-- Rule arrangement tab -->
      <div v-else key="arrange" class="space-y-3">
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
                @update:model-value="updateRoute('defaultDomainResolver', $event)"
                @commit="store.save({ markCustom: true })"
              />
              <UiField
                label="默认出站网卡 · default_interface"
                :model-value="rt.defaultInterface"
                placeholder="留空自动检测"
                @update:model-value="updateRoute('defaultInterface', $event)"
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
                @update:model-value="updateRoute('defaultNetworkStrategy', $event)"
                @commit="store.save({ markCustom: true })"
              />
            </div>
            <UiToggleRow
              label="自动检测网卡 · auto_detect_interface"
              :model-value="rt.autoDetectInterface !== false"
              @update:model-value="updateRoute('autoDetectInterface', $event); store.save({ markCustom: true })"
            />
            <UiToggleRow
              label="匹配进程 · find_process"
              :model-value="Boolean(rt.findProcess)"
              @update:model-value="updateRoute('findProcess', $event); store.save({ markCustom: true })"
            />
            <UiToggleRow
              label="覆盖 Android VPN · override_android_vpn"
              :model-value="Boolean(rt.overrideAndroidVpn)"
              @update:model-value="updateRoute('overrideAndroidVpn', $event); store.save({ markCustom: true })"
            />
          </UiDisclosure>
        </section>

        <section class="flex flex-col gap-2">
          <UiEntryList class="flex flex-col gap-2">
            <template v-for="entry in ruleEntries" :key="entry.key">
              <UiAddRow
                v-if="entry.isAdd"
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
                kind="rules"
                :item-id="entry.item.id"
                :name="entry.displayName"
                :type-badge="entry.typeField"
                :disabled="!entry.enabled"
                sort-zone="rules"
                :sort-index="entry.idx"
              >
                <template #controls>
                  <UiSwitch
                    :model-value="entry.enabled"
                    label="启用规则"
                    @update:model-value="toggleRuleEnabled(entry.item, entry.idx, $event)"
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
                kind="rules"
                :item-id="entry.item.id"
                :name="entry.displayName"
                :name-badge="entry.nameBadge"
                :type-badge="entry.typeField"
                :preview="entry.summary"
                :target-badge="entry.targetBadge"
                :disabled="!entry.enabled"
                sort-zone="rules"
                :sort-index="entry.idx"
              >
                <template #controls>
                  <UiSwitch
                    :model-value="entry.enabled"
                    label="启用规则"
                    @update:model-value="toggleRuleEnabled(entry.item, entry.idx, $event)"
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
                      :model-value="entry.actionValue"
                      :options="SINGBOX_ROUTE_ACTIONS"
                      dropdown
                      clearable
                      placeholder="不填（默认路由）"
                      @update:model-value="setRuleAction(entry.item, $event)"
                    />

                    <UiField
                      v-if="entry.action === 'route' || entry.action === 'bypass'"
                      :label="entry.action === 'bypass' ? '绕过出站 · outbound' : '目标策略 · outbound'"
                      :model-value="entry.item.policy === 'REJECT' ? '' : entry.item.policy || ''"
                      :options="singboxOutboundOptions"
                      dropdown
                      inline
                      wide
                      :clearable="entry.action === 'bypass'"
                      :placeholder="entry.action === 'bypass' ? '不指定（默认）' : '选择目标策略'"
                      @update:model-value="entry.item.policy = $event"
                      @commit="store.save({ markCustom: true })"
                    />

                    <UiField
                      v-else-if="entry.action === 'reject'"
                      label="拒绝方式 · method"
                      :model-value="entry.item.rejectMethod || ''"
                      :options="['default', 'drop', 'reply']"
                      omit-value="default"
                      inline
                      compact
                      @update:model-value="entry.item.rejectMethod = $event"
                      @commit="store.save({ markCustom: true })"
                    />

                    <template v-else-if="entry.action === 'sniff'">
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

                    <template v-else-if="entry.action === 'resolve'">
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

                  <UiField
                    v-if="entry.item.type === 'ruleset'"
                    label="客户端模式 · clash_mode"
                    :model-value="entry.item.nativeRule?.clash_mode || ''"
                    placeholder="留空匹配所有模式"
                    @update:model-value="setRuleClashMode(entry.item, $event)"
                    @commit="store.endEditGroup()"
                  />

                  <UiToggleRow
                    v-if="entry.action === 'reject'"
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

                <RuleSourcesEditor v-if="entry.item.type === 'ruleset'" :rule="entry.item" />

                <p v-else-if="entry.item.type === 'all'" class="text-xs text-muted">
                  不限定匹配条件，对所有经过此位置的流量执行选定动作（常用于 sniff / resolve）。
                </p>

                <UiField
                  v-else
                  :label="client === 'singbox' && entry.item.type === 'clash_mode' ? '客户端模式 · clash_mode' : '匹配值（每行一个）'"
                  :model-value="entry.item.values"
                  :area="client !== 'singbox' || entry.item.type !== 'clash_mode'"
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
            <div
              v-if="!c.rules.length"
              key="empty"
              class="py-6 text-center text-sm text-muted"
            >
              没有分流规则。可通过“在此添加”创建规则{{ hasOnline ? "，或从仓库选择规则集" : "" }}。
            </div>
          </UiEntryList>

          <NativeExtensionsPanel
            section-key="rules"
            title="分流规则"
            :filter-fn="isLocal"
            embedded
          />
        </section>
      </div>
    </Transition>
  </div>
</template>

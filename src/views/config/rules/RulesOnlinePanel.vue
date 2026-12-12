<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import {
  CLIENTS,
  configuredRuleSources,
  extractUrlExtension,
  fileTag,
  inferBehavior,
  isEntryEnabled,
  isSingboxClient,
} from "@/shared/model.js";
import { isObjectConfig } from "@/shared/section-meta.js";
import { withAddRow } from "@/utils/format-label.js";
import { isRemoteFragment } from "@/utils/remote.js";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiAddRow from "@/components/ui/UiAddRow.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiField from "@/components/ui/UiField.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import NativeExtensionsPanel from "@/components/subgraft/NativeExtensionsPanel.vue";

const store = useSubGraft();
const { t } = useI18n();
const client = computed(() => store.state.project.client);
const c = computed(() => store.cfg.value);
const isObj = computed(() => isObjectConfig(client.value));
const isSb = computed(() => isSingboxClient(client.value));

const isRemote = (item) => isRemoteFragment(item, "rules");
const hasRemoteFragments = computed(() =>
  (c.value.nativeExtensionEntries?.rules || []).some(isRemote),
);

// --- Clash / sing-box / sing-box-lx: canonical ruleSources ---
const objectSources = computed(() => {
  if (!isObj.value) return [];
  if (Array.isArray(c.value.ruleSources)) {
    return c.value.ruleSources.map((item) => ({
      ...item,
      id: String(item.id || item.tag || item.url || ""),
    }));
  }
  return configuredRuleSources(c.value).map((item) => ({
    ...item,
    id: String(item.id || item.tag || item.url || ""),
  }));
});

const objectAddPos = computed(() =>
  store.addPosition("ruleSources", objectSources.value.length, 0),
);

const objectEntries = computed(() =>
  withAddRow(
    objectSources.value,
    objectAddPos.value,
    (item) => item.id || item.tag || item.url,
  ).map((entry) => {
    if (entry.isAdd) return entry;
    const item = entry.item;
    const enabled = isEntryEnabled(c.value, "ruleSources", item, entry.idx);
    const displayName =
      String(item.tag || item.name || "").trim() ||
      t("新在线规则集", "New Online Ruleset");
    const ext = String(item.ext || "").trim().toLowerCase();
    const typeBadge =
      item.format ||
      ext ||
      (client.value === "clash" ? "http" : "remote");
    const urlText = String(item.url || "").trim();
    const disabledText = t("已停用", "Disabled");
    const preview = !enabled
      ? urlText
        ? `${urlText} · ${disabledText}`
        : disabledText
      : urlText || t("点击展开填写规则集 URL", "Expand to enter ruleset URL");
    const targetBadge =
      client.value === "clash"
        ? item.behavior || inferBehavior(item.path || "")
        : item.downloadDetour || "";
    return {
      ...entry,
      enabled,
      displayName,
      typeBadge,
      preview,
      targetBadge,
    };
  }),
);

const clashBehaviorOptions = computed(() => [
  ["", t("自动推断", "Auto")],
  ["domain", t("domain（域名）", "domain")],
  ["ipcidr", t("ipcidr（IP CIDR）", "ipcidr")],
  ["classical", t("classical（通用规则）", "classical")],
]);

const clashFormatOptions = computed(() => [
  ["", t("自动推断", "Auto")],
  ["mrs", t("mrs（二进制）", "mrs (binary)")],
  ["yaml", "yaml"],
  ["text", t("text（纯文本）", "text")],
]);

const singboxFormatOptions = computed(() => [
  ["", t("自动推断", "Auto")],
  ["binary", t("binary（.srs）", "binary (.srs)")],
  ["source", t("source（.json）", "source (.json)")],
]);

const clashProxyOptions = computed(() => [
  "DIRECT",
  ...store.policies({ excludeReject: true }).filter((p) => p !== "DIRECT"),
]);

const singboxOutboundOptions = computed(() =>
  store.policies({ excludeReject: true }),
);

// --- Loon / Quantumult X / Shadowrocket: ruleset entries in c.rules ---
const iosOnlineItems = computed(() => {
  if (isObj.value) return [];
  const list = [];
  for (const [ruleIdx, rule] of (c.value.rules || []).entries()) {
    if (rule.type !== "ruleset") continue;
    const ruleEnabled = isEntryEnabled(c.value, "rules", rule, ruleIdx);
    const srcs = rule.sources || [];
    for (const [sourceIdx, source] of srcs.entries()) {
      const enabled = ruleEnabled && source?.enabled !== false;
      const cardId = `${rule.id}:${sourceIdx}`;
      const displayName =
        String(
          (CLIENTS[client.value]?.ruleSetNames ? source.tag : "") ||
            source.name ||
            rule.name ||
            source.tag ||
            "",
        ).trim() || t("新在线规则", "New Online Rule");
      const ext = String(source.ext || "").trim().toLowerCase();
      const typeBadge =
        ext ||
        (client.value === "quantumultx"
          ? "filter_remote"
          : client.value === "loon"
            ? "Remote Rule"
            : "RULE-SET");
      const urlText = String(source.url || "").trim();
      const disabledText = t("已停用", "Disabled");
      const preview = !enabled
        ? urlText
          ? `${urlText} · ${disabledText}`
          : disabledText
        : urlText || t("点击展开填写规则集 URL", "Expand to enter ruleset URL");
      list.push({
        cardId,
        rule,
        ruleIdx,
        source,
        sourceIdx,
        singleSource: srcs.length <= 1,
        enabled,
        displayName,
        typeBadge,
        preview,
        targetBadge: rule.policy || "",
      });
    }
  }
  return list;
});

const iosAddPos = computed(() =>
  store.addPosition("online-rules", iosOnlineItems.value.length, 0),
);

const iosEntries = computed(() =>
  withAddRow(iosOnlineItems.value, iosAddPos.value, (item) => item.cardId),
);

const policyOptions = computed(() => store.policies());

const triStateOptions = computed(() => [
  ["", t("默认", "Default")],
  ["true", t("开启", "On")],
  ["false", t("关闭", "Off")],
]);

function toggleIosOnlineItem(item, checked) {
  const next = Boolean(checked);
  if (item.singleSource) {
    if (next && item.source.enabled === false) {
      delete item.source.enabled;
    }
    store.toggleItemEnabled("rules", item.rule, item.ruleIdx, next);
    return;
  }
  if (next) {
    delete item.source.enabled;
    if (!isEntryEnabled(c.value, "rules", item.rule, item.ruleIdx)) {
      store.toggleItemEnabled("rules", item.rule, item.ruleIdx, true);
      return;
    }
  } else {
    item.source.enabled = false;
  }
  store.save({ markCustom: true });
}

function updateIosSourceUrl(item, rawUrl) {
  const url = String(rawUrl || "").trim();
  item.source.url = url;
  item.source.ext = extractUrlExtension(url);
  try {
    const pathname = new URL(url).pathname.replace(/^\/+/, "");
    if (pathname) item.source.path = pathname;
  } catch {
    if (url) item.source.path = url;
  }
  store.saveTyping(`online-rule-url:${item.cardId}`, { markCustom: true });
}

function updateIosSourceTag(item, rawTag) {
  const tag = String(rawTag || "").trim();
  if (CLIENTS[client.value]?.ruleSetNames) {
    item.source.tag = tag;
    item.source.name = tag;
    if (item.singleSource) item.rule.name = tag;
  } else {
    item.rule.name = tag;
    item.source.name = tag;
  }
  store.saveTyping(`online-rule-tag:${item.cardId}`, { markCustom: true });
}

function updateIosSourceField(item, field, value, { typing = false } = {}) {
  const clean = typeof value === "string" ? value.trim() : value;
  if (clean === "" || clean === undefined || clean === null) {
    delete item.source[field];
  } else {
    item.source[field] = clean;
  }
  if (typing) {
    store.saveTyping(`online-rule-${field}:${item.cardId}`, { markCustom: true });
  } else {
    store.save({ markCustom: true });
  }
}

function updateIosOptParser(item, value) {
  if (value === "true") item.source.optParser = true;
  else if (value === "false") item.source.optParser = false;
  else delete item.source.optParser;
  store.save({ markCustom: true });
}

function updateIosSourceMeta(item, value) {
  const parts = String(value || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (parts.length) item.source.sourceMeta = parts;
  else delete item.source.sourceMeta;
  store.saveTyping(`online-rule-meta:${item.cardId}`, { markCustom: true });
}

function updateIosRulePolicy(item, policy) {
  item.rule.policy = policy;
  store.save({ markCustom: true });
}

function updateIosRuleNoResolve(item, checked) {
  if (checked) item.rule.noResolve = true;
  else delete item.rule.noResolve;
  store.save({ markCustom: true });
}
</script>

<template>
  <div class="space-y-3">
    <!-- Clash / sing-box / sing-box-lx -->
    <section v-if="isObj" class="flex flex-col gap-2">
      <UiEntryList
        :aria-label="t('在线规则集列表', 'Online rulesets')"
        class="flex flex-col gap-2"
      >
        <template v-for="entry in objectEntries" :key="entry.key">
          <UiAddRow
            v-if="entry.isAdd"
            sort-zone="ruleSources"
            :add-index="objectAddPos"
            :label="t('在此添加自定义规则集', 'Add custom ruleset here')"
            :aria-label="t('在此添加在线规则集', 'Add online ruleset here')"
            @add="store.addRuleSource(objectAddPos)"
          />

          <UiEntryCard
            v-else
            kind="ruleSources"
            :item-id="entry.item.id"
            :name="entry.displayName"
            :type-badge="entry.typeBadge"
            :preview="entry.preview"
            :target-badge="entry.targetBadge"
            :disabled="!entry.enabled"
            sort-zone="ruleSources"
            :sort-index="entry.idx"
          >
            <template #controls>
              <UiSwitch
                :model-value="entry.enabled"
                :label="t('启用规则集', 'Enable ruleset')"
                @update:model-value="store.toggleRuleSource(entry.item.id, $event)"
              />
              <UiButton
                variant="danger"
                size="xs"
                icon-only
                :title="t('删除', 'Delete')"
                :aria-label="t('删除规则集', 'Delete ruleset')"
                @click="store.deleteRuleSource(entry.item.id)"
              >
                <UiIcon name="trash" :size="14" />
              </UiButton>
            </template>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <UiField
                :label="t('规则集标识 · tag', 'Ruleset Tag')"
                :model-value="entry.item.tag || ''"
                :placeholder="t('例如：Custom-Rules', 'e.g. Custom-Rules')"
                @update:model-value="
                  store.updateRuleSource(
                    entry.item.id,
                    { tag: $event },
                    { typingGroup: `rs-tag:${entry.item.id}` },
                  )
                "
                @commit="store.endEditGroup()"
              />
              <UiField
                :label="t('规则集地址 · url', 'Ruleset URL')"
                :model-value="entry.item.url || ''"
                wide
                :placeholder="
                  client === 'clash'
                    ? 'https://example.com/rules.mrs'
                    : 'https://example.com/rules.srs'
                "
                @update:model-value="
                  store.updateRuleSource(
                    entry.item.id,
                    { url: $event },
                    { typingGroup: `rs-url:${entry.item.id}` },
                  )
                "
                @commit="store.endEditGroup()"
              />

              <!-- Clash rule-provider options -->
              <template v-if="client === 'clash'">
                <UiField
                  :label="t('规则类型 · behavior', 'Behavior')"
                  :model-value="entry.item.behavior || ''"
                  :options="clashBehaviorOptions"
                  compact
                  @update:model-value="
                    store.updateRuleSource(entry.item.id, { behavior: $event })
                  "
                />
                <UiField
                  :label="t('文件格式 · format', 'Format')"
                  :model-value="entry.item.format || ''"
                  :options="clashFormatOptions"
                  compact
                  @update:model-value="
                    store.updateRuleSource(entry.item.id, { format: $event })
                  "
                />
                <UiField
                  :label="t('更新间隔（秒）· interval', 'Update Interval (s)')"
                  :model-value="entry.item.interval ?? ''"
                  type="number"
                  placeholder="86400"
                  @update:model-value="
                    store.updateRuleSource(
                      entry.item.id,
                      { interval: $event },
                      { typingGroup: `rs-int:${entry.item.id}` },
                    )
                  "
                  @commit="store.endEditGroup()"
                />
                <UiField
                  :label="t('拉取代理 · proxy', 'Fetch Proxy')"
                  :model-value="entry.item.proxy || ''"
                  :options="clashProxyOptions"
                  dropdown
                  clearable
                  :placeholder="t('默认直连', 'Direct by default')"
                  @update:model-value="
                    store.updateRuleSource(entry.item.id, { proxy: $event })
                  "
                />
                <UiField
                  :label="t('缓存路径 · path', 'Cache Path')"
                  :model-value="entry.item.cachePath || ''"
                  wide
                  :placeholder="`./rules/${entry.item.tag || fileTag(entry.item)}.${entry.item.ext || 'list'}`"
                  @update:model-value="
                    store.updateRuleSource(
                      entry.item.id,
                      { cachePath: $event },
                      { typingGroup: `rs-path:${entry.item.id}` },
                    )
                  "
                  @commit="store.endEditGroup()"
                />
              </template>

              <!-- sing-box / sing-box-lx route.rule_set options -->
              <template v-else-if="isSb">
                <UiField
                  :label="t('文件格式 · format', 'Format')"
                  :model-value="entry.item.format || ''"
                  :options="singboxFormatOptions"
                  compact
                  @update:model-value="
                    store.updateRuleSource(entry.item.id, { format: $event })
                  "
                />
                <UiField
                  :label="t('更新间隔 · update_interval', 'Update Interval')"
                  :model-value="entry.item.updateInterval || ''"
                  placeholder="1d"
                  @update:model-value="
                    store.updateRuleSource(
                      entry.item.id,
                      { updateInterval: $event },
                      { typingGroup: `rs-upd:${entry.item.id}` },
                    )
                  "
                  @commit="store.endEditGroup()"
                />
                <UiField
                  :label="t('下载出站 · http_client.detour', 'Download Detour')"
                  :model-value="entry.item.downloadDetour || ''"
                  :options="singboxOutboundOptions"
                  dropdown
                  clearable
                  wide
                  :placeholder="t('跟随全局规则下载策略', 'Follow global download policy')"
                  @update:model-value="
                    store.updateRuleSource(entry.item.id, { downloadDetour: $event })
                  "
                />
              </template>
            </div>

            <div
              v-if="/^https?:\/\//i.test(entry.item.url || '')"
              class="flex justify-end pt-1"
            >
              <a
                :href="entry.item.url"
                target="_blank"
                rel="noopener noreferrer"
                class="text-xs text-accent hover:underline"
              >
                {{ t("查看原文件 ↗", "Open Raw File ↗") }}
              </a>
            </div>
          </UiEntryCard>
        </template>

        <div
          v-if="!objectSources.length && !hasRemoteFragments"
          key="empty"
          class="py-6 text-center text-sm text-muted"
        >
          {{
            t(
              '还没有在线规则集。点击上方「在此添加」填入任意自定义 URL，或点击右上角「从仓库添加」。',
              'No online rulesets yet. Click "Add custom ruleset here" to enter any custom URL, or click "From Repo" above.',
            )
          }}
        </div>
      </UiEntryList>
    </section>

    <!-- Loon / Quantumult X / Shadowrocket -->
    <section v-else class="flex flex-col gap-2">
      <UiEntryList
        :aria-label="t('在线规则列表', 'Online rules')"
        class="flex flex-col gap-2"
      >
        <template v-for="entry in iosEntries" :key="entry.key">
          <UiAddRow
            v-if="entry.isAdd"
            sort-zone="online-rules"
            :add-index="iosAddPos"
            :label="t('在此添加在线规则', 'Add online rule here')"
            :aria-label="t('在此添加在线规则', 'Add online rule here')"
            @add="store.addOnlineRule(iosAddPos)"
          />

          <UiEntryCard
            v-else
            kind="online-rules"
            :item-id="entry.item.cardId"
            :name="entry.item.displayName"
            :type-badge="entry.item.typeBadge"
            :preview="entry.item.preview"
            :target-badge="entry.item.targetBadge"
            :disabled="!entry.item.enabled"
            sort-zone="online-rules"
            :sort-index="entry.idx"
          >
            <template #controls>
              <UiSwitch
                :model-value="entry.item.enabled"
                :label="t('启用在线规则', 'Enable online rule')"
                @update:model-value="toggleIosOnlineItem(entry.item, $event)"
              />
              <UiButton
                variant="danger"
                size="xs"
                icon-only
                :title="t('删除', 'Delete')"
                :aria-label="t('删除在线规则', 'Delete online rule')"
                @click="
                  store.deleteOnlineRuleSource(
                    entry.item.rule.id,
                    entry.item.sourceIdx,
                    entry.idx,
                  )
                "
              >
                <UiIcon name="trash" :size="14" />
              </UiButton>
            </template>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <UiField
                :label="
                  CLIENTS[client]?.ruleSetNames
                    ? t('规则标签 · tag', 'Rule Tag')
                    : t('规则名称', 'Rule Name')
                "
                :model-value="
                  CLIENTS[client]?.ruleSetNames
                    ? entry.item.source.tag || entry.item.source.name || ''
                    : entry.item.rule.name || ''
                "
                :placeholder="t('例如：自定义分流', 'e.g. Custom Rule')"
                @update:model-value="updateIosSourceTag(entry.item, $event)"
                @commit="store.endEditGroup()"
              />
              <UiField
                :label="
                  client === 'quantumultx'
                    ? t('命中策略 · force-policy', 'Force Policy')
                    : t('命中策略 · policy', 'Policy')
                "
                :model-value="entry.item.rule.policy || ''"
                :options="policyOptions"
                dropdown
                @update:model-value="updateIosRulePolicy(entry.item, $event)"
              />
              <UiField
                :label="t('规则集地址 · url', 'Ruleset URL')"
                :model-value="entry.item.source.url || ''"
                wide
                placeholder="https://example.com/rules.list"
                @update:model-value="updateIosSourceUrl(entry.item, $event)"
                @commit="store.endEditGroup()"
              />

              <!-- Loon [Remote Rule] options -->
              <template v-if="client === 'loon'">
                <UiField
                  :label="t('更新间隔（秒）· update-interval', 'Update Interval (s)')"
                  :model-value="entry.item.source.updateInterval ?? ''"
                  type="number"
                  placeholder="86400"
                  @update:model-value="
                    updateIosSourceField(entry.item, 'updateInterval', $event, { typing: true })
                  "
                  @commit="store.endEditGroup()"
                />
                <UiField
                  :label="t('图标地址 · img-url', 'Icon URL')"
                  :model-value="entry.item.source.imgUrl || ''"
                  :placeholder="t('https://...（可选）', 'https://... (optional)')"
                  @update:model-value="
                    updateIosSourceField(entry.item, 'imgUrl', $event, { typing: true })
                  "
                  @commit="store.endEditGroup()"
                />
                <UiField
                  :label="t('额外参数（每行 key=value）', 'Extra Parameters (key=value per line)')"
                  :model-value="(entry.item.source.sourceMeta || []).join('\n')"
                  area
                  auto-grow
                  mono
                  :rows="2"
                  wide
                  :placeholder="t('可选原生参数', 'Optional native parameters')"
                  @update:model-value="updateIosSourceMeta(entry.item, $event)"
                  @commit="store.endEditGroup()"
                />
              </template>

              <!-- Quantumult X [filter_remote] options -->
              <template v-else-if="client === 'quantumultx'">
                <UiField
                  :label="t('更新间隔（秒）· update-interval', 'Update Interval (s)')"
                  :model-value="entry.item.source.updateInterval ?? ''"
                  type="number"
                  placeholder="86400"
                  @update:model-value="
                    updateIosSourceField(entry.item, 'updateInterval', $event, { typing: true })
                  "
                  @commit="store.endEditGroup()"
                />
                <UiField
                  :label="t('资源解析器 · opt-parser', 'Resource Parser')"
                  :model-value="
                    entry.item.source.optParser === true
                      ? 'true'
                      : entry.item.source.optParser === false
                        ? 'false'
                        : ''
                  "
                  :options="triStateOptions"
                  compact
                  @update:model-value="updateIosOptParser(entry.item, $event)"
                />
                <UiField
                  :label="t('图标地址 · img-url', 'Icon URL')"
                  :model-value="entry.item.source.imgUrl || ''"
                  wide
                  :placeholder="t('https://...（可选）', 'https://... (optional)')"
                  @update:model-value="
                    updateIosSourceField(entry.item, 'imgUrl', $event, { typing: true })
                  "
                  @commit="store.endEditGroup()"
                />
                <UiField
                  :label="t('额外参数（每行 key=value）', 'Extra Parameters (key=value per line)')"
                  :model-value="(entry.item.source.sourceMeta || []).join('\n')"
                  area
                  auto-grow
                  mono
                  :rows="2"
                  wide
                  :placeholder="t('例如：update-interval=86400', 'Optional native parameters')"
                  @update:model-value="updateIosSourceMeta(entry.item, $event)"
                  @commit="store.endEditGroup()"
                />
              </template>

              <!-- Shadowrocket RULE-SET options -->
              <template v-else-if="client === 'shadowrocket'">
                <div class="sm:col-span-2">
                  <UiToggleRow
                    :label="t('跳过 DNS 解析 · no-resolve', 'Skip DNS Resolution (no-resolve)')"
                    :model-value="Boolean(entry.item.rule.noResolve)"
                    @update:model-value="updateIosRuleNoResolve(entry.item, $event)"
                  />
                </div>
              </template>
            </div>

            <div
              v-if="/^https?:\/\//i.test(entry.item.source.url || '')"
              class="flex justify-end pt-1"
            >
              <a
                :href="entry.item.source.url"
                target="_blank"
                rel="noopener noreferrer"
                class="text-xs text-accent hover:underline"
              >
                {{ t("查看原文件 ↗", "Open Raw File ↗") }}
              </a>
            </div>
          </UiEntryCard>
        </template>

        <div
          v-if="!iosOnlineItems.length && !hasRemoteFragments"
          key="empty"
          class="py-6 text-center text-sm text-muted"
        >
          {{
            t(
              '还没有在线规则。点击上方「在此添加」填入任意自定义 URL，或点击右上角「从仓库添加」。',
              'No online rules yet. Click "Add online rule here" to enter any custom URL, or click "From Repo" above.',
            )
          }}
        </div>
      </UiEntryList>
    </section>

    <NativeExtensionsPanel
      section-key="rules"
      :title="t('远程规则片段', 'Remote Rule Snippets')"
      :filter-fn="isRemote"
      sort-zone="extensions-remote:rules"
    />
  </div>
</template>

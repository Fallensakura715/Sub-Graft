<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { SINGBOX_DNS_ACTIONS, isEntryEnabled } from "@/shared/model.js";
import { ruleDisplayName, withAddRow } from "@/utils/format-label.js";
import { readUpload } from "@/utils/backup.js";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";
import UiDisclosure from "@/components/ui/UiDisclosure.vue";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiAddRow from "@/components/ui/UiAddRow.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import CustomFragmentCard from "@/components/subgraft/CustomFragmentCard.vue";

const BASE_DNS_RULE_TYPES = [
  ["domain_suffix", "domain_suffix（域名后缀）"],
  ["domain", "domain（完整域名）"],
  ["domain_keyword", "domain_keyword（域名关键词）"],
  ["domain_regex", "domain_regex（域名正则）"],
  ["query_type", "query_type（查询类型 A / AAAA）"],
  ["rule_set", "rule_set（规则集标签）"],
  ["clash_mode", "clash_mode（客户端模式）"],
  ["ip_cidr", "ip_cidr（IP CIDR）"],
  ["process_name", "process_name（进程名称）"],
  ["port", "port（端口）"],
  ["network", "network（网络类型）"],
  ["protocol", "protocol（协议）"],
];

const DNS_RULE_OPTION_ACTIONS = new Set(["", "route", "evaluate", "route-options"]);

defineProps({
  serverTags: { type: Array, default: () => [] },
});

const store = useSubGraft();
const c = computed(() => store.cfg.value);
const d = computed(() => c.value.dns);

const ruleAddPos = computed(() =>
  store.addPosition("dns.rules", d.value.rules.length, 0),
);
const ruleEntries = computed(() =>
  withAddRow(d.value.rules, ruleAddPos.value, (r) =>
    r.type === "custom" ? `custom:${r.id}` : r.id,
  ),
);

function dnsRuleTypeOptions(r) {
  return r.type === "native"
    ? [...BASE_DNS_RULE_TYPES, ["native", "native（客户端原生规则）"]]
    : BASE_DNS_RULE_TYPES;
}

function dnsRuleTargetBadge(r) {
  const act = r.action || "route";
  return act === "route" ? r.server || "" : act;
}

function supportsDnsRuleOptions(r) {
  return DNS_RULE_OPTION_ACTIONS.has(String(r?.action || "").trim());
}

function toggleRule(item, idx, checked) {
  if (checked && item && "enabled" in item) delete item.enabled;
  store.toggleEntryEnabled("dns.rules", item, idx, checked);
}

async function importDnsRuleFragment() {
  const text = await readUpload(".json,.txt");
  if (text !== null) store.addDnsRule(ruleAddPos.value, text);
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <UiEntryList class="flex flex-col gap-2">
      <template v-for="entry in ruleEntries" :key="entry.key">
        <UiAddRow
          v-if="entry.isAdd"
          sort-zone="dns.rules"
          :add-index="ruleAddPos"
          aria-label="在此添加 DNS 规则"
          show-fragment-menu
          @add="store.addDnsRule(ruleAddPos)"
          @add-custom="store.addDnsRule(ruleAddPos, '')"
          @import-fragment="importDnsRuleFragment"
        />

        <CustomFragmentCard
          v-else-if="entry.item.type === 'custom'"
          kind="dns.rules"
          :item="entry.item"
          :index="entry.idx"
          :name="ruleDisplayName(entry.item, 'singbox', 'dns.rules')"
          type-badge="JSON"
          :enabled="isEntryEnabled(c, 'dns.rules', entry.item, entry.idx)"
          sort-zone="dns.rules"
          format="json"
          scope="dns-rule"
          section="dns"
          typing-prefix="sbdr"
          switch-label="启用条目"
          delete-label="删除 DNS 规则"
          @toggle="toggleRule(entry.item, entry.idx, $event)"
          @delete="store.deleteDnsRule(entry.idx)"
        />

        <UiEntryCard
          v-else
          kind="dns.rules"
          :item-id="entry.item.id"
          :name="ruleDisplayName(entry.item, 'singbox', 'dns.rules')"
          :type-badge="entry.item.type"
          :preview="String(entry.item.values || '').replace(/\s+/g, ' ')"
          :target-badge="dnsRuleTargetBadge(entry.item)"
          :disabled="!isEntryEnabled(c, 'dns.rules', entry.item, entry.idx)"
          sort-zone="dns.rules"
          :sort-index="entry.idx"
        >
          <template #controls>
            <UiSwitch
              :model-value="isEntryEnabled(c, 'dns.rules', entry.item, entry.idx)"
              label="启用条目"
              @update:model-value="toggleRule(entry.item, entry.idx, $event)"
            />
            <UiButton
              variant="danger"
              size="xs"
              icon-only
              title="删除"
              aria-label="删除 DNS 规则"
              @click="store.deleteDnsRule(entry.idx)"
            >
              <UiIcon name="trash" :size="14" />
            </UiButton>
          </template>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <UiField
              label="匹配字段"
              :model-value="entry.item.type"
              :options="dnsRuleTypeOptions(entry.item)"
              dropdown
              @update:model-value="entry.item.type = $event"
              @commit="store.save({ markCustom: true })"
            />
            <UiField
              label="动作 · action"
              :model-value="entry.item.action || ''"
              :options="SINGBOX_DNS_ACTIONS"
              dropdown
              clearable
              placeholder="不填（默认转发）"
              @update:model-value="entry.item.action = $event"
              @commit="store.save({ markCustom: true })"
            />
            <UiField
              v-if="(entry.item.action || 'route') === 'route'"
              label="目标 DNS 服务器 · server"
              :model-value="entry.item.server || ''"
              :options="serverTags"
              dropdown
              inline
              wide
              clearable
              placeholder="选择 DNS 服务器"
              @update:model-value="entry.item.server = $event"
              @commit="store.save({ markCustom: true })"
            />
            <UiField
              v-else-if="entry.item.action === 'reject'"
              label="拒绝方式 · method"
              :model-value="entry.item.rejectMethod || ''"
              :options="['default', 'drop', 'reply']"
              omit-value="default"
              inline
              compact
              @update:model-value="entry.item.rejectMethod = $event"
              @commit="store.save({ markCustom: true })"
            />
            <template v-else-if="entry.item.action === 'predefined'">
              <UiField
                label="响应码 · rcode"
                :model-value="entry.item.rcode || ''"
                :options="['NOERROR', 'FORMERR', 'SERVFAIL', 'NXDOMAIN', 'NOTIMP', 'REFUSED']"
                dropdown
                clearable
                placeholder="默认 (NOERROR)"
                @update:model-value="entry.item.rcode = $event"
                @commit="store.save({ markCustom: true })"
              />
              <UiField
                label="静态记录 · answer（每行一条）"
                :model-value="entry.item.answer"
                area
                auto-grow
                mono
                wide
                placeholder="例如 example.com. IN A 127.0.0.1"
                @update:model-value="entry.item.answer = $event"
                @typing="store.saveTyping(`sbdr-ans:${entry.item.id}`, { markCustom: true })"
                @commit="store.endEditGroup()"
              />
            </template>
            <UiField
              v-if="entry.item.type === 'rule_set'"
              label="客户端模式 · clash_mode"
              :model-value="entry.item.nativeRule?.clash_mode || ''"
              placeholder="留空匹配所有模式"
              @update:model-value="(entry.item.nativeRule ??= {}).clash_mode = $event; store.saveTyping(`sbdr-mode:${entry.item.id}`, { markCustom: true })"
              @commit="store.endEditGroup()"
            />
            <UiField
              v-if="entry.item.type !== 'native'"
              :label="entry.item.type === 'clash_mode' ? '客户端模式 · clash_mode' : '匹配内容 · 每行一个'"
              :model-value="entry.item.values"
              :area="entry.item.type !== 'clash_mode'"
              auto-grow
              mono
              wide
              @update:model-value="entry.item.values = $event"
              @typing="store.saveTyping(`sbdr-v:${entry.item.id}`, { markCustom: true })"
              @commit="store.endEditGroup()"
            />
          </div>

          <UiToggleRow
            v-if="entry.item.action === 'reject'"
            label="禁用自动丢弃 · no_drop"
            :model-value="Boolean(entry.item.noDrop)"
            @update:model-value="entry.item.noDrop = $event; store.save({ markCustom: true })"
          />
          <template v-if="supportsDnsRuleOptions(entry.item)">
            <UiToggleRow
              label="此规则不缓存 · disable_cache"
              :model-value="Boolean(entry.item.disableCache)"
              @update:model-value="entry.item.disableCache = $event; store.save({ markCustom: true })"
            />
            <UiToggleRow
              label="禁用乐观缓存 · disable_optimistic_cache"
              :model-value="Boolean(entry.item.disableOptimisticCache)"
              @update:model-value="entry.item.disableOptimisticCache = $event; store.save({ markCustom: true })"
            />

            <UiDisclosure :disclosure-key="`dns-rule-more-${entry.item.id}`" title="更多规则参数">
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <UiField
                  label="重写 TTL（秒）· rewrite_ttl"
                  :model-value="entry.item.rewriteTtl"
                  type="number"
                  placeholder="留空不重写"
                  @update:model-value="entry.item.rewriteTtl = $event"
                  @typing="store.saveTyping(`sbdr-ttl:${entry.item.id}`, { markCustom: true })"
                  @commit="store.endEditGroup()"
                />
                <UiField
                  label="客户端子网 · client_subnet"
                  :model-value="entry.item.clientSubnet"
                  placeholder="例如 1.0.1.0/24（可选）"
                  @update:model-value="entry.item.clientSubnet = $event"
                  @typing="store.saveTyping(`sbdr-cs:${entry.item.id}`, { markCustom: true })"
                  @commit="store.endEditGroup()"
                />
              </div>
            </UiDisclosure>
          </template>
        </UiEntryCard>
      </template>
    </UiEntryList>

    <p class="px-1 pt-0.5 text-xs leading-relaxed text-muted">
      DNS 规则与流量分流分别管理。规则集 tag 可以在生成配置的 rule_set 中查看。
    </p>
  </div>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { CLIENTS, entryStateKey, isEntryEnabled } from "@/shared/model.js";
import { withAddRow } from "@/utils/format-label.js";
import { isRemoteFragment } from "@/utils/remote.js";
import SectionHeader from "@/components/subgraft/SectionHeader.vue";
import UiPanel from "@/components/ui/UiPanel.vue";
import UiTabs from "@/components/ui/UiTabs.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import UiToggleRow from "@/components/ui/UiToggleRow.vue";
import UiField from "@/components/ui/UiField.vue";
import UiEntryCard from "@/components/ui/UiEntryCard.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import UiAddRow from "@/components/ui/UiAddRow.vue";
import NativeExtensionsPanel from "@/components/subgraft/NativeExtensionsPanel.vue";

const store = useSubGraft();
const { t } = useI18n();
const draftHosts = ref({});
const savedHostIds = ref([]);
const pendingHostId = ref(null);
let nextLocalHostId = 0;
let prevHosts = [];

function allocHostId() {
  return `mitm-host-${++nextLocalHostId}`;
}

function sameArray(a, b) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

const client = computed(() => store.state.project.client);
const hasMitm = computed(() => Boolean(CLIENTS[client.value]?.mitm));
const m = computed(() => store.cfg.value.mitm || {});

function setMitm(key, value) {
  (store.cfg.value.mitm ??= {})[key] = value;
}

const activeTab = computed({
  get: () => store.currentTab("mitm", "rewrite"),
  set: (v) => store.setTab("mitm", v),
});

const mitmTabs = computed(() => [
  ["rewrite", t("本地重写", "Local Rewrites")],
  ["remote", t("远程模块", "Remote Modules")],
  ["hostnames", t("主机名", "Hostnames")],
  ["certificate", t("CA 配置", "CA Certificate")],
]);

const isRemote = (item) => isRemoteFragment(item, "mitm");
const isLocal = (item) => !isRemote(item);

const hasLocalEntries = computed(() =>
  (store.cfg.value.nativeExtensionEntries?.mitm || []).some(isLocal),
);
const hasRemoteEntries = computed(() =>
  (store.cfg.value.nativeExtensionEntries?.mitm || []).some(isRemote),
);

const savedHosts = computed(() => store.mitmHostValues());

const pendingIndex = computed(() =>
  store.state.pendingMitmHost
    ? Math.max(
        0,
        Math.min(
          savedHosts.value.length,
          store.state.pendingMitmHostIndex ?? savedHosts.value.length,
        ),
      )
    : null,
);

watch(
  () => store.state.project.client,
  (id, oldId) => {
    draftHosts.value = {};
    pendingHostId.value = null;
    if (oldId && oldId !== id && store.state.pendingMitmHost) {
      store.state.pendingMitmHost = false;
      store.state.pendingMitmHostIndex = null;
    }
    const current = savedHosts.value;
    savedHostIds.value = current.map(() => allocHostId());
    prevHosts = [...current];
  },
  { immediate: true, flush: "sync" },
);

watch(
  savedHosts,
  (next) => {
    if (sameArray(next, prevHosts) && savedHostIds.value.length === next.length) {
      return;
    }
    const oldIds = savedHostIds.value;
    const buckets = new Map();
    for (let i = 0; i < prevHosts.length; i++) {
      const val = prevHosts[i];
      const id = oldIds[i];
      if (!id) continue;
      let q = buckets.get(val);
      if (!q) {
        q = [];
        buckets.set(val, q);
      }
      q.push(id);
    }

    if (next.length === prevHosts.length) {
      const clonedBuckets = new Map(
        [...buckets.entries()].map(([k, q]) => [k, [...q]]),
      );
      const reordered = [];
      let isPermutation = true;
      for (const val of next) {
        const q = clonedBuckets.get(val);
        if (q && q.length) {
          reordered.push(q.shift());
        } else {
          isPermutation = false;
          break;
        }
      }
      savedHostIds.value = isPermutation
        ? reordered
        : next.map((_, i) => oldIds[i] || allocHostId());
    } else {
      savedHostIds.value = next.map((val) => {
        const q = buckets.get(val);
        return q && q.length ? q.shift() : allocHostId();
      });
    }
    prevHosts = [...next];
  },
  { flush: "sync" },
);

watch(
  pendingIndex,
  (idx) => {
    if (idx === null) {
      pendingHostId.value = null;
    } else if (!pendingHostId.value) {
      pendingHostId.value = allocHostId();
    }
  },
  { immediate: true, flush: "sync" },
);

const hostRows = computed(() => {
  const list = savedHosts.value.map((value, rawIdx) => {
    const rowId = savedHostIds.value[rawIdx] || `saved-fallback:${rawIdx}`;
    return {
      value,
      rawIdx,
      isPending: false,
      rowId,
      key: rowId,
    };
  });
  if (pendingIndex.value !== null) {
    const rowId = pendingHostId.value || `pending-fallback:${pendingIndex.value}`;
    list.splice(pendingIndex.value, 0, {
      value: "",
      rawIdx: pendingIndex.value,
      isPending: true,
      rowId,
      key: rowId,
    });
  }
  return list;
});

const hostAddPos = computed(() =>
  store.addPosition("mitm.hostnames", savedHosts.value.length, 0),
);
const hostEntries = computed(() =>
  withAddRow(hostRows.value, hostAddPos.value, (row) => row.key),
);

function addHost() {
  const pos = hostAddPos.value;
  const rowId = allocHostId();
  pendingHostId.value = rowId;
  store.state.pendingMitmHost = true;
  store.state.pendingMitmHostIndex = pos;
  store.setExpanded(store.entryKey("mitm.hostnames", rowId), true);
  store.checkpoint();
}

function commitHost(row, rawText) {
  const value = String(rawText || "").trim();
  const list = [...savedHosts.value];
  if (value) {
    const oldVal = row.isPending ? "" : list[row.rawIdx];
    if (row.isPending) {
      list.splice(row.rawIdx, 0, value);
      const nextIds = [...savedHostIds.value];
      nextIds.splice(row.rawIdx, 0, row.rowId);
      savedHostIds.value = nextIds;
      prevHosts = [...list];
      pendingHostId.value = null;
      store.state.pendingMitmHost = false;
      store.state.pendingMitmHostIndex = null;
    } else {
      list[row.rawIdx] = value;
      prevHosts = [...list];
    }
    if (oldVal && oldVal !== value) {
      const oldKey = entryStateKey("mitm.hostnames", oldVal, row.rawIdx);
      const nextKey = entryStateKey("mitm.hostnames", value, row.rawIdx);
      const map = store.cfg.value.entryEnabled;
      if (map && Object.hasOwn(map, oldKey)) {
        map[nextKey] = map[oldKey];
        delete map[oldKey];
      }
    }
    delete draftHosts.value[row.rowId];
    setMitm("hostname", list.join("\n"));
    store.save({ markCustom: true });
  } else if (!row.isPending) {
    delete draftHosts.value[row.rowId];
  }
}

function deleteHost(row) {
  delete draftHosts.value[row.rowId];
  store.setExpanded(store.entryKey("mitm.hostnames", row.rowId), false);
  if (row.isPending) {
    pendingHostId.value = null;
    store.state.pendingMitmHost = false;
    store.state.pendingMitmHostIndex = null;
  } else {
    const list = [...savedHosts.value];
    list.splice(row.rawIdx, 1);
    const nextIds = [...savedHostIds.value];
    nextIds.splice(row.rawIdx, 1);
    savedHostIds.value = nextIds;
    prevHosts = [...list];
    setMitm("hostname", list.filter(Boolean).join("\n"));
  }
  store.save({ markCustom: true });
}
</script>

<template>
  <div>
    <SectionHeader :title="t('MITM 与重写', 'MITM & Rewrite')" />

    <UiPanel v-if="!hasMitm" :title="t('当前客户端没有原生 MITM 模块', 'Native MITM Not Supported')">
      <p class="text-sm text-muted">
        {{ t('MITM 与 HTTPS 解密只会输出到支持该配置语法的客户端。', 'MITM and HTTPS decryption are only exported for clients that support this configuration syntax.') }}
      </p>
    </UiPanel>

    <template v-else>
      <UiTabs
        v-model="activeTab"
        :aria-label="t('MITM 与重写', 'MITM & Rewrite')"
        :tabs="mitmTabs"
      >
        <template v-if="['rewrite', 'remote'].includes(activeTab)" #actions>
          <UiButton
            variant="soft-primary"
            size="sm"
            @click="
              store.addNativeExtension(
                'mitm',
                '',
                '',
                undefined,
                activeTab === 'remote',
              )
            "
          >
            <UiIcon name="plus" :size="14" />
            <span>{{ t('添加', 'Add') }}</span>
          </UiButton>
        </template>
      </UiTabs>

      <Transition name="subgraft-tab" mode="out-in">
        <!-- Local rewrites -->
        <div v-if="activeTab === 'rewrite'" key="rewrite">
          <NativeExtensionsPanel
            section-key="mitm"
            :title="t('本地重写', 'Local Rewrites')"
            :filter-fn="isLocal"
          />
          <Transition name="subgraft-fade">
            <div
              v-if="!hasLocalEntries"
              class="subgraft-empty"
            >
              {{ t('没有本地重写配置。', 'No local rewrite rules yet.') }}
            </div>
          </Transition>
        </div>

        <!-- Remote modules -->
        <div v-else-if="activeTab === 'remote'" key="remote">
          <NativeExtensionsPanel
            section-key="mitm"
            :title="t('远程模块', 'Remote Modules')"
            :filter-fn="isRemote"
          />
          <Transition name="subgraft-fade">
            <div
              v-if="!hasRemoteEntries"
              class="subgraft-empty"
            >
              {{ t('没有远程模块。点击右上角的「添加」录入原生配置片段。', 'No remote modules yet. Click "Add" in the top-right corner to add a native config snippet.') }}
            </div>
          </Transition>
        </div>

        <!-- Hostnames -->
        <div v-else-if="activeTab === 'hostnames'" key="hostnames" class="flex flex-col gap-2">
          <UiEntryList class="flex flex-col gap-2">
            <template v-for="entry in hostEntries" :key="entry.key">
              <UiAddRow
                v-if="entry.isAdd"
                :sort-zone="pendingIndex !== null ? '' : 'mitm.hostnames'"
                :add-index="hostAddPos"
                :aria-label="t('添加主机名', 'Add hostname')"
                @add="addHost"
              />

              <UiEntryCard
                v-else
                kind="mitm.hostnames"
                :item-id="entry.item.rowId"
                :name="(draftHosts[entry.item.rowId] ?? entry.item.value) || t('新主机名', 'New Hostname')"
                :preview="entry.item.value ? t('MITM 主机名', 'MITM Hostname') : t('填写要匹配的域名', 'Enter domain to match')"
                :disabled="
                  entry.item.value
                    ? !isEntryEnabled(store.cfg.value, 'mitm.hostnames', entry.item.value, entry.item.rawIdx)
                    : false
                "
                :sort-zone="entry.item.isPending ? '' : 'mitm.hostnames'"
                :sort-index="entry.item.isPending ? undefined : entry.item.rawIdx"
              >
                <template #controls>
                  <UiSwitch
                    v-if="entry.item.value"
                    :model-value="isEntryEnabled(store.cfg.value, 'mitm.hostnames', entry.item.value, entry.item.rawIdx)"
                    :label="t('启用条目', 'Enable entry')"
                    @update:model-value="
                      store.toggleEntryEnabled('mitm.hostnames', entry.item.value, entry.item.rawIdx, $event)
                    "
                  />
                  <UiButton
                    variant="danger"
                    size="xs"
                    icon-only
                    :title="t('删除', 'Delete')"
                    :aria-label="t('删除主机名', 'Delete hostname')"
                    @click="deleteHost(entry.item)"
                  >
                    <UiIcon name="trash" :size="14" />
                  </UiButton>
                </template>

                <label class="flex flex-col gap-1.5">
                  <span class="text-sm font-medium text-ink">{{ t('主机名', 'Hostname') }}</span>
                  <input
                    :id="`mitm-host-${entry.item.rowId}`"
                    :name="`mitm-host-${entry.item.rowId}`"
                    type="text"
                    :value="draftHosts[entry.item.rowId] ?? entry.item.value"
                    :placeholder="t('例如 *.example.com', 'e.g. *.example.com')"
                    class="subgraft-input"
                    @input="draftHosts[entry.item.rowId] = $event.target.value"
                    @change="commitHost(entry.item, $event.target.value)"
                  />
                </label>
              </UiEntryCard>
            </template>
          </UiEntryList>
        </div>

        <!-- CA Certificate -->
        <div v-else key="certificate">
          <UiPanel
            :title="t('HTTPS 解密', 'HTTPS Decryption')"
            collapsible
            :open="Boolean(m.enabled)"
            :closed-note="t('已关闭 MITM HTTPS 解密；开启后可配置证书与解密选项。', 'MITM HTTPS decryption is disabled. Enable it to configure certificate and decryption options.')"
          >
            <template #action>
              <UiSwitch
                :model-value="Boolean(m.enabled)"
                :label="t('启用 MITM', 'Enable MITM')"
                @update:model-value="
                  setMitm('enabled', $event);
                  store.save({ markCustom: true });
                "
              />
            </template>

            <UiToggleRow
              :label="client === 'quantumultx' ? t('跳过服务端证书校验 · skip_validating_cert', 'Skip Server Certificate Verification') : t('跳过服务端证书校验 · skip-server-cert-verify', 'Skip Server Certificate Verification')"
              :model-value="Boolean(m.skipCertVerify)"
              @update:model-value="
                setMitm('skipCertVerify', $event);
                store.save({ markCustom: true });
              "
            />
            <UiToggleRow
              v-if="['loon', 'shadowrocket'].includes(client)"
              :label="t('启用 HTTP/2 解密 · h2', 'Enable HTTP/2 Decryption')"
              :model-value="Boolean(m.h2)"
              @update:model-value="
                setMitm('h2', $event);
                store.save({ markCustom: true });
              "
            />

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <UiField
                :label="t('PKCS#12 / p12 · Base64（可选）', 'PKCS#12 Certificate (Base64, Optional)')"
                :model-value="m.p12"
                area
                wide
                sensitive
                :placeholder="t('仅当前会话保留，发布完整配置会包含；只解密「主机名」标签页中的域名', 'Kept for this session only and included when publishing full configs; only decrypts domains listed in the Hostnames tab')"
                @update:model-value="setMitm('p12', $event)"
                @typing="store.saveTyping('mitm.p12', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
              <UiField
                :label="t('证书密码', 'Certificate Passphrase')"
                :model-value="m.passphrase"
                type="password"
                wide
                sensitive
                :placeholder="t('证书私钥密码（仅当前会话保留）', 'Private key passphrase (kept for this session only)')"
                @update:model-value="setMitm('passphrase', $event)"
                @typing="store.saveTyping('mitm.passphrase', { markCustom: true })"
                @commit="store.endEditGroup()"
              />
            </div>
          </UiPanel>
        </div>
      </Transition>
    </template>
  </div>
</template>

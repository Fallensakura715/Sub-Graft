<script setup>
import { computed, onDeactivated, ref, useId, watch } from "vue";
import { useSubGraft } from "@/stores";
import {
  CLIENTS,
  supportsOptionalSubscriptionNodes,
  supportsRemoteSubscriptions,
} from "@/shared/model.js";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import { TurnstileModal } from "@/components/modals/turnstile-component.js";

const store = useSubGraft();
const previewBusy = ref(false);
const publishBusy = ref(false);
const challengeSiteKey = ref("");
const linkInputId = useId();

const client = computed(() => store.state.project.client);
const supportsRemote = computed(() => supportsRemoteSubscriptions(client.value));
const supportsOptionalSubNodes = computed(() =>
  supportsOptionalSubscriptionNodes(client.value),
);
const inlineNodes = computed(() => Boolean(store.cfg.value?.inlineNodes));
const includeSubscriptionNodes = computed(
  () => !store.cfg.value?.excludeSubscriptionNodes,
);
const linkReady = computed(() => Boolean(store.pullUrl.value));
const linkAction = computed(() => (linkReady.value ? "更新配置" : "生成链接"));
const showBatchUpdate = computed(() => store.publishedClients.value.length > 1);
const updatableCount = computed(() => store.updatablePublishedClients.value.length);
const publishTarget = computed(() =>
  JSON.stringify([
    store.state.project.publicationScope,
    client.value,
    store.state.project.backend,
  ]),
);

watch(publishTarget, () => {
  challengeSiteKey.value = "";
});
onDeactivated(() => {
  challengeSiteKey.value = "";
});

async function publish(challenge) {
  if (publishBusy.value || store.batchPublishing.value || store.syncing.value) return;
  const target = publishTarget.value;
  publishBusy.value = true;
  try {
    if (
      (!store.record.value || store.record.value.stale) &&
      !store.workspaceToken.value &&
      !challenge
    ) {
      const info = await store.backendInfo();
      if (target !== publishTarget.value || store.state.appView !== "convert") return;
      challengeSiteKey.value = store.requiredSiteKey(info);
      if (challengeSiteKey.value) return;
    }
    challengeSiteKey.value = "";
    if (store.record.value && !store.record.value.stale) {
      if (store.hasUnpublishedChanges.value) await store.publishConfig();
      if (target === publishTarget.value && !store.pullUrl.value) {
        await store.manage("rotate");
      }
    } else {
      await store.publishConfig(store.publicationStorage(), challenge);
    }
  } catch (err) {
    store.toast(err.message);
  } finally {
    publishBusy.value = false;
  }
}

async function copyLink() {
  try {
    await store.copyPullLink();
  } catch (err) {
    store.toast(err.message);
  }
}

function openQr() {
  const url = store.pullUrl.value;
  if (!url) return store.toast("请先生成订阅链接");
  store.openModal("qr", "订阅二维码", { url });
}

async function openPreview() {
  previewBusy.value = true;
  const requestedClient = client.value;
  try {
    const saved = store.state.compileResult;
    const d =
      store.state.previewEdited &&
      saved?.client === requestedClient &&
      saved.mode === "full"
        ? saved
        : await store.previewRemote();
    if (client.value !== requestedClient || store.state.appView !== "convert") return;
    if (d.errors?.length) {
      store.state.compileResult = { ...d, client: requestedClient };
      store.navigate("config", "general");
      return;
    }
    const { name, ext } = CLIENTS[requestedClient];
    store.openModal("preview-edit", `${name}.${ext} · 配置预览`, {
      initialPreview: {
        client: requestedClient,
        mode: "full",
        text: d.text,
        extension: ext,
        warnings: d.warnings,
        warningDetails: d.warningDetails,
      },
    });
  } catch (err) {
    store.toast(err.message);
  } finally {
    previewBusy.value = false;
  }
}

async function updateAllLinks() {
  if (publishBusy.value || store.batchPublishing.value || store.syncing.value) return;
  try {
    await store.publishAllPublished();
  } catch (err) {
    store.toast(err.message);
  }
}

async function doImport() {
  try {
    store.importPullLink();
  } catch (err) {
    store.toast(err.message);
  }
}
</script>

<template>
  <section class="subgraft-generated mt-2 flex-none px-5 pt-4 pb-5 max-md:mt-1 max-md:px-3.5 max-md:pt-3.5 max-md:pb-4">
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2 max-md:mb-2.5">
      <h2 class="flex items-center gap-1.5 text-base font-semibold text-ink-strong">
        <UiIcon name="link" :size="15" class="text-accent" />
        <span>客户端拉取链接</span>
      </h2>
      <div
        v-if="supportsRemote"
        class="flex items-center gap-2 text-xs text-muted"
        title="关闭时写入远程订阅链接并静态分发；开启时将全部节点内嵌进配置并在拉取时更新订阅"
      >
        <span class="select-none">{{ inlineNodes ? "内嵌节点" : "远程订阅链接" }}</span>
        <UiSwitch
          :model-value="inlineNodes"
          label="内嵌节点"
          @update:model-value="store.setInlineNodes($event)"
        />
      </div>
      <div
        v-else-if="supportsOptionalSubNodes"
        class="flex items-center gap-2 text-xs text-muted"
        title="开启时将订阅节点与手动节点一并内嵌并在拉取时更新；关闭时仅嵌入手动导入的单节点，订阅节点在 Shadowrocket 客户端自行添加并静态分发"
      >
        <span class="select-none">{{ includeSubscriptionNodes ? "包含订阅节点" : "仅含手动节点" }}</span>
        <UiSwitch
          :model-value="includeSubscriptionNodes"
          label="包含订阅节点"
          @update:model-value="store.setExcludeSubscriptionNodes(!$event)"
        />
      </div>
    </div>

    <div class="flex min-w-0 items-center gap-2 max-md:flex-col max-md:items-stretch">
      <input
        :id="linkInputId"
        :name="linkInputId"
        type="text"
        readonly
        aria-label="客户端拉取链接"
        :value="store.pullUrl.value"
        :placeholder="store.syncing.value ? '正在同步链接' : '生成后显示订阅链接'"
        class="subgraft-input h-11 min-h-11 flex-1 truncate font-mono text-sm"
      />
      <div class="flex flex-none items-center gap-1.5 max-md:flex-wrap">
        <UiButton size="lg" icon-only title="复制链接" aria-label="复制链接" :disabled="!linkReady" @click="copyLink">
          <UiIcon name="copy" :size="15" />
        </UiButton>
        <UiButton
          size="lg"
          icon-only
          title="二维码"
          aria-label="显示订阅二维码"
          :disabled="!linkReady"
          @click="openQr"
        >
          <UiIcon name="qr" :size="15" />
        </UiButton>
        <UiButton
          size="lg"
          icon-only
          title="预览配置"
          aria-label="预览配置"
          :disabled="previewBusy"
          @click="openPreview"
        >
          <UiIcon name="fileCode" :size="15" />
        </UiButton>
        <UiButton
          size="lg"
          :disabled="!linkReady"
          class="max-md:ml-auto max-[420px]:flex-1"
          @click="doImport"
        >
          <Transition name="subgraft-subtle-fade" mode="out-in">
            <span
              :key="client === 'xray' ? 'download' : 'import'"
              class="inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <template v-if="client === 'xray'">
                <UiIcon name="download" :size="14" />
                <span>下载 Xray 配置</span>
              </template>
              <template v-else>
                <span>导入 {{ CLIENTS[client].name }}</span>
                <UiIcon name="external" :size="14" />
              </template>
            </span>
          </Transition>
        </UiButton>
        <UiButton
          v-if="showBatchUpdate"
          variant="soft-primary"
          size="lg"
          :title="updatableCount ? `并行更新 ${updatableCount} 个有变更的已发布客户端配置` : '所有已发布客户端的配置均已是最新'"
          :disabled="store.batchPublishing.value || publishBusy || !!challengeSiteKey || store.syncing.value || !updatableCount"
          @click="updateAllLinks()"
        >
          {{ store.batchPublishing.value ? "正在更新全部" : updatableCount ? `更新全部配置 (${updatableCount})` : "更新全部配置" }}
        </UiButton>
        <UiButton
          variant="primary"
          size="lg"
          class="max-[420px]:ml-auto"
          :disabled="publishBusy || store.batchPublishing.value || !!challengeSiteKey || store.syncing.value || (linkReady && !store.hasUnpublishedChanges.value)"
          @click="publish()"
        >
          {{ publishBusy ? "正在发布" : linkAction }}
        </UiButton>
      </div>
    </div>
    <div v-if="challengeSiteKey" class="mt-2 flex flex-wrap items-center gap-2">
      <TurnstileModal v-if="TurnstileModal" inline :site-key="challengeSiteKey" :complete="(proof) => proof && publish(proof)" />
      <UiButton size="sm" @click="challengeSiteKey = ''">取消验证</UiButton>
    </div>
  </section>
</template>

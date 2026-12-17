<script setup>
import { ref } from "vue";
import { useSubGraft } from "@/stores";
import { backendDisplayName } from "@/shared/model.js";
import { useI18n } from "@/composables/use-i18n.js";
import { builtinBackendAddress } from "@/utils/api.js";
import { storageLabel } from "@/utils/storage.js";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";

const store = useSubGraft();
const { t, locale, isEn } = useI18n();
const testingId = ref("");

async function testBackend(target) {
  if (!target) return;
  testingId.value = target.id;
  const started = performance.now();
  try {
    const d = await store.backendInfo(target.url, true);
    const ms = Math.round(performance.now() - started);
    const expiryLabel = Number(d.unusedDays) > 0
      ? (isEn.value ? `${d.unusedDays}d idle` : `${d.unusedDays} 天闲置`)
      : Number(d.neverPulledDays) > 0
        ? (isEn.value ? `${d.neverPulledDays}d unpulled` : `${d.neverPulledDays} 天未拉取清理`)
        : (isEn.value ? "no expiry" : "永不过期");
    store.toast(
      isEn.value
        ? `${ms} ms · ${d.database} · ${d.refreshSeconds}s cache · ${expiryLabel}`
        : `${ms} ms · ${d.database} · ${d.refreshSeconds} 秒缓存 · ${expiryLabel}`,
    );
  } catch (err) {
    store.toast(err.message);
  } finally {
    if (testingId.value === target.id) testingId.value = "";
  }
}

function deleteBackend(idx) {
  const list = store.prefs.value.backends;
  if (!list[idx]?.url) return;
  const [removed] = list.splice(idx, 1);
  store.setBackendStorageDraft(removed);
  if (store.prefs.value.defaultBackend === removed.url) {
    store.prefs.value.defaultBackend = list[0]?.url || "";
  }
  if (store.state.project.backend === removed.url) {
    store.state.project.backend = store.prefs.value.defaultBackend;
  }
  store.save({ immediatePersist: true });
}
</script>

<template>
  <section id="backend-settings" class="subgraft-panel scroll-mt-4 p-5 max-md:scroll-mt-[calc(var(--subgraft-mobile-top-chrome-h)+1rem)]">
    <div class="mb-4 flex flex-wrap items-center gap-2">
      <UiIcon name="server" :size="16" class="text-muted" />
      <h2 tabindex="-1" class="text-md font-semibold text-ink-strong">{{ t("发布后端", "Publishing Backends") }}</h2>
      <span class="flex-1" />
      <UiButton
        variant="soft-primary"
        size="sm"
        @click="store.openModal('backend', t('添加自定义后端', 'Add Custom Backend'), { index: -1 })"
      >
        <UiIcon name="plus" :size="15" />
        <span>{{ t("添加后端", "Add Backend") }}</span>
      </UiButton>
    </div>

    <UiEntryList class="flex flex-col">
      <div
        v-for="(b, idx) in store.prefs.value.backends"
        :key="b.id"
        :class="[
          'flex flex-wrap items-center gap-2.5 transition-colors duration-150',
          idx > 0 ? 'border-t border-line-subtle pt-3' : '',
          idx < store.prefs.value.backends.length - 1 ? 'pb-3' : '',
        ]"
      >
        <span
          class="grid size-8 flex-none place-items-center rounded-md bg-accent-soft text-accent"
        >
          <UiIcon name="server" :size="15" />
        </span>
        <div class="min-w-0 flex-1 max-sm:basis-[calc(100%-3rem)]">
          <div class="flex min-w-0 items-baseline gap-2">
            <strong class="max-w-[55%] flex-none truncate text-sm font-medium text-ink-strong" :title="backendDisplayName(b, locale)">
              {{ backendDisplayName(b, locale) }}
            </strong>
            <small class="min-w-0 truncate text-xs text-muted" :title="b.url || builtinBackendAddress">
              {{ b.url || builtinBackendAddress }}
            </small>
          </div>
          <small class="mt-0.5 block text-xs wrap-anywhere text-muted">
            {{ storageLabel(b.storage, locale) }}
          </small>
        </div>
        <span
          v-if="b.url === store.prefs.value.defaultBackend"
          class="subgraft-badge bg-success-soft px-2 font-medium whitespace-nowrap text-success"
        >
          {{ t("默认", "Default") }}
        </span>
        <UiButton
          variant="ghost"
          size="sm"
          :disabled="testingId === b.id"
          @click="testBackend(b)"
        >
          {{ t("测速", "Test") }}
        </UiButton>
        <UiButton
          variant="ghost"
          size="sm"
          :icon-only="Boolean(b.url)"
          :aria-label="b.url ? t('编辑后端', 'Edit backend') : t('配置内置后端', 'Configure built-in backend')"
          @click="store.openModal('backend', b.url ? t('编辑后端', 'Edit Backend') : t('配置内置后端', 'Configure Built-in Backend'), { index: idx })"
        >
          <UiIcon v-if="b.url" name="edit" :size="15" />
          <span v-else>{{ t("配置", "Configure") }}</span>
        </UiButton>
        <UiButton
          v-if="b.url"
          variant="danger"
          size="sm"
          icon-only
          :aria-label="t('删除后端', 'Delete backend')"
          :title="t('删除', 'Delete')"
          @click="deleteBackend(idx)"
        >
          <UiIcon name="trash" :size="15" />
        </UiButton>
      </div>
    </UiEntryList>
    <Transition name="subgraft-fade">
      <p
        v-if="!store.prefs.value.backends.length"
        class="text-xs leading-relaxed text-muted"
      >
        {{ t("尚未配置发布后端。点击右上角「添加后端」连接自建后端后，即可拉取订阅、解析节点并发布链接。", 'No publishing backends configured. Click "Add Backend" above to connect a backend for fetching subscriptions, parsing nodes, and publishing links.') }}
      </p>
    </Transition>
  </section>
</template>

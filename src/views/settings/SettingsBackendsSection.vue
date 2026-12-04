<script setup>
import { ref } from "vue";
import { useSubGraft } from "@/stores";
import { builtinBackendAddress } from "@/utils/api.js";
import { storageLabel } from "@/utils/storage.js";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";

const store = useSubGraft();
const testingId = ref("");

async function testBackend(target) {
  if (!target) return;
  testingId.value = target.id;
  const started = performance.now();
  try {
    const d = await store.backendInfo(target.url, true);
    store.toast(
      `${Math.round(performance.now() - started)} ms · ${d.database} · ${d.refreshSeconds} 秒缓存 · ${d.unusedDays} 天闲置`,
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
  <section id="backend-settings" class="subgraft-panel scroll-mt-4 p-5">
    <div class="mb-4 flex items-center gap-2">
      <UiIcon name="server" :size="16" class="text-muted" />
      <h2 class="text-md font-semibold text-ink-strong">发布后端</h2>
      <span class="flex-1" />
      <UiButton
        variant="soft-primary"
        size="sm"
        @click="store.openModal('backend', '添加自定义后端', { index: -1 })"
      >
        <UiIcon name="plus" :size="15" />
        <span>添加后端</span>
      </UiButton>
    </div>

    <UiEntryList class="flex flex-col">
      <div
        v-for="(b, idx) in store.prefs.value.backends"
        :key="b.id"
        :class="[
          'flex items-center gap-2.5 transition-colors duration-150',
          idx > 0 ? 'border-t border-line-subtle pt-3' : '',
          idx < store.prefs.value.backends.length - 1 ? 'pb-3' : '',
        ]"
      >
        <span
          class="grid size-8 flex-none place-items-center rounded-md bg-accent-soft text-accent"
        >
          <UiIcon name="server" :size="15" />
        </span>
        <div class="min-w-0 flex-1">
          <div class="flex min-w-0 items-baseline gap-2">
            <strong class="max-w-[55%] flex-none truncate text-sm font-medium text-ink-strong" :title="b.name">
              {{ b.name }}
            </strong>
            <small class="min-w-0 truncate text-xs text-muted" :title="b.url || builtinBackendAddress">
              {{ b.url || builtinBackendAddress }}
            </small>
          </div>
          <small class="mt-0.5 block text-xs text-muted">
            {{ storageLabel(b.storage) }}
          </small>
        </div>
        <span
          v-if="b.url === store.prefs.value.defaultBackend"
          class="subgraft-badge bg-success-soft px-2 font-medium whitespace-nowrap text-success"
        >
          默认
        </span>
        <UiButton
          variant="ghost"
          size="sm"
          :disabled="testingId === b.id"
          @click="testBackend(b)"
        >
          测速
        </UiButton>
        <UiButton
          variant="ghost"
          size="sm"
          :icon-only="Boolean(b.url)"
          :aria-label="b.url ? '编辑后端' : '配置内置后端'"
          @click="store.openModal('backend', b.url ? '编辑后端' : '配置内置后端', { index: idx })"
        >
          <UiIcon v-if="b.url" name="edit" :size="15" />
          <span v-else>配置</span>
        </UiButton>
        <UiButton
          v-if="b.url"
          variant="danger"
          size="sm"
          icon-only
          aria-label="删除后端"
          title="删除"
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
        尚未配置发布后端。点击右上角「添加后端」连接自建后端后，即可拉取订阅、解析节点并发布链接。
      </p>
    </Transition>
  </section>
</template>

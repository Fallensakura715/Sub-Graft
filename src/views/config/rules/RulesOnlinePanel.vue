<script setup>
import { computed } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { configuredRuleSources } from "@/shared/model.js";
import { isRemoteFragment } from "@/utils/remote.js";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import NativeExtensionsPanel from "@/components/subgraft/NativeExtensionsPanel.vue";

const store = useSubGraft();
const { t } = useI18n();
const c = computed(() => store.cfg.value);

const isRemote = (item) => isRemoteFragment(item, "rules");
const onlineSources = computed(() => configuredRuleSources(c.value));
const hasRemoteFragments = computed(() =>
  (c.value.nativeExtensionEntries?.rules || []).some(isRemote),
);
</script>

<template>
  <div>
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
            'flex min-h-10 items-center gap-2.5 px-3 py-1.5 transition-colors duration-150 ease-subgraft hover:bg-hover/45',
            idx > 0 ? 'border-t border-line-subtle' : 'rounded-t-lg',
            idx === onlineSources.length - 1 ? 'rounded-b-lg' : '',
          ]"
        >
          <span class="subgraft-ext-tag">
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
          class="subgraft-empty"
        >
          {{
            t(
              '还没有在线规则集。点击右上角的「添加」，从仓库选择文件。',
              'No online rulesets yet. Click "Add" at the top right to choose files from repositories.',
            )
          }}
        </li>
      </UiEntryList>
    </div>

    <NativeExtensionsPanel
      section-key="rules"
      :title="t('远程规则', 'Remote Rules')"
      :filter-fn="isRemote"
      :class="onlineSources.length ? 'mt-3' : ''"
    />
  </div>
</template>

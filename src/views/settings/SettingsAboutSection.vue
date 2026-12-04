<script setup>
import { useI18n } from "@/composables/use-i18n.js";
import { APP_NAME, APP_REPO_URL, APP_VERSION_TAG } from "@/utils/app-info.js";
import UiIcon from "@/components/ui/UiIcon.vue";

const { t } = useI18n();
const logoSrc = `${import.meta.env.BASE_URL}favicon.svg`;
</script>

<template>
  <section class="subgraft-panel p-5">
    <div class="mb-4 flex items-center gap-2">
      <UiIcon name="info" :size="16" class="text-muted" />
      <h2 class="text-md font-semibold text-ink-strong">{{ t("关于", "About") }}</h2>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex min-w-0 items-center gap-3">
        <span
          class="grid size-10 flex-none place-items-center rounded-lg border border-line/70 bg-canvas/85"
          aria-hidden="true"
        >
          <img
            :src="logoSrc"
            alt=""
            width="24"
            height="24"
            decoding="async"
            class="size-6"
          />
        </span>
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <strong class="text-base font-semibold text-ink-strong">
              {{ APP_NAME }}
            </strong>
            <span class="subgraft-badge font-mono">
              {{ APP_VERSION_TAG }}
            </span>
          </div>
          <p class="mt-0.5 text-xs leading-relaxed text-muted">
            {{
              t(
                "本地优先的多客户端代理配置编辑与订阅发布工具",
                "Local-first multi-client proxy configuration editor and subscription publisher",
              )
            }}
          </p>
        </div>
      </div>

      <a
        :href="APP_REPO_URL"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-line-control/70 bg-control px-3 py-1 text-sm font-medium text-ink-strong shadow-card transition-[background-color,border-color,color] duration-150 ease-subgraft hover:border-line-control hover:bg-hover dark:border-white/[0.09]"
      >
        <UiIcon name="github" :size="15" />
        <span>GitHub</span>
        <UiIcon name="external" :size="13" class="text-muted" />
      </a>
    </div>
  </section>
</template>

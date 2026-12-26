<script setup>
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";

const store = useSubGraft();
const { t } = useI18n();
</script>

<template>
  <div
    v-if="store.state.page !== 'preview' && store.validationIssues.value.length"
    id="validation-errors"
    role="alert"
    class="mb-3.5 scroll-mt-5 rounded-lg border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-sm leading-relaxed text-danger"
  >
    <strong class="font-semibold">{{ t("配置检查未通过", "Configuration Validation Failed") }}</strong>
    <ul class="mt-1.5 mb-0 list-disc space-y-1 pl-5">
      <li v-for="(issue, idx) in store.validationIssues.value" :key="`${issue.section || ''}:${issue.message}:${idx}`">
        <button
          v-if="issue.section"
          type="button"
          class="inline border-0 bg-transparent p-0 text-left whitespace-normal text-inherit underline decoration-danger/70 underline-offset-2 transition-colors duration-150 ease-subgraft hover:decoration-danger"
          @click="store.jumpToValidationSection(issue.section, issue)"
        >
          {{ issue.message }}
        </button>
        <span v-else>{{ issue.message }}</span>
      </li>
    </ul>
  </div>
</template>

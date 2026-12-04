<script setup>
import { useI18n } from "@/composables/use-i18n.js";

defineProps({
  mode: { type: String, required: true },
  disabled: { type: Boolean, default: false },
});

const fields = defineModel({ type: Object, required: true });
const { t } = useI18n();
</script>

<template>
  <fieldset v-if="mode === 's3'" :disabled="disabled" class="grid min-w-0 grid-cols-2 gap-2 max-sm:grid-cols-1">
    <label class="flex flex-col gap-1 sm:col-span-2">
      <span class="text-xs font-medium text-ink">{{ t("S3 API 端点", "S3 API Endpoint") }}</span>
      <input v-model.trim="fields.endpoint" type="url" class="subgraft-input" placeholder="https://account.r2.cloudflarestorage.com" />
    </label>
    <label class="flex flex-col gap-1">
      <span class="text-xs font-medium text-ink">{{ t("私有桶名", "Private Bucket") }}</span>
      <input v-model.trim="fields.bucket" class="subgraft-input" />
    </label>
    <label class="flex flex-col gap-1">
      <span class="text-xs font-medium text-ink">{{ t("区域", "Region") }}</span>
      <input v-model.trim="fields.region" class="subgraft-input" :placeholder="t('R2 填 auto', 'Use auto for R2')" />
    </label>
    <label class="flex flex-col gap-1">
      <span class="text-xs font-medium text-ink">{{ t("访问密钥 ID", "Access Key ID") }}</span>
      <input v-model.trim="fields.accessKeyId" class="subgraft-input" autocomplete="off" />
    </label>
    <label class="flex flex-col gap-1">
      <span class="text-xs font-medium text-ink">{{ t("访问密钥", "Secret Access Key") }}</span>
      <input v-model="fields.secretAccessKey" type="password" class="subgraft-input" autocomplete="new-password" />
    </label>
    <label class="flex flex-col gap-1 sm:col-span-2">
      <span class="text-xs font-medium text-ink">{{ t("会话令牌（可选）", "Session Token (Optional)") }}</span>
      <input v-model="fields.sessionToken" type="password" class="subgraft-input" autocomplete="new-password" />
    </label>
  </fieldset>
  <label v-else-if="mode === 'postgres'" class="flex flex-col gap-1">
    <span class="text-xs font-medium text-ink">{{ t("PostgreSQL 数据库 URL", "PostgreSQL Database URL") }}</span>
    <input v-model.trim="fields.databaseUrl" type="password" :disabled="disabled" class="subgraft-input font-mono text-xs"
      :placeholder="t('postgresql://角色:密码@主机:5432/数据库名', 'postgresql://user:password@host:5432/dbname')" autocomplete="new-password" />
    <span class="text-xs text-muted">{{ t("支持 Supabase、Neon 及后端允许的 PostgreSQL 主机。", "Supports Supabase, Neon, and any PostgreSQL host allowed by the backend.") }}</span>
  </label>
</template>

<script setup>
defineProps({
  mode: { type: String, required: true },
  disabled: { type: Boolean, default: false },
});

const fields = defineModel({ type: Object, required: true });
</script>

<template>
  <fieldset v-if="mode === 's3'" :disabled="disabled" class="grid min-w-0 grid-cols-2 gap-2 max-sm:grid-cols-1">
    <label class="flex flex-col gap-1 sm:col-span-2">
      <span class="text-xs font-medium text-ink">S3 API 端点</span>
      <input v-model.trim="fields.endpoint" type="url" class="subgraft-input" placeholder="https://account.r2.cloudflarestorage.com" />
    </label>
    <label class="flex flex-col gap-1">
      <span class="text-xs font-medium text-ink">私有桶名</span>
      <input v-model.trim="fields.bucket" class="subgraft-input" />
    </label>
    <label class="flex flex-col gap-1">
      <span class="text-xs font-medium text-ink">区域</span>
      <input v-model.trim="fields.region" class="subgraft-input" placeholder="R2 填 auto" />
    </label>
    <label class="flex flex-col gap-1">
      <span class="text-xs font-medium text-ink">访问密钥 ID</span>
      <input v-model.trim="fields.accessKeyId" class="subgraft-input" autocomplete="off" />
    </label>
    <label class="flex flex-col gap-1">
      <span class="text-xs font-medium text-ink">访问密钥</span>
      <input v-model="fields.secretAccessKey" type="password" class="subgraft-input" autocomplete="new-password" />
    </label>
    <label class="flex flex-col gap-1 sm:col-span-2">
      <span class="text-xs font-medium text-ink">会话令牌（可选）</span>
      <input v-model="fields.sessionToken" type="password" class="subgraft-input" autocomplete="new-password" />
    </label>
  </fieldset>
  <label v-else-if="mode === 'postgres'" class="flex flex-col gap-1">
    <span class="text-xs font-medium text-ink">PostgreSQL 数据库 URL</span>
    <input v-model.trim="fields.databaseUrl" type="password" :disabled="disabled" class="subgraft-input font-mono text-xs"
      placeholder="postgresql://角色:密码@主机:5432/数据库名" autocomplete="new-password" />
    <span class="text-xs text-muted">支持 Supabase、Neon 及后端允许的 PostgreSQL 主机。</span>
  </label>
</template>

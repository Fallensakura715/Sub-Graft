<script setup>
import { computed } from "vue";

const props = defineProps({
  client: { type: String, required: true },
  size: { type: String, default: "md" }, // sm (24px) | md (28px) | lg (32px)
});

const EXT_MAP = { mihomo: "png", singbox: "svg" };
const baseUrl = import.meta.env?.BASE_URL || "/";
const src = computed(
  () => `${baseUrl}client-icons/${props.client}.${EXT_MAP[props.client] || "jpg"}`,
);

const sizeClass = computed(
  () =>
    ({
      sm: "size-6 rounded-sm",
      md: "size-7 rounded-sm",
      lg: "size-8 rounded-md",
    })[props.size] || "size-7 rounded-sm",
);
</script>

<template>
  <span
    :class="[
      'inline-grid flex-none place-items-center overflow-hidden',
      sizeClass,
      client === 'mihomo' ? 'dark:bg-[#eaf0f8] dark:p-0.5' : '',
      client === 'xray' ? 'text-ink-strong' : '',
    ]"
    aria-hidden="true"
  >
    <svg
      v-if="client === 'xray'"
      viewBox="0 0 1000 1000"
      fill="currentColor"
      :class="size === 'sm' ? 'size-5' : 'size-5.5'"
    >
      <polygon points="530,530 900,530 650,650 530,1000" />
      <polygon points="470,530 470,900 350,650 0,530" />
      <polygon points="530,470 530,100 650,350 1000,470" />
      <polygon points="470,470 100,470 350,350 470,0" />
    </svg>
    <img
      v-else
      :src="src"
      alt=""
      decoding="async"
      :class="[
        'block size-full',
        ['singbox', 'mihomo'].includes(client) ? 'object-contain' : 'object-cover',
      ]"
    />
  </span>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import UiModal from "@/components/ui/UiModal.vue";

const props = defineProps({ inline: Boolean, siteKey: String, complete: Function, cancel: Function });
const node = ref();
const error = ref("");
let widget;
let active = true;

onMounted(async () => {
  try {
    if (!window.turnstile) {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.onload = resolve;
        script.onerror = () => { script.remove(); reject(Error("无法加载人机验证")); };
        document.head.append(script);
      });
    }
    if (!active) return;
    widget = window.turnstile.render(node.value, {
      sitekey: props.siteKey,
      callback: props.complete,
      "expired-callback": () => { if (props.inline) props.complete(""); },
      "error-callback": () => { error.value = "人机验证失败，请关闭后重试"; },
    });
  } catch (err) {
    error.value = err.message;
  }
});

onBeforeUnmount(() => {
  active = false;
  if (widget !== undefined) window.turnstile.remove(widget);
});
</script>

<template>
  <template v-if="inline">
    <div ref="node" />
    <p v-if="error" class="text-sm text-danger">{{ error }}</p>
  </template>
  <UiModal v-else open title="人机验证" @close="cancel">
    <div ref="node" />
    <p v-if="error" class="text-sm text-danger">{{ error }}</p>
  </UiModal>
</template>

<script setup>
import { onMounted, ref } from "vue";
import { useStudio } from "@/stores";
import UiModal from "@/components/ui/UiModal.vue";
import UiButton from "@/components/ui/UiButton.vue";

const props = defineProps({
  url: { type: String, required: true },
});

const store = useStudio();
const count = ref(0);
const rects = ref([]);
const errorMsg = ref("");

onMounted(async () => {
  try {
    const { default: qrcode } = await import("qrcode-generator");
    const qr = qrcode(0, "M");
    qr.addData(props.url);
    qr.make();
    const n = qr.getModuleCount();
    const dark = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qr.isDark(r, c)) dark.push([c, r]);
      }
    }
    count.value = n;
    rects.value = dark;
  } catch {
    errorMsg.value = "链接太长，无法生成二维码，请直接复制链接。";
  }
});

async function copy() {
  try {
    await store.copyConversionLink();
  } catch (err) {
    store.toast(err.message);
  }
}
</script>

<template>
  <UiModal open title="订阅二维码" @close="store.closeModal()">
    <div class="flex flex-col items-center gap-3 py-2 text-center">
      <div
        v-if="count"
        class="rounded-xl border border-line bg-white p-4 shadow-xs"
      >
        <svg
          :viewBox="`-2 -2 ${count + 4} ${count + 4}`"
          class="size-56"
          role="img"
          aria-label="订阅二维码"
        >
          <rect
            :x="-2"
            :y="-2"
            :width="count + 4"
            :height="count + 4"
            fill="#ffffff"
          />
          <rect
            v-for="([x, y], idx) in rects"
            :key="idx"
            :x="x"
            :y="y"
            width="1"
            height="1"
            fill="#111827"
          />
        </svg>
      </div>
      <p v-else-if="errorMsg" class="text-sm text-danger">{{ errorMsg }}</p>
      <p v-else class="text-sm text-muted">正在生成二维码…</p>
      <p class="text-xs text-muted">使用客户端扫描，导入当前订阅。</p>
    </div>

    <template #footer>
      <UiButton @click="store.closeModal()">关闭</UiButton>
      <UiButton variant="primary" @click="copy">复制链接</UiButton>
    </template>
  </UiModal>
</template>

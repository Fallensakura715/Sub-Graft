<script setup>
import { computed, ref } from "vue";
import { useSubGraft } from "@/stores";
import {
  CLIENTS,
  CLASH_LISTENER_TYPES,
  SINGBOX_INBOUND_TYPES,
  XRAY_EXTRA_INBOUND_TYPES,
  ruleTypeLabel,
  ruleTypesFor,
} from "@/shared/model.js";
import { readUpload } from "@/utils/backup.js";
import UiModal from "@/components/ui/UiModal.vue";
import UiSelect from "@/components/ui/UiSelect.vue";
import UiButton from "@/components/ui/UiButton.vue";

const props = defineProps({
  target: { type: String, required: true }, // rule | singbox-inbound | clash-listener | xray-inbound
  index: { type: Number, default: 0 },
});

const store = useSubGraft();

const meta = computed(() => {
  if (props.target === "rule") {
    const client = store.state.project.client;
    const ruleOptions =
      client === "singbox"
        ? [...ruleTypesFor(client), ["all", ruleTypeLabel("all", "singbox")]]
        : ruleTypesFor(client);
    return {
      title: "添加分流规则",
      fieldLabel: "规则类型",
      submitLabel: "添加规则",
      defaultVal: "domain_suffix",
      options: [
        ...ruleOptions,
        ["custom", "自定义配置片段"],
        ["import", "导入片段…"],
      ],
    };
  }
  if (props.target === "singbox-inbound") {
    return {
      title: "添加 sing-box 入站",
      fieldLabel: "入站类型",
      submitLabel: "添加入站",
      defaultVal: "mixed",
      options: [
        ...SINGBOX_INBOUND_TYPES,
        ["custom", "自定义 JSON 入站"],
        ["import", "导入片段…"],
      ],
    };
  }
  if (props.target === "clash-listener") {
    return {
      title: "添加 Clash 监听入站",
      fieldLabel: "监听类型",
      submitLabel: "添加监听",
      defaultVal: "mixed",
      options: [
        ...CLASH_LISTENER_TYPES,
        ["custom", "自定义 YAML 监听"],
        ["import", "导入片段…"],
      ],
    };
  }
  return {
    title: "添加 Xray 扩展入站",
    fieldLabel: "入站类型",
    submitLabel: "添加入站",
    defaultVal: "socks",
    options: [
      ...XRAY_EXTRA_INBOUND_TYPES,
      ["custom", "自定义 JSON 入站"],
      ["import", "导入片段…"],
    ],
  };
});

const selected = ref(meta.value.defaultVal);

async function submit() {
  const val = selected.value;
  if (props.target === "rule") {
    if (val === "import") {
      const ext = CLIENTS[store.state.project.client].ext;
      const text = await readUpload(ext === "yaml" ? ".yaml,.yml,.txt" : `.${ext},.txt`);
      if (text === null) return;
      store.closeModal();
      store.addRuleAt(props.index, "custom", text);
      return;
    }
    store.closeModal();
    store.addRuleAt(props.index, val);
    return;
  }

  const listKey =
    props.target === "singbox-inbound"
      ? "inbounds"
      : props.target === "clash-listener"
        ? "listeners"
        : "extraInbounds";

  if (val === "import") {
    const accept = props.target === "clash-listener" ? ".yaml,.yml,.txt" : ".json,.txt";
    const text = await readUpload(accept);
    if (text === null) return;
    store.closeModal();
    store.addInboundItem(listKey, "custom", props.index, text);
    return;
  }
  store.closeModal();
  store.addInboundItem(listKey, val, props.index);
}
</script>

<template>
  <UiModal open :title="meta.title" @close="store.closeModal()" @submit="submit">
    <div class="flex flex-col gap-1.5">
      <span class="text-xs font-medium text-muted">{{ meta.fieldLabel }}</span>
      <UiSelect v-model="selected" :options="meta.options" :aria-label="meta.fieldLabel" />
    </div>

    <template #footer>
      <UiButton @click="store.closeModal()">取消</UiButton>
      <UiButton variant="primary" @click="submit">{{ meta.submitLabel }}</UiButton>
    </template>
  </UiModal>
</template>

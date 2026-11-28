<script setup>
import { computed } from "vue";
import { useStudio } from "@/stores";
import { selectedTemplate, templatesFor } from "@/shared/model.js";
import UiIcon from "@/components/ui/UiIcon.vue";

const props = defineProps({
  close: { type: Function, required: true },
});

const store = useStudio();

const currentTpl = computed(() => selectedTemplate(store.state.project));

const builtInTemplates = computed(() =>
  templatesFor(store.state.project.client),
);

const customTemplates = computed(() =>
  store.state.project.customTemplates.filter(
    (t) => t.client === store.state.project.client,
  ),
);

async function onChooseTemplate(id) {
  props.close();
  try {
    await store.chooseTemplate(id);
  } catch (err) {
    store.toast(err.message);
  }
}
</script>

<template>
  <div class="studio-menu-heading">内置模板</div>
  <button
    v-for="tpl in builtInTemplates"
    :key="tpl.id"
    type="button"
    role="menuitemradio"
    :aria-checked="!store.isBackendDefault.value && store.cfg.value.templateId === tpl.id"
    :class="[
      'studio-menu-item',
      !store.isBackendDefault.value && store.cfg.value.templateId === tpl.id
        ? 'bg-hover font-semibold text-ink-strong'
        : '',
    ]"
    @click="onChooseTemplate(tpl.id)"
  >
    <span class="truncate">{{ tpl.name }}</span>
    <UiIcon
      v-if="!store.isBackendDefault.value && store.cfg.value.templateId === tpl.id"
      name="check"
      :size="14"
      class="shrink-0 text-accent"
    />
  </button>

  <template v-if="customTemplates.length">
    <div class="studio-menu-heading mt-1">我的模板</div>
    <button
      v-for="tpl in customTemplates"
      :key="tpl.id"
      type="button"
      role="menuitemradio"
      :aria-checked="!store.isBackendDefault.value && store.cfg.value.templateId === tpl.id"
      :class="[
        'studio-menu-item',
        !store.isBackendDefault.value && store.cfg.value.templateId === tpl.id
          ? 'bg-hover font-semibold text-ink-strong'
          : '',
      ]"
      @click="onChooseTemplate(tpl.id)"
    >
      <span class="truncate">{{ tpl.name }}</span>
      <UiIcon
        v-if="!store.isBackendDefault.value && store.cfg.value.templateId === tpl.id"
        name="check"
        :size="14"
        class="shrink-0 text-accent"
      />
    </button>
  </template>

  <div class="mt-1.5 space-y-0.5 pt-1">
    <button
      type="button"
      role="menuitem"
      class="studio-menu-item justify-start"
      @click="close(); store.openModal('save-template', '保存为自定义模板')"
    >
      <UiIcon name="save" :size="14" class="text-muted" />
      <span>保存为新模板</span>
    </button>
    <button
      v-if="currentTpl"
      type="button"
      role="menuitem"
      class="studio-menu-item justify-start"
      @click="close(); store.openModal('reset-template', '恢复模板默认值')"
    >
      <UiIcon name="refresh" :size="14" class="text-muted" />
      <span>恢复当前模板默认</span>
    </button>
    <button
      type="button"
      role="menuitem"
      class="studio-menu-item justify-start"
      @click="close(); store.newBlankTemplate()"
    >
      <UiIcon name="plus" :size="14" class="text-muted" />
      <span>新建空白配置</span>
    </button>
    <button
      type="button"
      role="menuitem"
      class="studio-menu-item justify-start"
      @click="close(); store.navigate('settings')"
    >
      <UiIcon name="settings" :size="14" class="text-muted" />
      <span>管理全部模板</span>
    </button>
  </div>
</template>

<script setup>
import { useId } from "vue";
import { useSubGraft } from "@/stores";
import { CLIENTS, templateDisplayName } from "@/shared/model.js";
import { useI18n } from "@/composables/use-i18n.js";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import ClientLogo from "@/components/ui/ClientLogo.vue";

const CLIENT_ENTRIES = Object.entries(CLIENTS);

const store = useSubGraft();
const { t, locale } = useI18n();
const projectNameId = useId();

function openClientConfig(clientId) {
  store.switchClient(clientId);
  store.navigate("config", "general");
}

async function useSavedTemplate(tpl) {
  try {
    store.switchClient(tpl.client, { deferSave: true });
    await store.chooseTemplate(tpl.id);
    store.navigate("convert");
  } catch (err) {
    store.toast(err.message);
  }
}

function deleteSavedTemplate(id) {
  store.state.project.customTemplates =
    store.state.project.customTemplates.filter((tpl) => tpl.id !== id);
  store.save({ immediatePersist: true });
}
</script>

<template>
  <section id="template-settings" class="subgraft-panel scroll-mt-4 p-5 max-md:scroll-mt-[calc(var(--subgraft-mobile-top-chrome-h)+1rem)]">
    <div class="mb-4 flex flex-wrap items-center gap-2">
      <UiIcon name="layers" :size="16" class="text-muted" />
      <h2 tabindex="-1" class="text-md font-semibold text-ink-strong">{{ t("配置列表", "Configurations") }}</h2>
      <span class="flex-1" />
      <UiButton
        variant="soft-primary"
        size="sm"
        @click="store.newBlankTemplate()"
      >
        <UiIcon name="plus" :size="15" />
        <span>{{ t("新建空白模板", "New Blank Template") }}</span>
      </UiButton>
    </div>

    <label :for="projectNameId" class="mb-3 flex flex-col gap-1.5">
      <span class="text-sm font-medium text-ink">{{ t("当前项目名称", "Current Project Name") }}</span>
      <input
        :id="projectNameId"
        :name="projectNameId"
        :value="store.state.project.name"
        type="text"
        class="subgraft-input"
        @input="
          store.state.project.name = $event.target.value;
          store.saveTyping('project-name');
        "
        @blur="store.endEditGroup()"
      />
    </label>

    <div class="grid grid-cols-1 gap-x-5 sm:grid-cols-2">
      <div
        v-for="[id, client] in CLIENT_ENTRIES"
        :key="id"
        class="flex items-center gap-2.5 border-b border-line-subtle py-3 transition-colors duration-150"
      >
        <ClientLogo :client="id" size="sm" />
        <div class="min-w-0 flex-1">
          <strong class="block truncate text-sm font-medium text-ink-strong">
            {{ client.name }}
          </strong>
          <small class="mt-0.5 block truncate text-xs text-muted">
            {{
              store.state.project.clients[id].templateId
                ? templateDisplayName(
                    store.state.project.clients[id].templateId,
                    store.state.project.clients[id].templateName,
                    locale,
                  )
                : t("尚未创建配置", "Not configured yet")
            }}
          </small>
        </div>
        <UiButton variant="ghost" size="sm" @click="openClientConfig(id)">
          {{ t("编辑", "Edit") }}
        </UiButton>
      </div>
    </div>

    <h3 class="mt-5 mb-2.5 text-xs font-semibold text-muted">
      {{ t("我的模板", "My Templates") }}
    </h3>
    <UiEntryList class="flex flex-col">
      <div
        v-for="tpl in store.state.project.customTemplates"
        :key="tpl.id"
        class="flex items-center gap-2 border-t border-line-subtle py-2.5 transition-colors duration-150"
      >
        <span class="flex min-w-0 flex-1 items-center gap-2 text-sm text-ink-strong">
          <UiIcon name="file" :size="15" class="flex-none text-muted" />
          <span class="truncate">{{ tpl.name }}</span>
          <small class="flex-none text-xs text-muted">
            {{ CLIENTS[tpl.client]?.name || tpl.client }}
          </small>
        </span>
        <UiButton variant="soft-primary" size="sm" @click="useSavedTemplate(tpl)">
          {{ t("使用", "Use") }}
        </UiButton>
        <UiButton
          variant="danger"
          size="sm"
          icon-only
          :title="t('删除模板', 'Delete template')"
          :aria-label="t('删除模板', 'Delete template')"
          @click="deleteSavedTemplate(tpl.id)"
        >
          <UiIcon name="trash" :size="15" />
        </UiButton>
      </div>
    </UiEntryList>
    <Transition name="subgraft-fade">
      <p
        v-if="!store.state.project.customTemplates.length"
        class="text-xs leading-relaxed text-muted"
      >
        {{ t("还没有个人模板。在配置页面编辑后，可以保存为模板。", "No custom templates yet. Edit a config and save it as a reusable template.") }}
      </p>
    </Transition>
  </section>
</template>

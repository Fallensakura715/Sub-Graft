<script setup>
import { useId } from "vue";
import { useSubGraft } from "@/stores";
import { CLIENTS } from "@/shared/model.js";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiEntryList from "@/components/ui/UiEntryList.vue";
import ClientLogo from "@/components/ui/ClientLogo.vue";

const CLIENT_ENTRIES = Object.entries(CLIENTS);

const store = useSubGraft();
const projectNameId = useId();

function openClientConfig(clientId) {
  store.switchClient(clientId);
  store.navigate("config", "general");
}

async function useSavedTemplate(tpl) {
  try {
    store.switchClient(tpl.client);
    await store.installTemplate(tpl.id);
    store.save({ immediatePersist: true });
    store.navigate("convert");
  } catch (err) {
    store.toast(err.message);
  }
}

function deleteSavedTemplate(id) {
  store.state.project.customTemplates =
    store.state.project.customTemplates.filter((t) => t.id !== id);
  store.save({ immediatePersist: true });
}
</script>

<template>
  <section id="template-settings" class="subgraft-panel scroll-mt-4 p-5">
    <div class="mb-4 flex items-center gap-2">
      <UiIcon name="layers" :size="16" class="text-muted" />
      <h2 class="text-md font-semibold text-ink-strong">配置列表</h2>
      <span class="flex-1" />
      <UiButton
        variant="soft-primary"
        size="sm"
        @click="store.newBlankTemplate()"
      >
        <UiIcon name="plus" :size="15" />
        <span>新建空白模板</span>
      </UiButton>
    </div>

    <label :for="projectNameId" class="mb-3 flex flex-col gap-1.5">
      <span class="text-sm font-medium text-ink">当前项目名称</span>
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
                ? store.state.project.clients[id].templateName
                : "尚未创建配置"
            }}
          </small>
        </div>
        <UiButton variant="ghost" size="sm" @click="openClientConfig(id)">
          编辑
        </UiButton>
      </div>
    </div>

    <h3 class="mt-5 mb-2.5 text-xs font-semibold text-muted">
      我的模板
    </h3>
    <UiEntryList class="flex flex-col">
      <div
        v-for="t in store.state.project.customTemplates"
        :key="t.id"
        class="flex items-center gap-2 border-t border-line-subtle py-2.5 transition-colors duration-150"
      >
        <span class="flex min-w-0 flex-1 items-center gap-2 text-sm text-ink-strong">
          <UiIcon name="file" :size="15" class="flex-none text-muted" />
          <span class="truncate">{{ t.name }}</span>
          <small class="flex-none text-xs text-muted">
            {{ CLIENTS[t.client]?.name || t.client }}
          </small>
        </span>
        <UiButton variant="soft-primary" size="sm" @click="useSavedTemplate(t)">
          使用
        </UiButton>
        <UiButton
          variant="danger"
          size="sm"
          icon-only
          title="删除模板"
          aria-label="删除模板"
          @click="deleteSavedTemplate(t.id)"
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
        还没有个人模板。在配置页面编辑后，可以保存为模板。
      </p>
    </Transition>
  </section>
</template>

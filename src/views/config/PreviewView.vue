<script setup>
import { computed, ref } from "vue";
import { useSubGraft } from "@/stores";
import { CLIENTS, supportsRemoteSubscriptions } from "@/shared/model.js";
import SectionHeader from "@/components/subgraft/SectionHeader.vue";
import UiSegmented from "@/components/ui/UiSegmented.vue";
import UiButton from "@/components/ui/UiButton.vue";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiSwitch from "@/components/ui/UiSwitch.vue";
import CodeEditor from "@/components/subgraft/CodeEditor.vue";
import UiScrollbar from "@/components/ui/UiScrollbar.vue";

const store = useSubGraft();
const diagListRef = ref(null);

const clientMeta = computed(() => CLIENTS[store.state.project.client]);
const supportsRemote = computed(() => supportsRemoteSubscriptions(store.state.project.client));
const inlineNodes = computed(() => Boolean(store.cfg.value?.inlineNodes));

function toggleInlineNodes(value) {
  store.setInlineNodes(value);
  if (store.state.project.subscriptions.some((s) => s.url) && previewMode.value !== "full") {
    void store.generatePreview("full", false);
  }
}
const errors = computed(() => store.state.compileResult?.errors || []);
const errorIssues = computed(() =>
  store.validationIssues.value.length
    ? store.validationIssues.value
    : errors.value.map((message) => ({ message, section: "" })),
);
const warnings = computed(() => store.state.compileResult?.warnings || []);
const previewMode = computed(() => store.state.compileResult?.mode || "template");
const canEdit = computed(
  () => Boolean(store.state.compileResult?.text) && !errors.value.length,
);

function switchPreviewMode(mode) {
  if (store.state.compileBusy) return;
  void store.generatePreview(mode);
}

function openEditModal() {
  if (!canEdit.value) return;
  store.openModal(
    "preview-edit",
    `${clientMeta.value.name}.${clientMeta.value.ext} · 编辑配置`,
  );
}

async function onCopy() {
  try {
    await store.copyConfig();
  } catch (err) {
    store.toast(err.message);
  }
}

function onDownload() {
  try {
    store.downloadConfig();
  } catch (err) {
    store.toast(err.message);
  }
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <!-- Top Header: Mode segmented control separated from primary export action -->
    <SectionHeader title="完整配置" class="!mb-2.5 flex-none">
      <template #actions>
        <UiSegmented
          :model-value="previewMode"
          :options="[
            ['template', '模板预览'],
            ['full', '完整配置'],
          ]"
          label="预览模式"
          :disabled="store.state.compileBusy"
          @update:model-value="switchPreviewMode"
        />

        <span
          aria-hidden="true"
          class="mx-0.5 hidden h-5 w-px bg-line sm:inline-block"
        />

        <UiButton
          variant="primary"
          size="sm"
          @click="store.openModal('export', '导出配置')"
        >
          导出配置
        </UiButton>
      </template>
    </SectionHeader>

    <section
      aria-label="配置文件"
      class="subgraft-panel flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
    >
      <!-- File Bar with uniform borderless action buttons -->
      <div
        class="flex flex-none flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-1.5"
      >
        <h2 class="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-ink-strong">
          <UiIcon name="fileCode" :size="15" class="flex-none text-muted" />
          <span class="flex min-w-0 items-baseline whitespace-nowrap">
            <span class="min-w-0 truncate">{{ clientMeta.name }}</span>
            <span class="flex-none font-sans text-xs font-normal text-muted">.{{ clientMeta.ext }}</span>
          </span>
          <span
            v-if="store.state.previewEdited"
            class="subgraft-badge ml-1 rounded-sm bg-badge-bg px-1.5 text-xs font-medium text-badge-ink"
          >
            已手动修改
          </span>
        </h2>

        <div class="flex flex-none items-center gap-1.5">
          <div
            v-if="supportsRemote"
            class="mr-1 flex items-center gap-1.5 text-xs text-muted"
            title="关闭时写入远程订阅链接；开启时内嵌全部订阅节点"
          >
            <span class="select-none">内嵌节点</span>
            <UiSwitch
              :model-value="inlineNodes"
              label="内嵌节点"
              @update:model-value="toggleInlineNodes"
            />
          </div>
          <UiButton
            variant="ghost"
            size="xs"
            :disabled="!canEdit"
            @click="openEditModal"
          >
            <UiIcon name="edit" :size="13" />
            <span>编辑</span>
          </UiButton>

          <UiButton
            variant="ghost"
            size="xs"
            :disabled="!canEdit"
            @click="onCopy"
          >
            <UiIcon name="copy" :size="13" />
            <span>复制</span>
          </UiButton>
          <UiButton
            variant="ghost"
            size="xs"
            :disabled="!canEdit"
            @click="onDownload"
          >
            <UiIcon name="download" :size="13" />
            <span>下载</span>
          </UiButton>
        </div>
      </div>

      <!-- Compile Errors & Warnings -->
      <Transition name="subgraft-fade">
        <div
          v-if="errorIssues.length || warnings.length"
          class="relative flex-none border-b border-line"
        >
          <ul
            ref="diagListRef"
            aria-label="配置提示"
            class="m-0 grid max-h-28 list-none gap-px overflow-auto overscroll-contain bg-line-subtle p-0"
          >
          <li
            v-for="(issue, i) in errorIssues"
            :key="'e' + i"
            class="flex items-center gap-2 border-l-2 border-danger bg-danger-soft px-3 py-1.5 text-xs leading-snug break-words text-danger"
          >
            <strong class="subgraft-badge flex-none rounded-sm bg-danger/15 px-1.5 text-xs font-semibold text-danger">
              错误
            </strong>
            <span class="min-w-0 flex-1">{{ issue.message }}</span>
            <UiButton
              v-if="issue.section"
              variant="ghost"
              size="xs"
              class="flex-none text-danger hover:bg-danger/10 hover:text-danger"
              @click="store.jumpToValidationSection(issue.section)"
            >
              <span>定位</span>
              <UiIcon name="arrow" :size="12" />
            </UiButton>
          </li>
          <li
            v-for="(msg, i) in warnings"
            :key="'w' + i"
            class="flex items-center gap-2 border-l-2 border-accent bg-accent-soft/65 px-3 py-1.5 text-xs leading-snug break-words text-ink"
          >
            <strong class="subgraft-badge flex-none rounded-sm bg-accent-soft px-1.5 text-xs font-semibold text-accent">
              提示
            </strong>
            <span class="min-w-0 flex-1">{{ msg }}</span>
          </li>
          </ul>
          <UiScrollbar :target="diagListRef" :watch-key="errorIssues.length + warnings.length" />
        </div>
      </Transition>

      <CodeEditor
        :model-value="store.state.compileBusy ? '正在生成配置…' : store.state.previewDraft"
        :format="clientMeta.ext"
        scope="preview"
        readonly
        :rows="24"
        tall
        class="!rounded-none !border-0"
        placeholder="点击上方“模板预览”或“完整配置”。"
      />
    </section>
  </div>
</template>

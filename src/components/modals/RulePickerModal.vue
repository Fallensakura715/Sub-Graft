<script setup>
import { computed } from "vue";
import { useStudio } from "@/stores";
import { REPOS, compatible, configuredRuleSources } from "@/shared/model.js";
import { ruleDisplayName } from "@/utils/format-label.js";
import UiModal from "@/components/ui/UiModal.vue";
import UiSelect from "@/components/ui/UiSelect.vue";
import UiButton from "@/components/ui/UiButton.vue";

const store = useStudio();

const repoOptions = REPOS.map((r) => [r.id, r.label]);
const extOptions = [
  ["compatible", "当前客户端兼容"],
  ["all", "全部格式"],
  ["mrs", ".mrs"],
  ["srs", ".srs"],
  ["list", ".list"],
  ["json", ".json"],
  ["yaml", ".yaml"],
];

const currentRepo = computed(
  () => REPOS.find((r) => r.id === store.state.repoId) || REPOS[0],
);

const githubUrl = computed(() => {
  const repo = currentRepo.value;
  const folder =
    store.state.repoFolder === "__root__"
      ? ""
      : store.state.repoFolder ||
        (["meta", "sing"].includes(store.state.repoId)
          ? "geo/geosite"
          : repo.prefix.replace(/\/$/, ""));
  const tail = folder
    ? "/" + folder.split("/").map(encodeURIComponent).join("/")
    : "";
  return `https://github.com/${repo.owner}/${repo.repo}/tree/${encodeURIComponent(repo.branch)}${tail}`;
});

const activeRuleTitle = computed(() => {
  if (!store.state.activeRuleId) return "";
  const rule = store.cfg.value.rules.find(
    (r) => r.id === store.state.activeRuleId,
  );
  return rule ? ruleDisplayName(rule, store.state.project.client) : "";
});

const configuredFiles = computed(() => configuredRuleSources(store.cfg.value));

const filteredFiles = computed(() => {
  const q = store.state.repoSearch.toLowerCase();
  return store.state.repoFiles.filter((f) => {
    const extOk =
      store.state.repoExt === "all"
        ? true
        : store.state.repoExt === "compatible"
          ? compatible(f, store.state.project.client)
          : f.ext === store.state.repoExt;
    return extOk && f.path.toLowerCase().includes(q);
  });
});

const quickFolders = computed(() =>
  ["meta", "sing"].includes(store.state.repoId)
    ? ["geo/geosite", "geo/geoip", "geo-lite/geosite", "geo-lite/geoip", "asn"]
    : [],
);

const parentFolder = computed(() => {
  const root = currentRepo.value.prefix.replace(/\/$/, "");
  if (store.state.repoFolder === root) return null;
  return store.state.repoFolder.split("/").slice(0, -1).join("/") || "/";
});

function onRepoChange(id) {
  store.state.repoId = id;
  store.state.repoFiles = [];
  store.state.repoFolders = [];
  store.state.repoFolder = "";
  store.state.repoLoaded = "";
  store.state.repoError = "";
  void store.loadRepo();
}

function openFolder(folder) {
  store.state.repoFolder = folder === "/" ? "__root__" : folder;
  void store.loadRepo();
}

function toggleFile(file, checked) {
  store.state.selectionFiles.set(file.url, file);
  if (checked) store.state.selectedFiles.add(file.url);
  else store.state.selectedFiles.delete(file.url);
}

function confirm() {
  try {
    store.confirmRuleSources();
  } catch (err) {
    store.toast(err.message);
  }
}
</script>

<template>
  <UiModal
    open
    wide
    :title="store.state.activeRuleId ? '选择规则集' : '在线规则仓库'"
    @close="store.closeModal()"
  >
    <!-- Already configured sources (when picking for an existing rule) -->
    <section
      v-if="store.state.activeRuleId"
      class="rounded-lg bg-canvas"
    >
      <div class="flex items-center justify-between border-b border-line-subtle px-3 py-2">
        <h3 class="text-xs font-semibold text-ink-strong">已添加的规则集</h3>
        <span class="rounded-full bg-badge-bg px-2 py-0.5 text-xs text-badge-ink">
          {{ configuredFiles.length }} 个
        </span>
      </div>
      <div v-if="configuredFiles.length" class="max-h-36 divide-y divide-line-subtle overflow-y-auto">
        <label
          v-for="file in configuredFiles"
          :key="file.url"
          class="flex cursor-pointer items-center gap-2.5 px-3 py-1.5 text-xs hover:bg-hover/50"
        >
          <input
            type="checkbox"
            :checked="store.state.selectedFiles.has(file.url)"
            class="size-3.5 accent-accent"
            @change="toggleFile(file, $event.target.checked)"
          />
          <span class="min-w-0 flex-1 truncate">
            <span class="font-medium text-ink-strong">{{ file.name }}</span>
            <small class="ml-1.5 text-muted">{{ file.path }}</small>
          </span>
          <a
            :href="file.url"
            target="_blank"
            rel="noopener noreferrer"
            class="shrink-0 text-accent hover:underline"
            @click.stop
          >
            原文件 ↗
          </a>
        </label>
      </div>
      <p v-else class="px-3 py-2 text-xs text-muted">尚未添加规则集。</p>
    </section>

    <!-- Repo toolbar -->
    <div class="space-y-2.5">
      <div class="flex flex-wrap items-center gap-2">
        <div class="w-56">
          <UiSelect
            :model-value="store.state.repoId"
            :options="repoOptions"
            size="sm"
            aria-label="选择规则仓库"
            @update:model-value="onRepoChange"
          />
        </div>
        <UiButton
          size="sm"
          :variant="store.state.repoLoaded ? 'default' : 'soft-primary'"
          :disabled="store.state.repoBusy"
          @click="store.loadRepo()"
        >
          {{ store.state.repoBusy ? "读取中…" : "读取仓库" }}
        </UiButton>
        <a
          :href="githubUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="ml-auto text-xs text-accent hover:underline"
        >
          在 GitHub 打开原目录 ↗
        </a>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <input
          id="rule-picker-search"
          name="rule-picker-search"
          v-model="store.state.repoSearch"
          data-no-enter-submit
          type="text"
          placeholder="搜索文件名或目录…"
          aria-label="搜索规则集"
          class="studio-input min-h-8 flex-1 text-xs"
        />
        <div class="w-40">
          <UiSelect
            v-model="store.state.repoExt"
            :options="extOptions"
            size="sm"
            aria-label="文件类型"
          />
        </div>
      </div>

      <p class="rounded-md bg-canvas px-3 py-1.5 text-xs text-muted">
        {{
          store.state.activeRuleId
            ? `将选中的文件追加到「${activeRuleTitle}」中使用。`
            : "选择多个文件后，创建一条包含多个规则集的规则。"
        }}
      </p>
    </div>

    <!-- Results -->
    <div v-if="store.state.repoBusy" class="py-8 text-center text-sm text-muted">
      正在读取 GitHub 仓库文件树…
    </div>
    <div
      v-else-if="store.state.repoError"
      class="rounded-lg border border-danger/30 bg-danger-soft p-3 text-xs text-danger"
    >
      <p>{{ store.state.repoError }}</p>
      <a
        :href="githubUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="mt-1 inline-block underline"
      >
        在 GitHub 打开原目录 ↗
      </a>
    </div>
    <div
      v-else-if="!store.state.repoLoaded"
      class="py-8 text-center text-sm text-muted"
    >
      点击“读取仓库”获取文件列表。不会自动下载全部规则文件。
    </div>
    <div v-else class="space-y-2">
      <div class="text-xs text-muted">
        {{ currentRepo.label }} / {{ store.state.repoFolder }} ·
        {{ filteredFiles.length }} 个匹配文件
        <span v-if="filteredFiles.length > 250">· 当前显示前 250 个，请搜索缩小范围</span>
      </div>

      <div class="flex flex-wrap gap-1.5">
        <UiButton
          v-if="parentFolder !== null"
          size="sm"
          @click="openFolder(parentFolder)"
        >
          ↑ 上级目录
        </UiButton>
        <UiButton
          v-for="qf in quickFolders"
          :key="qf"
          size="sm"
          @click="openFolder(qf)"
        >
          {{ qf }}
        </UiButton>
        <UiButton
          v-for="folder in store.state.repoFolders"
          :key="folder.path"
          size="sm"
          @click="openFolder(folder.path)"
        >
          ▸ {{ folder.name }}
        </UiButton>
      </div>

      <div
        v-if="filteredFiles.length"
        class="max-h-72 divide-y divide-line-subtle overflow-y-auto rounded-lg border border-line"
      >
        <label
          v-for="f in filteredFiles.slice(0, 250)"
          :key="f.url"
          :class="[
            'flex items-center gap-2.5 px-3 py-1.5 text-xs',
            compatible(f, store.state.project.client)
              ? 'cursor-pointer hover:bg-hover/50'
              : 'opacity-55',
          ]"
        >
          <input
            type="checkbox"
            :checked="store.state.selectedFiles.has(f.url)"
            :disabled="!compatible(f, store.state.project.client)"
            class="size-3.5 accent-accent"
            @change="toggleFile(f, $event.target.checked)"
          />
          <span class="min-w-0 flex-1 truncate">
            <span class="font-medium text-ink-strong">{{ f.name }}</span>
            <small class="ml-1.5 text-muted">{{ f.path }}</small>
          </span>
          <a
            :href="f.url"
            target="_blank"
            rel="noopener noreferrer"
            class="shrink-0 text-accent hover:underline"
            @click.stop
          >
            原文件 ↗
          </a>
          <span
            :class="[
              'studio-ext-tag',
              compatible(f, store.state.project.client)
                ? ''
                : '!bg-canvas !text-muted',
            ]"
          >
            <span>{{ f.ext }}{{ compatible(f, store.state.project.client) ? "" : " · 不兼容" }}</span>
          </span>
        </label>
      </div>
      <div v-else class="py-6 text-center text-xs text-muted">
        没有符合筛选条件的文件。
      </div>
    </div>

    <template #footer>
      <span class="mr-auto text-xs font-medium text-muted">
        已选 {{ store.state.selectedFiles.size }} 个文件
      </span>
      <UiButton @click="store.closeModal()">取消</UiButton>
      <UiButton variant="primary" @click="confirm">
        {{ store.state.activeRuleId ? "确认选择" : "添加到规则" }}
      </UiButton>
    </template>
  </UiModal>
</template>

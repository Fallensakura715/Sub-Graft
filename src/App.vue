<script setup>
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { provideStudio } from "@/stores";
import { useDragSort } from "@/composables/use-drag-sort.js";
import { useScrollReveal } from "@/composables/use-scroll-reveal.js";
import AppTopbar from "@/components/layout/AppTopbar.vue";
import AppSidebar from "@/components/layout/AppSidebar.vue";
import SubscriptionsView from "@/views/SubscriptionsView.vue";
import ValidationBanner from "@/components/studio/ValidationBanner.vue";
import ModalHost from "@/components/modals/ModalHost.vue";
import UiToast from "@/components/ui/UiToast.vue";

const SettingsView = defineAsyncComponent(() => import("@/views/SettingsView.vue"));
const GeneralView = defineAsyncComponent(() => import("@/views/config/GeneralView.vue"));
const GroupsView = defineAsyncComponent(() => import("@/views/config/GroupsView.vue"));
const RulesView = defineAsyncComponent(() => import("@/views/config/RulesView.vue"));
const DnsView = defineAsyncComponent(() => import("@/views/config/DnsView.vue"));
const InboundsView = defineAsyncComponent(() => import("@/views/config/InboundsView.vue"));
const PanelView = defineAsyncComponent(() => import("@/views/config/PanelView.vue"));
const MitmView = defineAsyncComponent(() => import("@/views/config/MitmView.vue"));
const PreviewView = defineAsyncComponent(() => import("@/views/config/PreviewView.vue"));

const store = provideStudio();
const mainRef = ref(null);
const mobileNavHidden = ref(false);
let scrollAnchor = 0;

function updateMobileNavigation(event) {
  if (!matchMedia("(width < 48rem)").matches) return;
  const top = Math.max(0, event.currentTarget.scrollTop);
  if (top <= 12) {
    mobileNavHidden.value = false;
    scrollAnchor = top;
  } else if (top > scrollAnchor + 12) {
    mobileNavHidden.value = true;
    scrollAnchor = top;
  } else if (top < scrollAnchor - 12) {
    mobileNavHidden.value = false;
    scrollAnchor = top;
  }
}

useDragSort((zone, from, to, meta) => {
  if (meta?.type === "add-row") {
    store.setAddPosition(zone, to);
    return;
  }
  if (meta?.nextAddPos !== undefined) {
    store.setAddPosition(zone, meta.nextAddPos);
  }
  if (from !== to) {
    store.reorderZone(zone, from, to, { commit: true });
  }
});
useScrollReveal();

const configComponents = {
  general: GeneralView,
  groups: GroupsView,
  rules: RulesView,
  dns: DnsView,
  inbounds: InboundsView,
  panel: PanelView,
  mitm: MitmView,
  preview: PreviewView,
};

const activeConfigView = computed(
  () => configComponents[store.state.page] || GeneralView,
);

const isPreviewPage = computed(
  () => store.state.appView === "config" && store.state.page === "preview",
);

const configRouteKey = computed(
  () => `${store.state.page}:${store.state.project.client}`,
);

function resetMainScroll() {
  mobileNavHidden.value = false;
  scrollAnchor = 0;
  if (mainRef.value) mainRef.value.scrollTop = 0;
}

watch(
  () => store.state.tabVersion,
  () => {
    resetMainScroll();
  },
);

const systemTheme =
  typeof matchMedia === "function"
    ? matchMedia("(prefers-color-scheme: dark)")
    : null;
const syncTheme = () => store.applyTheme();
const flushBeforeUnload = () => store.flushPersist();
const confirmBeforeUnload = (event) => {
  store.flushPersist();
  if (store.hasUnsavedDraft() || store.hasVolatileDraft()) {
    event.preventDefault();
    event.returnValue = "";
  }
};

onMounted(() => {
  store.applyTheme();
  if (
    store.state.appView === "config" &&
    store.state.page === "preview" &&
    !store.state.compileResult
  ) {
    void store.generatePreview("template", false);
  }
  systemTheme?.addEventListener("change", syncTheme);
  window.addEventListener("keydown", store.handleHistoryKeydown);
  window.addEventListener("focusout", store.endEditGroup);
  window.addEventListener("pagehide", flushBeforeUnload);
  window.addEventListener("beforeunload", confirmBeforeUnload);
});

onBeforeUnmount(() => {
  systemTheme?.removeEventListener("change", syncTheme);
  window.removeEventListener("keydown", store.handleHistoryKeydown);
  window.removeEventListener("focusout", store.endEditGroup);
  window.removeEventListener("pagehide", flushBeforeUnload);
  window.removeEventListener("beforeunload", confirmBeforeUnload);
  store.dispose();
});
</script>

<template>
  <div
    :data-mobile-nav-hidden="mobileNavHidden"
    class="mx-auto flex h-dvh min-h-0 w-[min(960px,calc(100vw-56px))] flex-col justify-center gap-2.5 max-[1050px]:w-[calc(100vw-32px)] max-md:w-full max-md:justify-start max-md:gap-0 max-md:p-0"
  >
    <AppTopbar />

    <div
      class="isolate flex min-h-0 w-full flex-col overflow-hidden rounded-[var(--radius-frame)] border border-frame-border bg-window shadow-frame md:h-[min(660px,calc(100dvh-132px))] max-md:h-full max-md:flex-1 max-md:rounded-none max-md:border-0 max-md:shadow-none"
    >
      <div class="flex h-0 min-h-0 flex-1 flex-col overflow-hidden bg-window md:flex-row">
        <Transition name="studio-sidebar">
          <AppSidebar v-if="store.state.appView === 'config'" />
        </Transition>

        <main
          ref="mainRef"
          id="main-content"
          @scroll.passive="updateMobileNavigation"
          :class="[
            'min-h-0 min-w-0 flex-1 overscroll-contain [overflow-anchor:none]',
            isPreviewPage
              ? 'flex flex-col overflow-hidden px-6 pt-5 pb-3 max-md:px-3.5 max-md:pt-[calc(113px+env(safe-area-inset-top))] max-md:pb-[calc(76px+env(safe-area-inset-bottom))]'
              : store.state.appView === 'convert'
                ? 'flex flex-col overflow-y-auto md:overflow-hidden max-md:pt-[calc(52px+env(safe-area-inset-top))] max-md:pb-[calc(82px+env(safe-area-inset-bottom))]'
                : store.state.appView === 'settings'
                  ? 'overflow-y-auto px-8 pt-6 pb-14 max-[1050px]:px-6 max-md:px-3.5 max-md:pt-[calc(58px+env(safe-area-inset-top))] max-md:pb-[calc(86px+env(safe-area-inset-bottom))]'
                  : 'overflow-y-auto px-6 pt-5 pb-14 max-md:px-3.5 max-md:pt-[calc(113px+env(safe-area-inset-top))] max-md:pb-[calc(86px+env(safe-area-inset-bottom))]',
          ]"
        >
          <Transition
            name="studio-page"
            mode="out-in"
            @after-leave="resetMainScroll"
          >
            <KeepAlive include="SubscriptionsView">
              <SubscriptionsView
                v-if="store.state.appView === 'convert'"
                key="convert"
                class="flex min-h-0 flex-1 flex-col"
              />
              <div
                v-else-if="store.state.appView === 'settings'"
                key="settings"
              >
                <SettingsView />
              </div>
              <div
                v-else-if="store.state.appView === 'config'"
                key="config"
                :class="isPreviewPage ? 'flex min-h-0 flex-1 flex-col' : ''"
              >
                <ValidationBanner />
                <Transition
                  name="studio-section"
                  mode="out-in"
                  @after-leave="resetMainScroll"
                >
                  <div
                    :key="configRouteKey"
                    :class="isPreviewPage ? 'flex min-h-0 flex-1 flex-col' : ''"
                  >
                    <component :is="activeConfigView" />
                  </div>
                </Transition>
              </div>
            </KeepAlive>
          </Transition>
        </main>
      </div>
    </div>

    <footer
      class="hidden flex-none pt-0.5 text-center text-xs leading-none tracking-wide text-muted select-none md:block"
    >
      © 2026 Subscription Studio
    </footer>

    <ModalHost />
    <UiToast
      :visible="store.state.toast.visible"
      :message="store.state.toast.message"
      :actions="store.state.toast.actions"
      @dismiss="store.dismissToast()"
    />
  </div>
</template>

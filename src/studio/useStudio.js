import { createBackupActions } from "./actions/backup.js";
import { createSubscriptionsActions } from "./actions/subscriptions.js";
import { createGroupsActions } from "./actions/groups.js";
import { createNetworkActions } from "./actions/network.js";
import { createDnsActions } from "./actions/dns.js";
import { createRulesActions } from "./actions/rules.js";
import { createTemplatesActions } from "./actions/templates.js";
import { createPreviewActions } from "./actions/preview.js";
import { createCommonActions } from "./actions/common.js";
import { onMounted, onUpdated, onBeforeUnmount } from "vue";
import { createStudioState } from "./state.js";
import { createEditorTools } from "./editor.js";
import { clone } from "../shared/model.js";
import { $, esc } from "./helpers.js";
import { createForms } from "./forms.js";
import { createSession } from "./session.js";
import { createLayout } from "./layout.js";
import { createEntries } from "./entries.js";
import { createDrag } from "./drag.js";
import { createRepository } from "./repository.js";
import { createSetupViews } from "./views/setup.js";
import { createRuleViews } from "./views/rule.js";
import { createDnsViews } from "./views/dns.js";
import { createNetworkViews } from "./views/network.js";
import { createMitmViews } from "./views/mitm.js";
import { createGroupViews } from "./views/group.js";
import { createGeneralViews } from "./views/general.js";
import { createPreviewViews } from "./views/preview.js";
import { createPreview } from "./preview.js";
import { createFields } from "./fields.js";
import { createApp } from "./app.js";
import { createClicks } from "./clicks.js";
import { bindDropdowns, repositionDropdowns, dismissDropdowns } from "./dropdowns.js";

export function useStudio() {
  const state = createStudioState();
  const app = {};
  const forms = {};
  const session = {};
  const layout = {};
  const entries = {};
  const drag = {};
  const repository = {};
  const setupViews = {};
  const ruleViews = {};
  const dnsViews = {};
  const networkViews = {};
  const mitmViews = {};
  const groupViews = {};
  const generalViews = {};
  const previewViews = {};
  const preview = {};
  const fields = {};
  const clicks = {};
  const editor = {};
  Object.assign(forms, createForms({ state, session }));
  Object.assign(session, createSession({ state, forms, preview, layout }));
  Object.assign(
    layout,
    createLayout({
      forms,
      state,
      mitmViews,
      setupViews,
      ruleViews,
      dnsViews,
      networkViews,
      groupViews,
      generalViews,
      previewViews,
      editor,
      repository,
      app,
    }),
  );
  Object.assign(
    entries,
    createEntries({ forms, drag, state, layout, session, repository }),
  );
  Object.assign(drag, createDrag({ forms, mitmViews, state, layout, session }));
  Object.assign(
    repository,
    createRepository({ state, forms, layout, session }),
  );
  Object.assign(setupViews, createSetupViews({ forms, state, layout }));
  Object.assign(
    ruleViews,
    createRuleViews({ forms, state, layout, repository }),
  );
  Object.assign(dnsViews, createDnsViews({ forms, state, layout }));
  Object.assign(networkViews, createNetworkViews({ forms, state, layout }));
  Object.assign(mitmViews, createMitmViews({ forms, state, layout }));
  Object.assign(groupViews, createGroupViews({ forms, state, layout }));
  Object.assign(generalViews, createGeneralViews({ forms, state, layout }));
  Object.assign(
    previewViews,
    createPreviewViews({ state, forms, layout }),
  );
  Object.assign(preview, createPreview({ state, layout, session, forms }));
  Object.assign(
    fields,
    createFields({
      editor,
      state,
      forms,
      session,
      entries,
      repository,
      mitmViews,
      layout,
      app,
    }),
  );
  const actions = Object.assign(
    {},
    createCommonActions({
      state,
      layout,
      entries,
      forms,
      session,
      preview,
      editor,
      repository,
      drag,
      mitmViews,
      previewViews,
    }),
    createPreviewActions({
      state,
      layout,
      entries,
      forms,
      session,
      preview,
      editor,
      repository,
      drag,
      mitmViews,
      previewViews,
    }),
    createTemplatesActions({
      state,
      layout,
      entries,
      forms,
      session,
      preview,
      editor,
      repository,
      drag,
      mitmViews,
      previewViews,
    }),
    createRulesActions({
      state,
      layout,
      entries,
      forms,
      session,
      preview,
      editor,
      repository,
      drag,
      mitmViews,
      previewViews,
    }),
    createDnsActions({
      state,
      layout,
      entries,
      forms,
      session,
      preview,
      editor,
      repository,
      drag,
      mitmViews,
      previewViews,
    }),
    createNetworkActions({
      state,
      layout,
      entries,
      forms,
      session,
      preview,
      editor,
      repository,
      drag,
      mitmViews,
      previewViews,
    }),
    createGroupsActions({
      state,
      layout,
      entries,
      forms,
      session,
      preview,
      editor,
      repository,
      drag,
      mitmViews,
      previewViews,
    }),
    createSubscriptionsActions({
      state,
      layout,
      entries,
      forms,
      session,
      preview,
      editor,
      repository,
      drag,
      mitmViews,
      previewViews,
    }),
    createBackupActions({
      state,
      layout,
      entries,
      forms,
      session,
      preview,
      editor,
      repository,
      drag,
      mitmViews,
      previewViews,
    }),
  );
  Object.assign(app, createApp({ state, forms, layout, session, repository, actions, fields }));
  Object.assign(layout, { updateConversionLink: app.updateLink });
  Object.assign(
    clicks,
    createClicks({
      state,
      layout,
      entries,
      forms,
      session,
      preview,
      editor,
      repository,
      drag,
      mitmViews,
      previewViews,
      actions,
      app,
    }),
  );
  Object.assign(
    editor,
    createEditorTools({
      getProject: () => ({ project: state.project }),
      getConfig: forms.cfg,
      getCompileMode: () => state.compileResult?.mode,
      getSection: () => state.previewSection,
      api: session.api,
      clone,
      esc,
      setPreviewVerified: (value) => {
        state.previewVerified = value;
      },
    }),
  );

  onUpdated(() => {
    entries.collapseEntryEditors();
    editor.bindCodeEditors();
    drag.bindDrag();
    bindDropdowns($(".desktop-stage"));
    layout.restoreScroll();
    layout.animateRows();
  });
  const systemTheme = matchMedia("(prefers-color-scheme: dark)");
  const syncTheme = () => app.applyTheme();
  systemTheme.addEventListener("change", syncTheme);
  const handlers = {
    click: clicks.handleClick,
    input: event => session.inEditGroup(event.target, () => fields.handleInput(event)),
    change: fields.handleChange,
  };
  onMounted(() => {
    session.checkpoint();
    window.addEventListener("keydown", session.undoKeydown);
    window.addEventListener("focusout", session.endEditGroup);
    window.addEventListener("scroll", repositionDropdowns, true);
    window.addEventListener("resize", repositionDropdowns);
    window.addEventListener("pointerdown", dismissDropdowns, true);
    window.addEventListener("keydown", dismissDropdowns, true);
    for (const [name, handler] of Object.entries(handlers))
      $("#modal").addEventListener(name, handler);
    app.applyTheme();
    layout.render();
    app.updateLink();
  });
  onBeforeUnmount(() => {
    window.removeEventListener("keydown", session.undoKeydown);
    window.removeEventListener("focusout", session.endEditGroup);
    window.removeEventListener("scroll", repositionDropdowns, true);
    window.removeEventListener("resize", repositionDropdowns);
    window.removeEventListener("pointerdown", dismissDropdowns, true);
    window.removeEventListener("keydown", dismissDropdowns, true);
    systemTheme.removeEventListener("change", syncTheme);
    app.dispose();
    for (const [name, handler] of Object.entries(handlers))
      $("#modal")?.removeEventListener(name, handler);
    clearTimeout(state.toastTimer);
    clearTimeout(state.compileTimer);
  });
  return {
    viewMarkup: state.viewMarkup,
    viewVersion: state.viewVersion,
    ...handlers,
    keydown: editor.handleEditorKeydown,
  };
}

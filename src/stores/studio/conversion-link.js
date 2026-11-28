import { clone } from "../../shared/model.js";

const LINK_DEBOUNCE_MS = 800;

export function createConversionLinkController({
  state,
  cfg,
  isBackendDefault,
  hasNodes,
  api,
}) {
  const linkTokens = new Map();
  let linkTimer = null;
  let linkSequence = 0;
  let linkFingerprint = "";

  function updateConversionLink(immediate = false) {
    clearTimeout(linkTimer);
    state.linkError = "";
    if (isBackendDefault.value) {
      linkSequence++;
      state.generatedUrl = "";
      state.linkPending = false;
      linkFingerprint = "";
      return;
    }
    const urls = state.project.subscriptions.map((s) => s.url).filter(Boolean);
    if (!urls.length && !hasNodes.value) {
      linkSequence++;
      state.generatedUrl = "";
      state.linkPending = false;
      linkFingerprint = "";
      return;
    }
    const seq = ++linkSequence;
    const run = async () => {
      if (seq !== linkSequence) return;
      const client = state.project.client;
      const validSources = state.project.subscriptions.filter((s) => s.url);
      const payload = {
        token: linkTokens.get(client),
        client,
        backend: state.project.backend,
        urls: validSources.map((s) => s.url),
        sources: validSources.map((s) => ({ id: s.id, url: s.url })),
        config: clone(cfg.value),
        baseUrl: state.project.publicBaseUrl,
      };
      const fingerprint = JSON.stringify({ ...payload, token: undefined });
      if (fingerprint === linkFingerprint && state.generatedUrl) {
        state.linkPending = false;
        return;
      }
      state.linkPending = true;
      state.generatedUrl = "";
      try {
        const data = await api("/api/conversion-link", payload);
        linkTokens.set(payload.client, data.token);
        if (seq !== linkSequence) return;
        state.generatedUrl = data.url;
        linkFingerprint = fingerprint;
      } catch (error) {
        if (seq === linkSequence) state.linkError = error.message;
      } finally {
        if (seq === linkSequence) state.linkPending = false;
      }
    };
    if (immediate) void run();
    else linkTimer = setTimeout(run, LINK_DEBOUNCE_MS);
  }

  function dispose() {
    clearTimeout(linkTimer);
    linkSequence++;
  }

  return { updateConversionLink, dispose };
}

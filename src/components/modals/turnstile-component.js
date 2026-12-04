import { defineAsyncComponent } from "vue";

const loadWidget = __SUBGRAFT_TURNSTILE__
  ? Object.values(import.meta.glob("../../../deploy/private-protection/TurnstileModal.vue"))[0]
  : null;
export const TurnstileModal = loadWidget ? defineAsyncComponent(loadWidget) : null;

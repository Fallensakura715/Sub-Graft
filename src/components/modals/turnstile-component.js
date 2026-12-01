import { defineAsyncComponent } from "vue";
import { turnstileEnabled } from "@/utils/api.js";

const widgets = import.meta.glob("../../../deploy/private-protection/TurnstileModal.vue");
const loadWidget = Object.values(widgets)[0];
export const TurnstileModal = turnstileEnabled && loadWidget ? defineAsyncComponent(loadWidget) : null;

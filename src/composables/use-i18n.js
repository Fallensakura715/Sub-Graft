import { computed, getCurrentInstance, onUnmounted, ref } from "vue";
import { withFieldKey } from "../utils/format-label.js";
import { useSubGraft } from "@/stores";
import { getLocale, setLocale as setGlobalLocale, subscribeLocale } from "@/shared/i18n.js";

export function useI18n() {
  let store = null;
  try {
    store = useSubGraft();
  } catch {
    store = null;
  }

  if (store) {
    return {
      locale: store.locale,
      isEn: store.isEn,
      t: (zh, en) => {
        const label = store.t(zh, en);
        return store.isEn.value && store.prefs.value.showFieldKeys
          ? withFieldKey(zh, label)
          : label;
      },
      setLocale: store.setLocale,
      toggleLocale: store.toggleLocale,
    };
  }

  const fallbackLocale = ref(getLocale());
  const stop = subscribeLocale((next) => {
    fallbackLocale.value = next;
  });
  if (getCurrentInstance()) onUnmounted(stop);

  const isEn = computed(() => fallbackLocale.value === "en");
  const t = (zh, en) => (fallbackLocale.value === "en" ? en : zh);
  const setLocale = (next) => {
    fallbackLocale.value = setGlobalLocale(next);
  };
  const toggleLocale = () => setLocale(fallbackLocale.value === "en" ? "zh-CN" : "en");

  return {
    locale: fallbackLocale,
    isEn,
    t,
    setLocale,
    toggleLocale,
  };
}

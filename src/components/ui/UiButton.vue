<script setup>
import { computed } from "vue";

const props = defineProps({
  variant: { type: String, default: "default" }, // default | primary | soft-primary | ghost | danger | danger-tint | danger-solid | text
  size: { type: String, default: "md" }, // xs | sm | md | lg
  iconOnly: { type: Boolean, default: false },
  type: { type: String, default: "button" },
  disabled: { type: Boolean, default: false },
});

const classes = computed(() => {
  const base =
    "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border font-medium transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-subgraft active:scale-[0.985] disabled:opacity-45 disabled:active:scale-100";

  const sizes = props.iconOnly
    ? props.size === "xs"
      ? "size-7 min-h-7 flex-none p-0 text-sm"
      : props.size === "sm"
        ? "size-8 min-h-8 flex-none p-0 text-sm"
        : props.size === "lg"
          ? "size-11 min-h-11 flex-none p-0 text-sm"
          : "size-9 min-h-9 flex-none p-0 text-sm"
    : props.size === "xs"
      ? "min-h-7 px-2 py-0.5 text-xs"
      : props.size === "sm"
        ? "min-h-8 px-2.5 py-1 text-sm"
        : props.size === "lg"
          ? "min-h-11 px-4 py-2 text-sm"
          : "min-h-9 px-3 py-1.5 text-sm";

  const variants = {
    default:
      "border-line-control/70 bg-control text-ink-strong shadow-card hover:border-line-control hover:bg-hover dark:border-white/[0.09]",
    primary:
      "border-transparent bg-accent-solid text-white shadow-xs hover:bg-accent-solid-hover",
    "soft-primary":
      "border-transparent bg-accent/[0.11] font-semibold text-accent ring-1 ring-inset ring-accent/[0.16] shadow-[0_1px_2px_rgb(15_23_42/0.04)] hover:bg-accent/[0.16] hover:ring-accent/[0.24] hover:shadow-[0_2px_5px_rgb(15_23_42/0.06)] dark:bg-accent/20 dark:text-[#b4d2ff] dark:ring-accent/30 dark:shadow-none dark:hover:bg-accent/28 dark:hover:ring-accent/40",
    ghost:
      "border-transparent bg-transparent text-ink hover:bg-hover hover:text-ink-strong",
    // Low-noise row action: neutral muted by default, danger-tinted on hover/focus
    danger:
      "border-transparent bg-transparent text-muted hover:bg-danger-soft hover:text-danger focus-visible:bg-danger-soft focus-visible:text-danger",
    "danger-tint":
      "border-transparent bg-danger-soft text-danger hover:bg-danger/15",
    "danger-solid":
      "border-transparent bg-danger-solid text-white shadow-xs hover:opacity-90",
    text:
      "min-h-7 gap-1 border-transparent bg-transparent px-1.5 py-0.5 text-xs text-muted hover:bg-hover hover:text-accent active:scale-100",
  };

  return [base, sizes, variants[props.variant] || variants.default];
});
</script>

<template>
  <button :type="type" :disabled="disabled" :class="classes">
    <slot />
  </button>
</template>

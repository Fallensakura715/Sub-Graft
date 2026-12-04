import { getLocale, isEnglish } from "./i18n.js";

// Keep the stored ID for projects that already follow the app appearance.
export const DEFAULT_EDITOR_THEME = "auto";

export const EDITOR_THEMES = [
  [DEFAULT_EDITOR_THEME, "Default", "随界面切换 GitHub Light / GitHub Dark"],
  ["solarized-light", "Solarized Light", "暖白底色与青绿色高亮"],
  ["one-dark", "One Dark", "中性深色配色"],
  ["one-monokai", "One Monokai", "深灰底色与金黄色高亮"],
  ["nord", "Nord", "柔和的冷色调深色配色"],
  ["tokyo-night", "Tokyo Night", "蓝紫色调深色配色"],
];

const EDITOR_THEMES_EN = [
  [DEFAULT_EDITOR_THEME, "Default", "Follows app theme with GitHub Light / GitHub Dark"],
  ["solarized-light", "Solarized Light", "Warm light background with teal accents"],
  ["one-dark", "One Dark", "Balanced neutral dark palette"],
  ["one-monokai", "One Monokai", "Charcoal background with warm gold highlights"],
  ["nord", "Nord", "Soft cool arctic dark palette"],
  ["tokyo-night", "Tokyo Night", "Indigo and violet dark palette"],
];

export function editorThemes(locale = getLocale()) {
  return isEnglish(locale) ? EDITOR_THEMES_EN : EDITOR_THEMES;
}

import { getLocale, isEnglish } from "../shared/i18n.js";

export const STORAGE_OPTIONS = [
  ["default", "默认"],
  ["s3", "S3 兼容 API"],
  ["postgres", "PostgreSQL 数据库 URL"],
];

const STORAGE_OPTIONS_EN = [
  ["default", "Default"],
  ["s3", "S3-Compatible API"],
  ["postgres", "PostgreSQL Database URL"],
];

export function storageOptions(locale = getLocale()) {
  return isEnglish(locale) ? STORAGE_OPTIONS_EN : STORAGE_OPTIONS;
}

export function storageLabel(mode, locale = getLocale()) {
  const options = storageOptions(locale);
  return options.find(([id]) => id === mode)?.[1] || options[0][1];
}

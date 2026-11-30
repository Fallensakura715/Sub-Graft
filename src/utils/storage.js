export const STORAGE_OPTIONS = [
  ["default", "默认"],
  ["s3", "S3 兼容 API"],
  ["postgres", "PostgreSQL 数据库 URL"],
];

export function storageLabel(mode) {
  return STORAGE_OPTIONS.find(([id]) => id === mode)?.[1] || "默认";
}

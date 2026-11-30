import { stripSecrets, validateProject } from "../../shared/model.js";
import { decryptBackup, download, encryptedBackup } from "../../utils/backup.js";
import { defaultPreferences } from "./state.js";

export function createBackupController({
  state,
  save,
  toast,
  openModal,
  closeModal,
}) {
  function exportOrdinaryBackup() {
    download(
      "subscription-studio-project.json",
      JSON.stringify(stripSecrets(state.project), null, 2),
      "application/json",
    );
    toast("普通项目备份已导出，敏感信息已排除。");
  }

  async function confirmEncryptedExport(password, confirm) {
    if (password !== confirm) throw Error("两次输入的密码不一致。");
    const encrypted = await encryptedBackup(state.project, password);
    closeModal();
    download(
      "subscription-studio-encrypted.json",
      encrypted,
      "application/json",
    );
    toast("加密备份已生成。");
  }

  function importParsedBackup(imported) {
    if (imported.format === "subscription-studio-encrypted") {
      state.pendingImport = imported;
      openModal("encrypted-import", "解密项目备份");
      return;
    }
    const validated = validateProject(imported);
    validated.preferences ??= defaultPreferences();
    state.project = validated;
    state.appView = "convert";
    state.page = "general";
    state.compileResult = null;
    save({ immediatePersist: true });
    toast("普通备份已导入。订阅和客户端凭据仍需重新填入。");
  }

  async function confirmEncryptedImport(password) {
    const data = await decryptBackup(state.pendingImport, password);
    const validated = validateProject(data);
    validated.preferences ??= defaultPreferences();
    state.project = validated;
    state.pendingImport = null;
    closeModal();
    state.appView = "convert";
    state.page = "general";
    state.compileResult = null;
    save({ immediatePersist: true });
    toast("加密备份已解密并导入。");
  }

  return {
    exportOrdinaryBackup,
    confirmEncryptedExport,
    importParsedBackup,
    confirmEncryptedImport,
  };
}

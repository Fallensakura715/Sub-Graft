import { stripSecrets, validateProject } from "../../shared/model.js";
import { download } from "../../utils/backup.js";
import { defaultPreferences } from "./state.js";

export function createBackupController({
  state,
  save,
  toast,
  markAllHydrated,
}) {
  function exportOrdinaryBackup() {
    download(
      "subgraft-project.json",
      JSON.stringify(stripSecrets(state.project), null, 2),
      "application/json",
    );
    toast("普通项目备份已导出，敏感信息已排除。");
  }

  function importParsedBackup(imported) {
    const validated = validateProject(imported);
    validated.preferences ??= defaultPreferences();
    markAllHydrated?.();
    state.project = validated;
    state.manualNodesText = "";
    state.manualNodesTextByClient = {};
    state.manualNodesErrorsByClient = {};
    state.manualNodesWarningsByClient = {};
    state.appView = "convert";
    state.page = "general";
    state.compileResult = null;
    save({ immediatePersist: true });
    toast("普通备份已导入。订阅和客户端凭据仍需重新填入。");
  }

  return {
    exportOrdinaryBackup,
    importParsedBackup,
  };
}

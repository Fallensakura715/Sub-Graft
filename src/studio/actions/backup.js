import { $ } from "../helpers.js";
import { stripSecrets, validateProject } from "../../shared/model.js";
import {
  readUpload,
  download,
  encryptedBackup,
  decryptBackup,
} from "../backup.js";

export function createBackupActions({
  state,
  layout: layoutFeature,
  forms: formsFeature,
  session: sessionFeature,
}) {
  async function handleAction(a, el, c, i) {
    switch (a) {
      case "export-project":
        download(
          "subscription-studio-project.json",
          JSON.stringify(stripSecrets(state.project), null, 2),
          "application/json",
        );
        sessionFeature.toast("普通项目备份已导出，敏感信息已排除。");
        break;
      case "export-encrypted":
        layoutFeature.modal(
          "加密导出工作台",
          '<label class="field"><span>备份密码</span><input id="backup-pass" type="password" autocomplete="new-password" placeholder="至少 12 个字符"></label><label class="field"><span>再次输入密码</span><input id="backup-confirm" type="password" autocomplete="new-password"></label><p class="sensitive">浏览器使用 PBKDF2 和 AES-256-GCM 加密，密码不会上传；忘记密码后无法恢复。</p>',
          formsFeature.button("取消", "close-modal") +
            formsFeature.button(
              "加密并下载",
              "confirm-encrypted-export",
              "primary",
            ),
        );
        break;
      case "confirm-encrypted-export": {
        const password = $("#backup-pass").value;
        if (password !== $("#backup-confirm").value)
          throw Error("两次输入的密码不一致。");
        const encrypted = await encryptedBackup(state.project, password);
        $("#modal").close();
        download(
          "subscription-studio-encrypted.json",
          encrypted,
          "application/json",
        );
        sessionFeature.toast("加密备份已生成。");
        break;
      }
      case "import-project": {
        const raw = await readUpload(".json");
        if (raw === null) break;
        const imported = JSON.parse(raw);
        if (imported.format === "subscription-studio-encrypted") {
          state.pendingImport = imported;
          layoutFeature.modal(
            "解密项目备份",
            '<label class="field"><span>备份密码</span><input id="restore-pass" type="password" autocomplete="current-password"></label>',
            formsFeature.button("取消", "cancel-encrypted-import") +
              formsFeature.button(
                "解密并导入",
                "confirm-encrypted-import",
                "primary",
              ),
          );
          break;
        }
        state.project = validateProject(imported);
        state.appView = "convert";
        state.page = "templates";
        state.compileResult = null;
        sessionFeature.save();
        layoutFeature.render();
        sessionFeature.toast("普通备份已导入。订阅和客户端凭据仍需重新填入。");
        break;
      }
      case "cancel-encrypted-import":
        state.pendingImport = null;
        $("#modal").close();
        break;
      case "confirm-encrypted-import": {
        const data = await decryptBackup(
          state.pendingImport,
          $("#restore-pass").value,
        );
        state.project = validateProject(data);
        state.pendingImport = null;
        $("#modal").close();
        state.appView = "convert";
        state.page = "templates";
        state.compileResult = null;
        sessionFeature.save();
        layoutFeature.render();
        sessionFeature.toast("加密备份已解密并导入。");
        break;
      }
    }
  }
  return Object.fromEntries(
    [
      "export-project",
      "export-encrypted",
      "confirm-encrypted-export",
      "import-project",
      "cancel-encrypted-import",
      "confirm-encrypted-import",
    ].map((action) => [action, handleAction]),
  );
}

import { tx } from "../shared/i18n.js";

/** A false result means the modal must not close or change client/scope. */
export async function saveNodeDraft({
  text, viewClient, baseline, nodeFile, index, manualOnly = false, commit, sourceChanged = false,
}) {
  if (sourceChanged || nodeFile.value.text !== baseline.value) {
    throw Error(tx(
      "订阅或节点已更改，请复制当前修改后重新打开节点文件。",
      "The source or its nodes changed. Copy your edits before reopening the node file.",
    ));
  }
  const submitted = text.value;
  const client = viewClient.value;
  const applied = await commit(submitted, index, { closeModal: false, mode: "view", client, manualOnly });
  if (applied === false || client !== viewClient.value) return false;
  baseline.value = nodeFile.value.text;
  if (text.value !== submitted) return false;
  text.value = baseline.value;
  return true;
}

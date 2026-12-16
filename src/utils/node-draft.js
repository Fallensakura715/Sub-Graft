import { tx } from "../shared/i18n.js";

/**
 * @param {{mode:"view"|"import", index?:number, sourceChanged?:boolean, text:{value:string},
 * inputFormat:{value:string}, viewClient:{value:string}, baseline:{value:string},
 * baselineFormat:{value:string}, nodeFile:{value:{text:string}}, commit:Function}} editor
 * @returns {Promise<boolean>} False means the modal must not close or change client.
 */
export async function saveNodeDraft({
  text, inputFormat, viewClient, baseline, baselineFormat, nodeFile, index, mode, commit, sourceChanged = false,
}) {
  if (mode === "view" && index != null && (sourceChanged || nodeFile.value.text !== baseline.value)) {
    throw Error(tx(
      "订阅或节点已更改，请复制当前修改后重新打开节点文件。",
      "The source or its nodes changed. Copy your edits before reopening the node file.",
    ));
  }
  const submitted = { text: text.value, format: inputFormat.value, client: viewClient.value };
  const applied = await commit(submitted.text, index, {
    closeModal: false,
    mode,
    ...(mode === "import" ? { inputFormat: submitted.format } : { client: submitted.client }),
  });
  if (applied === false || submitted.client !== viewClient.value) return false;
  const unchanged = text.value === submitted.text && inputFormat.value === submitted.format;
  baseline.value = mode === "view" ? nodeFile.value.text : submitted.text;
  baselineFormat.value = submitted.format;
  if (!unchanged) return false;
  text.value = baseline.value;
  return true;
}

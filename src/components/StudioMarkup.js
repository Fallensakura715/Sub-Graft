import { h } from "vue";

function vnodeFromNode(node) {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue;
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const props = {};
  for (const attr of node.attributes) {
    props[attr.name] = attr.value;
  }
  if (node.hasAttribute("data-actions-width")) props.style = { "--entry-actions": Number(node.getAttribute("data-actions-width")) + "px" };
  const children = [...node.childNodes]
    .map(vnodeFromNode)
    .filter((n) => n !== null);
  return h(node.localName, props, children.length ? children : undefined);
}

function markupNodes(markup) {
  const template = document.createElement("template");
  template.innerHTML = markup;
  return [...template.content.childNodes]
    .map(vnodeFromNode)
    .filter((node) => node !== null);
}

export default {
  props: { markup: { type: String, default: "" } },
  setup: (props) => () => markupNodes(props.markup),
};

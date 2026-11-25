import { h } from "vue";

const KEY_ATTRS = [
  "data-key",
  "data-motion-key",
  "data-entry-key",
  "data-rule-id",
  "data-dns-rule-id",
  "data-item-id",
  "data-disclosure-key",
  "data-choice-key",
  "data-tab-group",
  "data-resolver-path",
  "data-add-row-zone",
  "data-sort-zone-list",
  "data-page",
  "data-app-view",
  "id",
];

function extractKey(node, seenKeys) {
  let raw = null;
  if (node.hasAttribute("data-rule-add-slot")) {
    raw = "rule-add-slot";
  } else {
    for (const attr of KEY_ATTRS) {
      if (node.hasAttribute(attr)) {
        raw = attr + ":" + node.getAttribute(attr);
        break;
      }
    }
  }
  if (raw === null) return undefined;
  const count = seenKeys.get(raw) || 0;
  seenKeys.set(raw, count + 1);
  return count ? raw + "#" + count : raw;
}

function vnodeFromNode(node, seenKeys) {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue;
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const tag = node.localName;
  const props = {};
  for (const attr of node.attributes) {
    props[attr.name] = attr.value;
  }
  const key = extractKey(node, seenKeys);
  if (key !== undefined) props.key = key;
  if (node.hasAttribute("data-actions-width")) {
    props.style = { "--entry-actions": Number(node.getAttribute("data-actions-width")) + "px" };
  }

  if (tag === "textarea") {
    const textValue = node.textContent;
    props.value = textValue;
    props.onVnodeUpdated = (vnode) => {
      const el = vnode.el;
      if (el && el !== document.activeElement && el.value !== textValue) {
        el.value = textValue;
      }
    };
    return h(tag, props);
  }

  if (tag === "input") {
    const type = (props.type || "text").toLowerCase();
    props.onVnodeUpdated = (vnode) => {
      const el = vnode.el;
      if (!el) return;
      if (type === "checkbox" || type === "radio") {
        const checked = Object.hasOwn(props, "checked");
        if (el.checked !== checked) el.checked = checked;
      } else if (el !== document.activeElement) {
        const value = props.value ?? "";
        if (el.value !== value) el.value = value;
      }
    };
  } else if (tag === "select") {
    props.onVnodeUpdated = (vnode) => {
      const el = vnode.el;
      if (!el) return;
      const selected = [...el.options].findIndex((opt) => opt.hasAttribute("selected"));
      if (selected >= 0 && el.selectedIndex !== selected) el.selectedIndex = selected;
    };
  } else if (tag === "details") {
    props.onVnodeUpdated = (vnode) => {
      const el = vnode.el;
      if (!el) return;
      const open = Object.hasOwn(props, "open");
      if (
        el.open !== open &&
        !el.classList.contains("entry-collapsing") &&
        !el.classList.contains("disclosure-collapsing")
      ) {
        el.open = open;
      }
    };
  }

  const childKeys = new Map();
  const children = [...node.childNodes]
    .map((child) => vnodeFromNode(child, childKeys))
    .filter((n) => n !== null);
  return h(tag, props, children.length ? children : undefined);
}

function markupNodes(markup) {
  const template = document.createElement("template");
  template.innerHTML = markup;
  const rootKeys = new Map();
  return [...template.content.childNodes]
    .map((node) => vnodeFromNode(node, rootKeys))
    .filter((node) => node !== null);
}

export default {
  props: {
    markup: { type: String, default: "" },
    version: { type: Number, default: 0 },
  },
  setup: (props) => () => {
    void props.version;
    return markupNodes(props.markup);
  },
};

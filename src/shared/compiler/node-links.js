// A dialer edge belongs to its source, not to a global namespace of display names.
export function dialerOf(client, node) {
  switch (client) {
    case "clash": return node?.["dialer-proxy"];
    case "xray": return node?.streamSettings?.sockopt?.dialerProxy;
    case "singbox":
    case "singbox-lx": return node?.detour;
  }
}

export function withDialer(client, node, target) {
  if (!target || target === dialerOf(client, node)) return node;
  switch (client) {
    case "clash": return { ...node, "dialer-proxy": target };
    case "xray": {
      const stream = node.streamSettings;
      return { ...node, streamSettings: {
        ...stream, sockopt: { ...stream?.sockopt, dialerProxy: target },
      } };
    }
    case "singbox":
    case "singbox-lx": return { ...node, detour: target };
    default: return node;
  }
}

// A converted Clash built-in has no fixed sing-box tag. Bind only that edge
// to the sole active direct exit; never reinterpret native unresolved detours.
export function singboxNodeWriter(nodes, outbounds, endpoints = []) {
  let direct;
  const hasDirectTag = (list) => Array.isArray(list) && list.some((o) => o?.tag === "DIRECT");
  if (nodes.some((n) => n?._clashDirect === true) && ![nodes, outbounds, endpoints].some(hasDirectTag)) {
    const exits = outbounds.filter((o) => o?.type === "direct");
    if (exits.length === 1) direct = exits[0].tag;
  }
  return ({ _native, _subId, _subIds, _singboxEndpoint, _clashDirect, ...item }) => {
    if (_clashDirect === true && item.detour === "DIRECT" && direct) item.detour = direct;
    return item;
  };
}

export function isClashProxy(node) {
  return Boolean(node?.name && node.type && (node.server ||
    (node.type === "wireguard" && Array.isArray(node.peers) && node.peers.length &&
      node.peers.every((peer) => peer?.server))));
}

// Split native fragments by their section headers; a URL in a local rewrite
// or script is not by itself a remote configuration.
const remoteSections = {
  mitm: /^(?:rewrite[_ -]remote|remote[_ -]rewrite|remote[_ -]script|script[_ -]remote|modules?|plugins?|remote[_ -](?:modules?|plugins?)|(?:module|plugin)[_ -]remote)$/i,
  groups:
    /^(?:server[_ -]remote|proxy[_ -]remote|remote[_ -](?:server|proxy|filter)|proxy[_ -]providers?)$/i,
  rules: /^(?:filter[_ -]remote|remote[_ -]rule|rule[_ -]remote)$/i,
};

export function isRemoteFragment(item, key) {
  if (item.remote) return true;
  const text = String(item.values ?? "");
  if (
    key === "groups" &&
    /^(?:proxy-providers|["']proxy-providers["']):/m.test(text)
  )
    return true;
  return [...text.matchAll(/^\s*\[([^\]\r\n]+)\]\s*$/gm)].some(([, section]) =>
    remoteSections[key]?.test(section.trim()),
  );
}

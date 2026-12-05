// Canonical zero-dependency IPv4/IPv6 literal parser and public-address policy.
// Shared by both browser/compiler URL validation and server/worker SSRF guards.

export function parseIpv4(raw) {
  const host = String(raw || "").trim();
  if (!/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(host)) return null;
  const octets = host.split(".").map(Number);
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return octets;
}

export function isRestrictedIpv4Octets(a, b, c, d) {
  if ([a, b, c, d].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  if (a === 0) return true; // 0.0.0.0/8 "this network"
  if (a === 10) return true; // 10.0.0.0/8 RFC 1918
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT (RFC 6598)
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC 1918
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // 192.0.0.0/24 IETF, 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 88 && c === 99) return true; // 192.88.99.0/24 6to4 relay anycast
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC 1918
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark / FakeIP
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved + 255.255.255.255
  return false;
}

export function parseIpv6(raw) {
  let addr = String(raw || "").trim().replace(/^\[|\]$/g, "");
  if (!addr || !addr.includes(":")) return null;
  const zoneIdx = addr.indexOf("%");
  if (zoneIdx !== -1) addr = addr.slice(0, zoneIdx);
  addr = addr.toLowerCase();
  const parts = addr.split("::");
  if (parts.length > 2) return null;
  const parseSide = (side, allowIpv4) => {
    if (!side) return [];
    const tokens = side.split(":");
    const words = [];
    for (let idx = 0; idx < tokens.length; idx++) {
      const tok = tokens[idx];
      if (!tok) return null;
      if (tok.includes(".")) {
        if (!allowIpv4 || idx !== tokens.length - 1) return null;
        const v4 = parseIpv4(tok);
        if (!v4) return null;
        words.push((v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]);
      } else if (/^[0-9a-f]{1,4}$/.test(tok)) {
        words.push(parseInt(tok, 16));
      } else {
        return null;
      }
    }
    return words;
  };
  const left = parseSide(parts[0], parts.length === 1);
  if (!left) return null;
  if (parts.length === 1) return left.length === 8 ? left : null;
  const right = parseSide(parts[1], true);
  if (!right || left.length + right.length >= 8) return null;
  return [...left, ...new Array(8 - left.length - right.length).fill(0), ...right];
}

export function ipFamily(raw) {
  const host = String(raw || "").trim().replace(/^\[|\]$/g, "");
  if (!host) return 0;
  if (parseIpv4(host)) return 4;
  if (parseIpv6(host)) return 6;
  return 0;
}

export function isIpLiteral(raw) {
  return ipFamily(raw) !== 0;
}

function embeddedIpv4FromMapped(words) {
  if (words.slice(0, 5).every((n) => n === 0) && words[5] === 0xffff) {
    return [(words[6] >> 8) & 0xff, words[6] & 0xff, (words[7] >> 8) & 0xff, words[7] & 0xff];
  }
  return null;
}

export function isFakeIp(raw) {
  const host = String(raw || "").trim().replace(/^\[|\]$/g, "");
  const v4 = parseIpv4(host);
  if (v4) return v4[0] === 198 && (v4[1] === 18 || v4[1] === 19);
  const v6 = parseIpv6(host);
  if (!v6) return false;
  const mapped = embeddedIpv4FromMapped(v6);
  return Boolean(mapped && mapped[0] === 198 && (mapped[1] === 18 || mapped[1] === 19));
}

export function isPublicIp(raw) {
  const host = String(raw || "").trim().replace(/^\[|\]$/g, "");
  const v4 = parseIpv4(host);
  if (v4) return !isRestrictedIpv4Octets(v4[0], v4[1], v4[2], v4[3]);
  const w = parseIpv6(host);
  if (!w) return false;
  // ::/96 (covers ::, ::1, and deprecated IPv4-compatible addresses)
  if (w.slice(0, 6).every((n) => n === 0)) return false;
  // ::ffff:0:0/96 IPv4-mapped IPv6 -> delegate to IPv4 policy
  const mapped = embeddedIpv4FromMapped(w);
  if (mapped) return !isRestrictedIpv4Octets(mapped[0], mapped[1], mapped[2], mapped[3]);
  // ::ffff:0:0:0/96 IPv4-translated (RFC 2765)
  if (w[0] === 0 && w[1] === 0 && w[2] === 0 && w[3] === 0 && w[4] === 0xffff && w[5] === 0) return false;
  // 64:ff9b::/96 (RFC 6052) and 64:ff9b:1::/48 (RFC 8215 local-use NAT64)
  if (
    w[0] === 0x0064 &&
    w[1] === 0xff9b &&
    (w[2] === 0x0001 || (w[2] === 0 && w[3] === 0 && w[4] === 0 && w[5] === 0))
  ) {
    return false;
  }
  // 100::/64 discard prefix (RFC 6666)
  if (w[0] === 0x0100 && w[1] === 0 && w[2] === 0 && w[3] === 0) return false;
  // 2001::/32 Teredo (RFC 4380) & 2001:db8::/32 documentation (RFC 3849) & 2001:10::/28 / 2001:20::/28 ORCHID / 2001:2::/48 benchmarking
  if (w[0] === 0x2001) {
    if (w[1] === 0x0000) return false; // 2001::/32 Teredo
    if (w[1] === 0x0002 && w[2] === 0x0000) return false; // 2001:2::/48 BMWG
    if ((w[1] & 0xfff0) === 0x0010 || (w[1] & 0xfff0) === 0x0020) return false; // ORCHID / ORCHIDv2
    if (w[1] === 0x0db8) return false; // 2001:db8::/32 documentation
  }
  // 2002::/16 6to4 (RFC 3056)
  if (w[0] === 0x2002) return false;
  // fc00::/7 ULA, fe80::/10 link-local, fec0::/10 deprecated site-local, ff00::/8 multicast
  if ((w[0] & 0xfe00) === 0xfc00) return false;
  if ((w[0] & 0xffc0) === 0xfe80 || (w[0] & 0xffc0) === 0xfec0) return false;
  if ((w[0] & 0xff00) === 0xff00) return false;
  return true;
}

export function isRestrictedHost(rawHostname) {
  const host = String(rawHostname || "")
    .trim()
    .replace(/^\[|\]$/g, "")
    .toLowerCase()
    .replace(/\.+$/, "");
  if (!host) return true;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "ip6-localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  if (isIpLiteral(host)) return !isPublicIp(host);
  // Reject malformed IPv6-like strings containing ":"
  if (host.includes(":")) return true;
  return false;
}

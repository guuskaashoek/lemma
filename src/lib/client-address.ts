/**
 * Which visitor a request counts for in the rate limits.
 *
 * GuusLab Jet's Caddy is the only way in and overwrites X-Real-IP with the
 * address of the connection, so a visitor cannot choose it. An IPv6 user owns
 * at least a whole /64, so that counts as one visitor. Kept free of Next
 * imports so it can be unit tested.
 */
import { isIP } from "node:net";

/** The first four groups of a valid IPv6 address, e.g. "2001:db8:0:1". */
function prefix64(ip: string): string {
  const [head, tail] = ip.split("::");
  const groups = head ? head.split(":") : [];
  if (tail !== undefined) {
    const rest = tail ? tail.split(":") : [];
    // A dotted IPv4 ending fills two groups.
    const width = rest.length + (rest.at(-1)?.includes(".") ? 1 : 0);
    while (groups.length + width < 8) groups.push("0");
    groups.push(...rest);
  }
  return groups
    .slice(0, 4)
    .map((g) => parseInt(g, 16).toString(16))
    .join(":");
}

/** Short, bounded key for a visitor; anything that is not an address shares one key. */
export function visitorKey(realIp: string | null | undefined): string {
  const ip = (realIp ?? "").trim().toLowerCase().split("%")[0];
  const version = isIP(ip);
  if (version === 4) return ip;
  if (version === 0) return "unknown";
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  return mapped ? mapped[1] : `${prefix64(ip)}::/64`;
}

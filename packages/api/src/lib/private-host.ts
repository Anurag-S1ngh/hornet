import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

function allowPrivateHosts() {
  return (
    process.env.ALLOW_PRIVATE_HOSTS === "true" || process.env.ALLOW_PRIVATE_AGENT_HOSTS === "true"
  );
}

/** Addresses outbound agent and evaluator calls must never reach (RFC 6890 special-purpose). */
const blocked = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8], // "this network"; 0.0.0.0 reaches localhost on Linux
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // link-local, including cloud metadata 169.254.169.254
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved and broadcast
] as const) {
  blocked.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["64:ff9b::", 96], // NAT64: embeds an IPv4 address
  ["100::", 64],
  ["2001:db8::", 32],
  ["fc00::", 7], // unique local
  ["fe80::", 10], // link-local
  ["ff00::", 8], // multicast
] as const) {
  blocked.addSubnet(network, prefix, "ipv6");
}

/** True for loopback, private, link-local, and other non-public addresses (IPv4-mapped included). */
export function isBlockedAddress(address: string) {
  const family = isIP(address);
  if (family === 0) return true;
  return blocked.check(address, family === 6 ? "ipv6" : "ipv4");
}

function isBlockedName(hostname: string) {
  return (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".local")
  );
}

/**
 * Throws unless every address `hostname` resolves to is public. Checking all resolved addresses
 * (not just the literal name) stops public names that point at internal IPs. A DNS answer that
 * changes between this check and the request (rebinding) is not covered; run workers on a network
 * without access to sensitive internal services for full isolation.
 */
export async function assertPublicHost(hostname: string): Promise<void> {
  if (allowPrivateHosts()) return;

  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (isBlockedName(host)) {
    throw new Error("must not target a private host");
  }

  let addresses: string[];
  if (isIP(host)) {
    addresses = [host];
  } else {
    try {
      addresses = (await lookup(host, { all: true, verbatim: true })).map((entry) => entry.address);
    } catch {
      throw new Error(`could not resolve ${host}`);
    }
  }

  if (addresses.length === 0 || addresses.some(isBlockedAddress)) {
    throw new Error("must not target a private host");
  }
}

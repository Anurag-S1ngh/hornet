function allowPrivateHosts() {
  return (
    process.env.ALLOW_PRIVATE_HOSTS === "true" || process.env.ALLOW_PRIVATE_AGENT_HOSTS === "true"
  );
}

// shortcut: blocks literal private hosts only, no DNS re-resolution check
export function isPrivateHost(hostname: string) {
  if (allowPrivateHosts()) {
    return false;
  }

  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return (
    host === "localhost" ||
    host === "::1" ||
    host.startsWith("127.") ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    host.startsWith("169.254.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.endsWith(".localhost") ||
    host.endsWith(".internal")
  );
}

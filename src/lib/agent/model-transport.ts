import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { PRESETS } from "./providers";

class ModelRequestError extends Error {}

const BLOCKED_HOST_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".home.arpa",
  ".lan",
];

function isPrivateIpv4Parts(a: number, b: number, c: number): boolean {
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT / Alibaba Cloud metadata)
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // 192.0.0.0/24, 192.0.2.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function parseIpv6Groups(raw: string): number[] | null {
  const withoutZone = raw.split("%")[0].toLowerCase();
  const [leftRaw, rightRaw, extra] = withoutZone.split("::");
  if (extra !== undefined) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const tokens = side.split(":");
    const groups: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (token.includes(".")) {
        if (i !== tokens.length - 1) return null;
        const octets = token.split(".").map((n) => Number(n));
        if (
          octets.length !== 4 ||
          octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)
        ) {
          return null;
        }
        groups.push((octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
        groups.push(parseInt(token, 16));
      }
    }
    return groups;
  };

  const left = parseSide(leftRaw);
  const right = rightRaw !== undefined ? parseSide(rightRaw) : [];
  if (!left || !right) return null;

  if (rightRaw === undefined) {
    return left.length === 8 ? left : null;
  }
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...Array<number>(missing).fill(0), ...right];
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const cleaned = rawIp.trim().replace(/^\[|\]$/g, "").split("%")[0];
  const family = isIP(cleaned);
  if (family === 4) {
    const parts = cleaned.split(".").map((n) => Number(n));
    return (
      parts.length !== 4 || isPrivateIpv4Parts(parts[0], parts[1], parts[2])
    );
  }
  if (family === 6) {
    const g = parseIpv6Groups(cleaned);
    if (!g) return true;
    const isAllZero = g.every((v) => v === 0);
    if (isAllZero) return true; // ::
    if (g.slice(0, 7).every((v) => v === 0) && g[7] === 1) return true; // ::1
    // IPv4-mapped (::ffff:0:0/96) or IPv4-compatible (::/96)
    if (
      g.slice(0, 5).every((v) => v === 0) &&
      (g[5] === 0xffff || g[5] === 0)
    ) {
      return isPrivateIpv4Parts(g[6] >> 8, g[6] & 0xff, g[7] >> 8);
    }
    // NAT64 well-known prefix 64:ff9b::/96
    if (g[0] === 0x0064 && g[1] === 0xff9b && g.slice(2, 6).every((v) => v === 0)) {
      return isPrivateIpv4Parts(g[6] >> 8, g[6] & 0xff, g[7] >> 8);
    }
    if (g[0] === 0x0064 && g[1] === 0xff9b && g[2] === 0x0001) return true; // 64:ff9b:1::/48
    if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
    if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((g[0] & 0xffc0) === 0xfec0) return true; // fec0::/10 site-local
    if ((g[0] & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // 2001:db8::/32 documentation
    if (g[0] === 0x2001 && g[1] === 0x0000) return true; // 2001::/32 teredo
    if (g[0] === 0x2002) {
      // 6to4 2002::/16 embeds IPv4 in g[1] and g[2]
      return isPrivateIpv4Parts(g[1] >> 8, g[1] & 0xff, g[2] >> 8);
    }
    return false;
  }
  return true;
}

function assertPublicHostname(hostname: string) {
  const clean = hostname.trim().toLowerCase().replace(/\.+$/, "");
  const unbracketed = clean.replace(/^\[|\]$/g, "");
  if (!unbracketed) {
    throw new ModelRequestError("接口地址格式无效，请检查后重试。");
  }
  if (
    unbracketed === "localhost" ||
    unbracketed === "metadata" ||
    unbracketed === "metadata.google.internal" ||
    BLOCKED_HOST_SUFFIXES.some((suffix) => unbracketed.endsWith(suffix))
  ) {
    throw new ModelRequestError("出于安全限制，暂不支持访问本机或内网地址。");
  }
  if (isIP(unbracketed)) {
    if (isPrivateOrReservedIp(unbracketed)) {
      throw new ModelRequestError("出于安全限制，暂不支持访问本机或内网地址。");
    }
    return;
  }
  if (!unbracketed.includes(".")) {
    throw new ModelRequestError("出于安全限制，暂不支持访问本机或内网地址。");
  }
}

export async function assertSafeEndpoint(
  endpoint: string,
  resolveHost: (host: string) => Promise<Array<{ address: string }>> = (host) =>
    lookup(host, { all: true, verbatim: true }),
) {
  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    throw new ModelRequestError("接口地址格式无效，请检查后重试。");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new ModelRequestError("接口地址仅支持 http:// 或 https:// 协议。");
  }
  if (parsed.username || parsed.password) {
    throw new ModelRequestError("接口地址不能包含内嵌账号或密码。");
  }
  assertPublicHostname(parsed.hostname);

  const unbracketed = parsed.hostname.trim().replace(/^\[|\]$/g, "");
  if (isIP(unbracketed)) return;

  let records: Array<{ address: string }>;
  try {
    records = await resolveHost(unbracketed);
  } catch {
    throw new ModelRequestError("无法解析该接口域名，请检查接口地址。");
  }
  if (!records || records.length === 0) {
    throw new ModelRequestError("无法解析该接口域名，请检查接口地址。");
  }
  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new ModelRequestError("出于安全限制，暂不支持访问本机或内网地址。");
    }
  }
}

export function publicError(error: unknown, fallback: string) {
  if (error instanceof ModelRequestError) return error.message;
  if (error instanceof Error && error.name === "AbortError")
    return "模型响应超时，请稍后重试。";
  return fallback;
}

export function modelBase(raw: string) {
  const base = raw
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/(?:chat\/completions|messages|models)$/i, "");
  if (process.env.NODE_ENV === "development") return base;

  let parsed: URL;
  try {
    parsed = new URL(base);
  } catch {
    throw new ModelRequestError(
      "接口地址格式无效，请输入完整的 https:// 或 http:// 地址。",
    );
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new ModelRequestError("接口地址仅支持 https:// 或 http:// 协议。");
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new ModelRequestError("接口地址不能包含认证信息、查询参数或锚点。");
  }

  const configuredAllowlist = (process.env.STUDIO_MODEL_BASE_URLS || "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  if (configuredAllowlist.length > 0) {
    const approved = [
      ...PRESETS.flatMap((p) =>
        p.provider === "anthropic" && !p.baseUrl.endsWith("/v1")
          ? [p.baseUrl, `${p.baseUrl}/v1`]
          : [p.baseUrl],
      ),
      ...configuredAllowlist,
    ];
    if (!base.startsWith("https://") || !approved.includes(base)) {
      throw new ModelRequestError("此地址尚未启用，请从常用接口中选择。");
    }
    return base;
  }

  assertPublicHostname(parsed.hostname);
  return base;
}

// No upstream response bodies in error messages, logs or the Next.js data cache.
export async function modelFetch(endpoint: string, init: RequestInit) {
  if (process.env.NODE_ENV === "production") {
    await assertSafeEndpoint(endpoint);
  }
  const response = await fetch(endpoint, {
    ...init,
    redirect: "error",
    cache: "no-store",
  });
  if (!response.ok) {
    await response.body?.cancel();
    return new Response(null, { status: response.status });
  }
  const reader = response.body?.getReader();
  if (!reader) throw new ModelRequestError("模型服务未返回内容。");
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 2 * 1024 * 1024) {
      await reader.cancel();
      throw new ModelRequestError("模型响应过大，请切换模型。");
    }
    chunks.push(new Uint8Array(value));
  }
  return new Response(new Blob(chunks), { status: response.status });
}

export function timeoutError(timeoutMs: number) {
  return new ModelRequestError(
    `模型接口请求超时（>${Math.round(timeoutMs / 1000)}s），请重试或切换响应更快的模型。`,
  );
}

export function providerError(status: number) {
  if (status === 401 || status === 403)
    return new ModelRequestError("请检查密钥和模型访问权限。");
  if (status === 429)
    return new ModelRequestError("请求过于频繁或额度不足，请稍后重试。");
  return new ModelRequestError(
    `模型服务未能完成请求（HTTP ${status}），请检查接口和模型名称。`,
  );
}

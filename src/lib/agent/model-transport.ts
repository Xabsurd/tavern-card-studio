import { PRESETS } from "./providers";

class ModelRequestError extends Error {}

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
  const approved = [
    ...PRESETS.map((p) => p.baseUrl),
    ...(process.env.STUDIO_MODEL_BASE_URLS || "")
      .split(",")
      .map((s) => s.trim().replace(/\/+$/, "")),
  ];
  if (!base.startsWith("https://") || !approved.includes(base)) {
    throw new ModelRequestError("此地址尚未启用，请从常用接口中选择。");
  }
  return base;
}

// No upstream response bodies in error messages, logs or the Next.js data cache.
export async function modelFetch(endpoint: string, init: RequestInit) {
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

export function providerError(status: number) {
  if (status === 401 || status === 403)
    return new ModelRequestError("请检查密钥和模型访问权限。");
  if (status === 429)
    return new ModelRequestError("请求过于频繁或额度不足，请稍后重试。");
  return new ModelRequestError(
    `模型服务未能完成请求（HTTP ${status}），请检查接口和模型名称。`,
  );
}

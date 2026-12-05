/** Share links for Python programs: the code is compressed into the URL hash, so nothing is uploaded anywhere. */
export interface Shared {
  code: string;
  stdin: string;
}

const PREFIX = "#py=";

const toB64url = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function shareLink(s: Shared): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(s.stdin ? s : { code: s.code }));
  const packed = await pipe(json, new CompressionStream("deflate-raw"));
  const url = new URL(window.location.href);
  url.hash = PREFIX.slice(1) + toB64url(packed);
  return url.toString();
}

export const hasSharedHash = () => typeof window !== "undefined" && window.location.hash.startsWith(PREFIX);

/** Read (and then clear) a shared program from the address bar. */
export async function takeShared(): Promise<Shared | undefined> {
  if (!hasSharedHash()) return undefined;
  const data = window.location.hash.slice(PREFIX.length);
  history.replaceState(null, "", window.location.pathname + window.location.search);
  try {
    const json = await pipe(fromB64url(data), new DecompressionStream("deflate-raw"));
    const s = JSON.parse(new TextDecoder().decode(json)) as Partial<Shared>;
    if (typeof s.code !== "string") return undefined;
    return { code: s.code, stdin: typeof s.stdin === "string" ? s.stdin : "" };
  } catch {
    return undefined;
  }
}

// ===== functions/api/save.js — 网页版云端存档/战绩同步接口（支持 KV 或内存降级，强制 X-Save-Token SHA-256 鉴权） =====

const UID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const TOKEN_MIN_LEN = 12;
const MAX_PAYLOAD_BYTES = 64 * 1024;
const memFallback = new Map();

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function sha256Hex(input) {
  const bytes = new TextEncoder().encode(String(input));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function extractSaveToken(request) {
  return (request.headers.get('x-save-token') || '').trim();
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const uid = (new URL(request.url).searchParams.get('uid') || '').trim();
  if (!UID_RE.test(uid)) return json({ ok: false, error: '无效的 uid' }, 400);

  const saveAuth = extractSaveToken(request);
  if (saveAuth.length < TOKEN_MIN_LEN) {
    return json({ ok: false, error: '缺少或无效的 X-Save-Token' }, 401);
  }
  const tokenHash = await sha256Hex(`${uid}:${saveAuth}`);

  const useKv = !!(env && env.SAVE_KV);
  const raw = useKv ? await env.SAVE_KV.get(`save:${uid}`, 'json') : (memFallback.get(uid) || null);
  if (!raw) {
    return json({ ok: true, storage: useKv ? 'kv' : 'memory', data: null });
  }
  if (!raw.tokenHash || !timingSafeEqual(raw.tokenHash, tokenHash)) {
    return json({ ok: false, error: '存档令牌不匹配' }, 403);
  }
  return json({
    ok: true,
    storage: useKv ? 'kv' : 'memory',
    data: { updatedAt: raw.updatedAt, payload: raw.payload },
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const uid = (new URL(request.url).searchParams.get('uid') || request.headers.get('x-client-id') || '').trim();
  if (!UID_RE.test(uid)) return json({ ok: false, error: '无效的 uid' }, 400);

  const saveAuth = extractSaveToken(request);
  if (saveAuth.length < TOKEN_MIN_LEN) {
    return json({ ok: false, error: '缺少或无效的 X-Save-Token' }, 401);
  }
  const tokenHash = await sha256Hex(`${uid}:${saveAuth}`);

  const text = await request.text();
  if (text.length > MAX_PAYLOAD_BYTES) {
    return json({ ok: false, error: '存档数据超过 64KB 上限' }, 413);
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return json({ ok: false, error: 'JSON 格式无效' }, 400);
  }

  const useKv = !!(env && env.SAVE_KV);
  const existing = useKv ? await env.SAVE_KV.get(`save:${uid}`, 'json') : (memFallback.get(uid) || null);
  if (existing && (!existing.tokenHash || !timingSafeEqual(existing.tokenHash, tokenHash))) {
    return json({ ok: false, error: '存档令牌不匹配，禁止覆盖' }, 403);
  }

  const record = { updatedAt: new Date().toISOString(), tokenHash, payload: parsed };
  if (useKv) {
    await env.SAVE_KV.put(`save:${uid}`, JSON.stringify(record));
    return json({ ok: true, storage: 'kv', updatedAt: record.updatedAt });
  }
  if (memFallback.size > 500) {
    const first = memFallback.keys().next().value;
    memFallback.delete(first);
  }
  memFallback.set(uid, record);
  return json({ ok: true, storage: 'memory', updatedAt: record.updatedAt });
}

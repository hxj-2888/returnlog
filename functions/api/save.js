/**
 * 云端存档接口（Cloudflare Pages Functions + KV）
 * 需在 Cloudflare Pages 项目设置 -> Functions -> KV Namespace Bindings 中绑定变量名：SAVES
 *
 * GET  /api/save?uid=<id>  读取存档
 * POST /api/save?uid=<id>  写入存档（JSON 文本，<= 128 KB，带写速率与新 UID 配额保护）
 */

const UID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const MAX_PAYLOAD_BYTES = 128 * 1024; // 128 KB 单档上限
const TTL_SECONDS = 60 * 60 * 24 * 180; // 180 天未更新自动过期

const WRITE_WINDOW_MS = 60_000;
const MAX_WRITES_PER_IP_MIN = 20;
const NEW_UID_WINDOW_MS = 24 * 60 * 60_000;
const MAX_NEW_UIDS_PER_IP_DAY = 10;

const writeBuckets = new Map();
const newUidBuckets = new Map();

function checkWriteRate(ip) {
  const now = Date.now();
  const list = (writeBuckets.get(ip) || []).filter(t => now - t < WRITE_WINDOW_MS);
  if (list.length >= MAX_WRITES_PER_IP_MIN) {
    writeBuckets.set(ip, list);
    return false;
  }
  list.push(now);
  writeBuckets.set(ip, list);
  if (writeBuckets.size > 4000) writeBuckets.clear();
  return true;
}

function checkNewUidQuota(ip, uid) {
  const now = Date.now();
  let rec = newUidBuckets.get(ip);
  if (!rec || now - rec.ts > NEW_UID_WINDOW_MS) {
    rec = { ts: now, uids: new Set() };
    newUidBuckets.set(ip, rec);
  }
  if (rec.uids.has(uid)) return true;
  if (rec.uids.size >= MAX_NEW_UIDS_PER_IP_DAY) return false;
  rec.uids.add(uid);
  if (newUidBuckets.size > 4000) newUidBuckets.clear();
  return true;
}

function jsonResp(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
    },
  });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.SAVES) {
    return jsonResp({ ok: false, error: 'kv_not_bound' }, 503);
  }
  const uid = new URL(request.url).searchParams.get('uid') || '';
  if (!UID_RE.test(uid)) {
    return jsonResp({ ok: false, error: 'invalid_uid' }, 400);
  }
  const raw = await env.SAVES.get('save:' + uid);
  if (!raw) {
    return jsonResp({ ok: true, found: false, data: null });
  }
  return new Response(`{"ok":true,"found":true,"data":${raw}}`, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
    },
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.SAVES) {
    return jsonResp({ ok: false, error: 'kv_not_bound' }, 503);
  }
  const ct = (request.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('application/json')) {
    return jsonResp({ ok: false, error: 'invalid_content_type' }, 415);
  }

  const uid = new URL(request.url).searchParams.get('uid') || '';
  if (!UID_RE.test(uid)) {
    return jsonResp({ ok: false, error: 'invalid_uid' }, 400);
  }

  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (!checkWriteRate(ip)) {
    return jsonResp({ ok: false, error: 'rate_limited' }, 429);
  }
  if (!checkNewUidQuota(ip, uid)) {
    return jsonResp({ ok: false, error: 'uid_quota_exceeded' }, 429);
  }

  const text = await request.text();
  if (!text || text.length > MAX_PAYLOAD_BYTES) {
    return jsonResp({ ok: false, error: 'payload_too_large' }, 413);
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return jsonResp({ ok: false, error: 'invalid_json' }, 400);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return jsonResp({ ok: false, error: 'invalid_payload_shape' }, 400);
  }
  await env.SAVES.put('save:' + uid, text, { expirationTtl: TTL_SECONDS });
  return jsonResp({ ok: true, bytes: text.length });
}

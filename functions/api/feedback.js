/**
 * Cloudflare Pages Function — 玩家建议 / Bug 反馈接口（D1 存储）
 * POST /api/feedback  — 提交反馈（公开，无验证码，带严格来源白名单、蜜罐、限流与去重）
 * GET  /api/feedback  — 管理员查看最近反馈（需在请求头 X-Admin-Key 传入 FEEDBACK_ADMIN_KEY）
 *
 * 依赖绑定：
 * - D1 Database Binding: DB
 * - 可选环境变量：FEEDBACK_ADMIN_KEY（管理员查询密钥）
 * - 可选环境变量：ALLOWED_ORIGINS（逗号分隔的额外允许来源域名）
 */

const DEFAULT_ALLOWED_ORIGINS = [
  'https://returnlog.pages.dev',
  'https://www.returnlog.pages.dev',
  'http://localhost:8788',
  'http://127.0.0.1:8788',
  'null', // 兼容本地 file:// 双击即玩提交反馈
];

const RATE_WINDOW_MS = 60_000;
const MAX_PER_IP_MIN = 6;
const DUP_WINDOW_MS = 60_000;
const ipHits = new Map();
const recentHashes = new Map();

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const enc = new TextEncoder();
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  const len = Math.max(ba.length, bb.length);
  let diff = ba.length ^ bb.length;
  for (let i = 0; i < len; i++) {
    diff |= (ba[i] || 0) ^ (bb[i] || 0);
  }
  return diff === 0;
}

function getAllowedOrigins(env) {
  const extra = (env && env.ALLOWED_ORIGINS ? String(env.ALLOWED_ORIGINS) : '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra]);
}

function resolveOrigin(request, env) {
  const origin = request.headers.get('Origin');
  if (!origin) return { allowed: true, headerValue: null };
  const allowedSet = getAllowedOrigins(env);
  if (allowedSet.has(origin)) {
    return { allowed: true, headerValue: origin };
  }
  return { allowed: false, headerValue: null };
}

function corsHeaders(request, env) {
  const { headerValue } = resolveOrigin(request, env);
  const headers = {
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Key',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
  };
  if (headerValue) {
    headers['Access-Control-Allow-Origin'] = headerValue;
  }
  return headers;
}

function jsonResp(request, env, obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders(request, env),
    },
  });
}

function cleanText(v, maxLen) {
  if (typeof v !== 'string') return '';
  return v
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .slice(0, maxLen);
}

function checkRate(ip) {
  const now = Date.now();
  const list = (ipHits.get(ip) || []).filter(t => now - t < RATE_WINDOW_MS);
  if (list.length >= MAX_PER_IP_MIN) {
    ipHits.set(ip, list);
    return false;
  }
  list.push(now);
  ipHits.set(ip, list);
  if (ipHits.size > 4000) ipHits.clear();
  return true;
}

function isDuplicateSpam(ip, message) {
  const now = Date.now();
  for (const [k, ts] of recentHashes) {
    if (now - ts > DUP_WINDOW_MS) recentHashes.delete(k);
  }
  const fp = `${ip}|${message.toLowerCase().replace(/\s+/g, ' ').slice(0, 160)}`;
  const prev = recentHashes.get(fp);
  if (prev && now - prev < DUP_WINDOW_MS) return true;
  recentHashes.set(fp, now);
  if (recentHashes.size > 4000) recentHashes.clear();
  return false;
}

export async function onRequestOptions(context) {
  const { request, env } = context;
  const { allowed } = resolveOrigin(request, env);
  if (!allowed) {
    return new Response(null, { status: 403, headers: { 'Vary': 'Origin' } });
  }
  return new Response(null, { status: 204, headers: corsHeaders(request, env) });
}

export async function onRequestPost(context) {
  const { request, env } = context;

  const { allowed } = resolveOrigin(request, env);
  if (!allowed) {
    return jsonResp(request, env, { ok: false, error: 'origin_not_allowed' }, 403);
  }

  const ct = (request.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('application/json')) {
    return jsonResp(request, env, { ok: false, error: 'invalid_content_type' }, 415);
  }

  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (!checkRate(ip)) {
    return jsonResp(request, env, { ok: false, error: 'rate_limited', message: '提交过于频繁，请 1 分钟后再试' }, 429);
  }

  let body;
  try {
    const raw = await request.text();
    if (raw.length > 8192) {
      return jsonResp(request, env, { ok: false, error: 'payload_too_large' }, 413);
    }
    body = JSON.parse(raw);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResp(request, env, { ok: false, error: 'invalid_json' }, 400);
    }
  } catch {
    return jsonResp(request, env, { ok: false, error: 'invalid_json' }, 400);
  }

  // 蜜罐字段：正常前端不填，脚本自动填充时静默返回成功但不落库
  if (body.website && String(body.website).trim() !== '') {
    return jsonResp(request, env, { ok: true, id: 0 }, 200);
  }

  const category = cleanText(body.category || 'suggestion', 24);
  const allowedCats = new Set(['bug', 'suggestion', 'balance', 'other']);
  const safeCat = allowedCats.has(category) ? category : 'other';

  const message = cleanText(body.message, 1500);
  if (message.length < 2) {
    return jsonResp(request, env, { ok: false, error: 'empty_message', message: '请至少输入 2 个字的反馈内容' }, 400);
  }

  // 短时间同内容刷屏去重（无感拦截脚本轰炸）
  if (isDuplicateSpam(ip, message)) {
    return jsonResp(request, env, { ok: false, error: 'duplicate_message', message: '请勿短时间重复提交相同内容' }, 429);
  }

  const contact = cleanText(body.contact || '', 120);
  const nickname = cleanText(body.nickname || '', 40);
  const version = cleanText(body.version || '', 32);
  const mode = cleanText(body.mode || '', 32);
  const ua = cleanText(request.headers.get('User-Agent') || '', 240);
  const country = cleanText(request.cf && request.cf.country ? request.cf.country : '', 8);

  if (!env.DB) {
    return jsonResp(request, env, { ok: false, error: 'db_not_bound', message: '反馈数据库暂未就绪，请稍后再试' }, 503);
  }

  try {
    const res = await env.DB.prepare(
      `INSERT INTO feedback (category, message, contact, nickname, version, mode, ua, country, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, datetime('now'))`
    ).bind(safeCat, message, contact, nickname, version, mode, ua, country).run();

    const id = res && res.meta && res.meta.last_row_id ? res.meta.last_row_id : 0;
    return jsonResp(request, env, { ok: true, id }, 200);
  } catch (err) {
    return jsonResp(request, env, { ok: false, error: 'db_error', message: '保存失败，请稍后重试' }, 500);
  }
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const adminKey = env.FEEDBACK_ADMIN_KEY || '';
  if (!adminKey) {
    return jsonResp(request, env, { ok: false, error: 'admin_key_not_configured' }, 403);
  }

  const url = new URL(request.url);
  // 仅允许通过 Header 传递管理员密钥，禁止 URL ?key= 防日志泄露
  const provided = request.headers.get('X-Admin-Key') || '';
  if (!timingSafeEqual(provided, adminKey)) {
    return jsonResp(request, env, { ok: false, error: 'unauthorized' }, 401);
  }

  if (!env.DB) {
    return jsonResp(request, env, { ok: false, error: 'db_not_bound' }, 503);
  }

  const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '50', 10) || 50, 1), 200);
  try {
    const { results } = await env.DB.prepare(
      `SELECT id, category, message, contact, nickname, version, mode, country, created_at
       FROM feedback
       ORDER BY id DESC
       LIMIT ?1`
    ).bind(limit).all();
    return jsonResp(request, env, { ok: true, count: results.length, items: results }, 200);
  } catch {
    return jsonResp(request, env, { ok: false, error: 'db_error' }, 500);
  }
}

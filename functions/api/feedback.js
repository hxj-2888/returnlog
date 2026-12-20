// ===== functions/api/feedback.js — 游戏内玩家反馈工单接口（D1 持久化 + 云端日志双写） =====

const ALLOWED_PROJECTS = new Set(['returnlog', 'returnlog-3d', 'delta-force', 'ping-pong-duel', 'realtime-terminal', 'other']);
const ALLOWED_KINDS = new Set(['bug', 'balance', 'ux', 'copy', 'idea', 'other']);
const ALLOWED_MODES = new Set(['classic', 'trio', 'brawl', 'bio', 'tutorial', '3d', '2d', 'pvp', 'ai', 'query', 'other']);
const MIN_MSG_LEN = 5;
const MAX_MSG_LEN = 1500;
const MAX_CONTACT_LEN = 80;
const COOLDOWN_MS = 15_000;
const DAILY_IP_CAP = 12;

const ipCooldown = new Map();
const ipDaily = new Map();

function bjDay(now = Date.now()) {
  return new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

function bjTime(now = Date.now()) {
  return new Date(now + 8 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' +08:00';
}

function corsHeaders(request) {
  const origin = request.headers.get('origin') || '*';
  const allow =
    origin === 'null' ||
    /^https:\/\/([a-z0-9-]+\.)?returnlog\.pages\.dev$/i.test(origin) ||
    /^https:\/\/([a-z0-9-]+\.)?returnlog-3d\.pages\.dev$/i.test(origin) ||
    /^https:\/\/([a-z0-9-]+\.)?delta-force-v5\.pages\.dev$/i.test(origin) ||
    /^https:\/\/([a-z0-9-]+\.)?ping-pong-duel\.pages\.dev$/i.test(origin) ||
    /^https:\/\/([a-z0-9-]+\.)?portfolio-ji\.pages\.dev$/i.test(origin) ||
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
      ? origin
      : '*';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Feedback-Key, X-Telemetry-Key',
    'Access-Control-Max-Age': '86400',
  };
}

function json(request, data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders(request),
    },
  });
}

function cleanText(v, maxLen) {
  return String(v == null ? '' : v)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

async function hashIp(ip, salt) {
  if (!ip) return '';
  const data = new TextEncoder().encode(`${salt || 'returnlog-fb'}:${ip}`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf))
    .slice(0, 8)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function checkRate(ip, now) {
  if (!ip) return { ok: true };
  if (ipCooldown.size > 2000) {
    for (const [k, ts] of ipCooldown) {
      if (now - ts > COOLDOWN_MS * 4) ipCooldown.delete(k);
    }
  }
  const last = ipCooldown.get(ip) || 0;
  if (now - last < COOLDOWN_MS) {
    return { ok: false, status: 429, error: '提交太快了，请稍候 15 秒再试' };
  }
  const day = bjDay(now);
  const dk = `${day}:${ip}`;
  if (ipDaily.size > 4000) {
    for (const [k] of ipDaily) {
      if (!k.startsWith(day + ':')) ipDaily.delete(k);
    }
  }
  const cnt = ipDaily.get(dk) || 0;
  if (cnt >= DAILY_IP_CAP) {
    return { ok: false, status: 429, error: '今日反馈次数已达上限，明天再提交吧' };
  }
  ipCooldown.set(ip, now);
  ipDaily.set(dk, cnt + 1);
  return { ok: true };
}

export async function onRequestOptions(context) {
  return new Response(null, { status: 204, headers: corsHeaders(context.request) });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const needKey = ((env && (env.FEEDBACK_ADMIN_KEY || env.TELEMETRY_KEY)) || '').trim();
  if (!needKey) {
    return json(request, { ok: false, error: '管理查询未配置密钥，请先在 Cloudflare 环境变量设置 FEEDBACK_ADMIN_KEY' }, 401);
  }
  const url = new URL(request.url);
  const got =
    request.headers.get('x-feedback-key') ||
    request.headers.get('x-telemetry-key') ||
    url.searchParams.get('key') ||
    '';
  if (got !== needKey) {
    return json(request, { ok: false, error: '未授权访问反馈列表' }, 401);
  }
  const limit = Math.max(1, Math.min(200, parseInt(url.searchParams.get('limit') || '50', 10) || 50));
  const projectFilter = cleanText(url.searchParams.get('project'), 32).toLowerCase();
  if (env && env.FEEDBACK_DB) {
    const stmt = projectFilter && ALLOWED_PROJECTS.has(projectFilter)
      ? env.FEEDBACK_DB
          .prepare(
            'SELECT id, created_at, project, kind, mode, message, contact, version, control_mode, vision_mode, screen, status FROM feedback WHERE project = ?1 ORDER BY id DESC LIMIT ?2'
          )
          .bind(projectFilter, limit)
      : env.FEEDBACK_DB
          .prepare(
            'SELECT id, created_at, project, kind, mode, message, contact, version, control_mode, vision_mode, screen, status FROM feedback ORDER BY id DESC LIMIT ?1'
          )
          .bind(limit);
    const { results } = await stmt.all();
    return json(request, { ok: true, storage: 'd1', count: results.length, items: results });
  }
  return json(request, { ok: false, error: '未绑定 FEEDBACK_DB，请在 Cloudflare Observability 日志搜索 [feedback]' }, 503);
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const now = Date.now();
  const ip = (request.headers.get('cf-connecting-ip') || '').trim();

  let body;
  try {
    const raw = await request.text();
    if (raw.length > 8192) return json(request, { ok: false, error: '提交内容过大' }, 413);
    body = JSON.parse(raw);
  } catch {
    return json(request, { ok: false, error: '请求格式无效' }, 400);
  }

  // 蜜罐字段：正常玩家不可见，机器人填写时静默返回成功
  if (body && body.website) {
    return json(request, { ok: true, id: 'ok', storage: 'noop', createdAt: bjTime(now) });
  }

  const projectRaw = cleanText(body && body.project, 32).toLowerCase();
  const project = ALLOWED_PROJECTS.has(projectRaw) ? projectRaw : 'returnlog';
  const kindRaw = cleanText(body && body.kind, 20).toLowerCase();
  const kind = ALLOWED_KINDS.has(kindRaw) ? kindRaw : 'other';
  const modeRaw = cleanText(body && body.mode, 20).toLowerCase();
  const mode = ALLOWED_MODES.has(modeRaw) ? modeRaw : 'other';
  const message = cleanText(body && body.message, MAX_MSG_LEN);
  const contact = cleanText(body && body.contact, MAX_CONTACT_LEN);
  const version = cleanText(body && body.version, 32);
  const controlMode = cleanText(body && body.controlMode, 16);
  const visionMode = cleanText(body && body.visionMode, 16);
  const screen = cleanText(body && body.screen, 24);
  const ua = cleanText(request.headers.get('user-agent') || '', 160);

  if (message.length < MIN_MSG_LEN) {
    return json(request, { ok: false, error: `反馈内容至少需要 ${MIN_MSG_LEN} 个字` }, 400);
  }

  const rate = checkRate(ip, now);
  if (!rate.ok) return json(request, { ok: false, error: rate.error }, rate.status);

  const createdAt = bjTime(now);
  const ipHash = await hashIp(ip, env && env.FEEDBACK_SALT);

  const record = {
    createdAt,
    project,
    kind,
    mode,
    version,
    controlMode,
    visionMode,
    screen,
    contact: contact || undefined,
    message,
    ipHash,
  };

  let id = `log-${now.toString(36)}`;
  let storage = 'log';

  if (env && env.FEEDBACK_DB) {
    try {
      const res = await env.FEEDBACK_DB
        .prepare(
          'INSERT INTO feedback (created_at, project, kind, mode, message, contact, version, control_mode, vision_mode, screen, ua, ip_hash, status) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13) RETURNING id'
        )
        .bind(createdAt, project, kind, mode, message, contact, version, controlMode, visionMode, screen, ua, ipHash, 'open')
        .first();
      if (res && res.id != null) {
        id = String(res.id);
        storage = 'd1';
      }
    } catch (err) {
      console.error('[feedback] D1 write failed, falling back to log:', err && err.message ? err.message : err);
    }
  }

  // 双写云端结构化日志，可在 Cloudflare Observability / Logs 实时搜索 [feedback]
  console.log('[feedback]', JSON.stringify({ id, storage, ...record }));

  return json(request, { ok: true, id, storage, createdAt }, 201);
}

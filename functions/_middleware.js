/**
 * Cloudflare Pages 全局边缘中间件（无感安全防护，不启用五秒盾）
 * 1. 屏蔽常见漏洞扫描探针路径与异常静态 HTTP 方法
 * 2. 屏蔽已知恶意扫描器与无头抓包工具 UA（兼容正常浏览器与 CI 探活）
 * 3. 对 /api/telemetry 使用恒定时间比较强制校验 Header 密钥（禁 URL ?key=）
 * 4. Isolate 级轻量速率限制（静态 / API / 下载独立限额，零延迟）
 * 5. 为 /api/* 兜底基础安全响应头
 */

const RATE_WINDOW_MS = 60_000;
const MAX_REQ_PER_IP = 180;      // 单 IP 每分钟静态+页面请求上限
const MAX_API_PER_IP = 30;       // 单 IP 每分钟 API 请求上限
const MAX_DL_PER_IP = 12;        // 单 IP 每分钟下载请求上限

const BOT_UA_RE = /sqlmap|nikto|nmap|masscan|zgrab|gobuster|dirbuster|nuclei|ffuf|feroxbuster|wpscan|acunetix|nessus|openvas|scrapy|python-requests|go-http-client|java\/|libwww|wget|httrack|headlesschrome|phantomjs|slimerjs/i;

const PROBE_PATH_RE = /(?:^|\/)\.(?:env|git|svn|hg|DS_Store|wrangler)(?:\/|$)|^\/(?:wp-admin|wp-login|wp-content|xmlrpc\.php|phpmyadmin|pma|adminer|cgi-bin|server-status|actuator)(?:\/|$)|\.(?:php|asp|aspx|jsp|cgi|sql|bak|swp|orig)$/i;

const ALLOWED_STATIC_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// Isolate 级内存滑动计数（无外部依赖，零延迟）
const ipBuckets = new Map();
let lastGc = Date.now();

// 恒定时间字符串比较，避免时序侧信道泄露密钥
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

function gcBuckets(now) {
  if (now - lastGc < 60_000) return;
  lastGc = now;
  for (const [k, v] of ipBuckets) {
    if (now - v.ts > RATE_WINDOW_MS * 2) ipBuckets.delete(k);
  }
  if (ipBuckets.size > 5000) ipBuckets.clear();
}

function checkRate(ip, scope, limit) {
  const now = Date.now();
  gcBuckets(now);
  const key = `${ip}|${scope}`;
  let b = ipBuckets.get(key);
  if (!b || now - b.ts > RATE_WINDOW_MS) {
    b = { ts: now, n: 0 };
    ipBuckets.set(key, b);
  }
  b.n++;
  return b.n <= limit;
}

export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const ua = request.headers.get('user-agent') || '';
  const ip = request.headers.get('cf-connecting-ip') || '0.0.0.0';

  // 0. 精准拦截常见漏洞扫描探针（玩家 100% 无感，无五秒盾）
  if (PROBE_PATH_RE.test(path)) {
    return new Response('Not Found', {
      status: 404,
      headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  }

  // 1. 屏蔽恶意扫描器与无头抓包工具 UA（保留正常浏览器与 CI curl 探活）
  if (BOT_UA_RE.test(ua)) {
    return new Response('Forbidden', {
      status: 403,
      headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  }

  // 2. 静态路由仅允许 GET / HEAD / OPTIONS
  const isApi = path.startsWith('/api/');
  const isDownload = path.startsWith('/download/');
  if (!isApi && !ALLOWED_STATIC_METHODS.has(method)) {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: { Allow: 'GET, HEAD, OPTIONS', 'X-Content-Type-Options': 'nosniff' },
    });
  }

  // 3. /api/telemetry 鉴权：仅接受 Header，禁止 URL ?key= 传参防日志泄露
  if (path === '/api/telemetry') {
    const secret = env.TELEMETRY_KEY || env.PROXY_KEY || '';
    if (secret) {
      const provided =
        request.headers.get('x-telemetry-key') ||
        request.headers.get('x-proxy-key') ||
        '';
      if (!timingSafeEqual(provided, secret)) {
        return new Response(JSON.stringify({ ok: false, error: 'Unauthorized' }), {
          status: 401,
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      }
    }
  }

  // 4. 分场景轻量速率限制（无验证码、不打断正常玩家）
  const scope = isApi ? 'api' : (isDownload ? 'dl' : 'static');
  const limit = isApi ? MAX_API_PER_IP : (isDownload ? MAX_DL_PER_IP : MAX_REQ_PER_IP);
  if (!checkRate(ip, scope, limit)) {
    return new Response('Too Many Requests', {
      status: 429,
      headers: {
        'Retry-After': '30',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  const resp = await next();

  // 5. 为 /api/* 兜底基础安全响应头
  if (isApi) {
    const newHeaders = new Headers(resp.headers);
    if (!newHeaders.has('X-Content-Type-Options')) newHeaders.set('X-Content-Type-Options', 'nosniff');
    if (!newHeaders.has('X-Frame-Options')) newHeaders.set('X-Frame-Options', 'DENY');
    return new Response(resp.body, {
      status: resp.status,
      statusText: resp.statusText,
      headers: newHeaders,
    });
  }

  return resp;
}

// Cloudflare Pages Function: /download/<file>
// 优先从私有 R2 Binding (RELEASE_BUCKET) 流式返回，避免依赖公开 r2.dev；
// 未绑定私有 R2 时兼容回退至环境变量 R2_BASE_URL。

const FALLBACK_R2_BASE = 'https://pub-3e7479650f2d4ef4bc0e051c5e230767.r2.dev';

const WHITELIST = {
  'ReturnLog.apk': {
    key: 'ReturnLog.apk',
    contentType: 'application/vnd.android.package-archive',
    disposition: 'attachment; filename="ReturnLog.apk"',
  },
  'ReturnLog-v1.0.0.apk': {
    key: 'ReturnLog.apk',
    contentType: 'application/vnd.android.package-archive',
    disposition: 'attachment; filename="ReturnLog-v1.0.0.apk"',
  },
  'ReturnLog.exe': {
    key: 'ReturnLog.exe',
    contentType: 'application/vnd.microsoft.portable-executable',
    disposition: 'attachment; filename="ReturnLog.exe"',
  },
};

function buildDownloadHeaders(item, extra = {}) {
  const headers = new Headers(extra);
  headers.set('Content-Type', item.contentType);
  headers.set('Content-Disposition', item.disposition);
  headers.set('Cache-Control', 'public, max-age=300');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  return headers;
}

async function handleDownload({ params, env }, isHead) {
  const item = WHITELIST[params.file];
  if (!item) {
    return new Response(isHead ? null : 'Not Found', {
      status: 404,
      headers: { 'X-Content-Type-Options': 'nosniff' },
    });
  }

  // 1. 优先走私有 R2 Binding（建议在 Pages 设置中绑定 RELEASE_BUCKET 并关闭公开 r2.dev）
  if (env.RELEASE_BUCKET && typeof env.RELEASE_BUCKET.get === 'function') {
    const obj = isHead && typeof env.RELEASE_BUCKET.head === 'function'
      ? await env.RELEASE_BUCKET.head(item.key)
      : await env.RELEASE_BUCKET.get(item.key);
    if (!obj) {
      return new Response(isHead ? null : 'Not Found', { status: 404 });
    }
    const headers = buildDownloadHeaders(item);
    if (obj.httpEtag) headers.set('ETag', obj.httpEtag);
    if (typeof obj.size === 'number') headers.set('Content-Length', String(obj.size));
    return new Response(isHead ? null : obj.body, { status: 200, headers });
  }

  // 2. 兼容回退：从 R2_BASE_URL（或既有公开桶）流式转发
  const baseUrl = (env.R2_BASE_URL || FALLBACK_R2_BASE).replace(/\/+$/, '');
  const upstream = await fetch(`${baseUrl}/${item.key}`, {
    method: isHead ? 'HEAD' : 'GET',
    cf: { cacheEverything: true, cacheTtl: 300 },
  });
  if (!upstream.ok) {
    return new Response(isHead ? null : 'Upstream error', { status: upstream.status });
  }

  const headers = buildDownloadHeaders(item);
  const len = upstream.headers.get('content-length');
  if (len) headers.set('Content-Length', len);
  const etag = upstream.headers.get('etag');
  if (etag) headers.set('ETag', etag);

  return new Response(isHead ? null : upstream.body, {
    status: 200,
    headers,
  });
}

export async function onRequestGet(context) {
  return handleDownload(context, false);
}

export async function onRequestHead(context) {
  return handleDownload(context, true);
}

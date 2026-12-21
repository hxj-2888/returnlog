const R2_BASE = 'https://pub-3e7479650f2d4ef4bc0e051c5e230767.r2.dev';

const FILES = {
  'ReturnLog.apk': {
    parts: 1,
    size: 15878485,
    type: 'application/vnd.android.package-archive',
  },
  'ReturnLog.exe': {
    parts: 1,
    size: 15839232,
    type: 'application/vnd.microsoft.portable-executable',
  },
};

export async function onRequestGet({ params }) {
  const name = String(params.file || '');
  const meta = FILES[name];
  if (!meta) return new Response('Not Found', { status: 404 });

  const { readable, writable } = new TransformStream();
  (async () => {
    const writer = writable.getWriter();
    try {
      for (let i = 0; i < meta.parts; i++) {
        const res = await fetch(`${R2_BASE}/${name}.part${i}`);
        if (!res.ok || !res.body) throw new Error(`part${i} ${res.status}`);
        const reader = res.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          await writer.write(value);
        }
      }
      await writer.close();
    } catch (err) {
      await writer.abort(err);
    }
  })();

  return new Response(readable, {
    headers: {
      'Content-Type': meta.type,
      'Content-Length': String(meta.size),
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'public, max-age=3600',
    },
  });
}

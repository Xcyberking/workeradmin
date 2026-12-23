import JSZip from 'jszip';

export const CF_API = 'https://api.cloudflare.com/client/v4';
export const DEFAULT_COMPAT_DATE = '2025-01-01';

export const TEXT_EXT_RE = /\.(m?js|cjs|json|html|css|txt|svg|xml|toml|md)$/i;
export const MODULE_EXT_RE = /\.(m?js|cjs|json|html|css|txt|wasm|bin)$/i;
export const BINARY_EXT_RE = /\.(wasm|bin)$/i;

export function mimeFor(name) {
  const ext = String(name || '').toLowerCase().split('.').pop();
  return ({
    js: 'application/javascript+module',
    mjs: 'application/javascript+module',
    cjs: 'application/javascript+module',
    json: 'application/json',
    html: 'text/html',
    css: 'text/css',
    txt: 'text/plain',
    wasm: 'application/wasm',
    bin: 'application/octet-stream',
  })[ext] || 'text/plain';
}

export function safePath(name) {
  const normalized = String(name || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized) return false;
  const parts = normalized.split('/');
  if (parts.some(part => !part || part === '.' || part === '..')) return false;
  if (parts.some(part => part === '.git' || part === 'node_modules' || part === '.wrangler' || part === '__MACOSX')) return false;
  if (/(^|\/)\.env([^/]*$)/i.test(normalized)) return false;
  if (/(^|\/)\.DS_Store$/i.test(normalized)) return false;
  return true;
}

export function stripCommonRoot(entries) {
  if (!entries.length) return entries;
  const paths = entries.map(e => e.normalized);
  const firstSegments = new Set(paths.map(p => (p.includes('/') ? p.split('/')[0] : '')));
  if (firstSegments.size === 1) {
    const [root] = firstSegments;
    if (root && paths.every(p => p.startsWith(`${root}/`))) {
      return entries.map(e => ({ ...e, normalized: e.normalized.slice(root.length + 1) }));
    }
  }
  return entries;
}

export function stripJsonComments(text) {
  return String(text || '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

export function parseWranglerMain(name, source) {
  if (name.endsWith('.toml')) {
    return source.match(/^\s*main\s*=\s*["']([^"']+)["']/m)?.[1]?.replace(/^\.\//, '') || '';
  }
  try {
    const parsed = JSON.parse(stripJsonComments(source));
    return String(parsed?.main || '').replace(/^\.\//, '');
  } catch {
    return '';
  }
}

export async function cfRequest(token, endpoint, options = {}) {
  const response = await fetch(`${CF_API}${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
    cache: 'no-store',
  });
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = raw; }
  if (!response.ok || (data && typeof data === 'object' && data.success === false)) {
    const cfErrors = Array.isArray(data?.errors) ? data.errors : [];
    const detail = cfErrors.map(e => (e.code ? `[${e.code}] ${e.message}` : e.message)).join('; ')
      || (typeof data === 'object' ? data?.message : '')
      || `Cloudflare API error (HTTP ${response.status})`;
    const err = new Error(detail);
    err.status = response.status;
    throw err;
  }
  return { data, raw, headers: response.headers };
}

function parseMultipartBytes(buffer, boundary) {
  const modules = [];
  let metadata = {};
  const rawLatin1 = buffer.toString('latin1');
  const delim = `--${boundary}`;
  const chunks = rawLatin1.split(delim);

  for (const chunk of chunks) {
    if (!chunk || chunk === '--' || chunk.startsWith('--\r\n') || chunk.startsWith('--\n')) continue;
    const trimmedStart = chunk.startsWith('\r\n') ? chunk.slice(2) : chunk.startsWith('\n') ? chunk.slice(1) : chunk;
    const crlfIdx = trimmedStart.indexOf('\r\n\r\n');
    const lfIdx = trimmedStart.indexOf('\n\n');
    const sepLen = crlfIdx >= 0 ? 4 : 2;
    const splitAt = crlfIdx >= 0 ? crlfIdx : lfIdx;
    if (splitAt < 0) continue;

    const headerText = trimmedStart.slice(0, splitAt);
    let bodyLatin1 = trimmedStart.slice(splitAt + sepLen);
    bodyLatin1 = bodyLatin1.replace(/\r?\n$/, '').replace(/\r?\n--$/, '');

    const name = headerText.match(/name="([^"]+)"/i)?.[1]
      || headerText.match(/filename="([^"]+)"/i)?.[1];
    if (!name) continue;

    const partType = headerText.match(/content-type:\s*([^\r\n;]+)/i)?.[1]?.trim() || mimeFor(name);
    if (name === 'metadata' || partType === 'application/json' && name === 'metadata.json') {
      try { metadata = JSON.parse(Buffer.from(bodyLatin1, 'latin1').toString('utf8').trim()); } catch {}
    } else {
      const bodyBuffer = Buffer.from(bodyLatin1, 'latin1');
      modules.push({
        name,
        content: BINARY_EXT_RE.test(name) ? bodyBuffer : bodyBuffer.toString('utf8'),
        contentType: partType,
        size: bodyBuffer.length,
        isBinary: BINARY_EXT_RE.test(name),
      });
    }
  }

  return { modules, metadata };
}

export async function readWorkerBundle(token, accountId, workerName) {
  const response = await fetch(
    `${CF_API}/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'multipart/mixed, application/javascript, text/plain',
      },
      cache: 'no-store',
    }
  );

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (!response.ok) {
    const text = buffer.toString('utf8');
    let msg = `Cloudflare API error (HTTP ${response.status})`;
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed?.errors) && parsed.errors.length) {
        msg = parsed.errors.map(e => (e.code ? `[${e.code}] ${e.message}` : e.message)).join('; ');
      }
    } catch {
      if (text) msg = text.slice(0, 200);
    }
    const err = new Error(msg);
    err.status = response.status;
    throw err;
  }

  const contentType = response.headers.get('content-type') || '';
  const boundary = contentType.match(/boundary="?([^";]+)"?/i)?.[1];

  let modules = [];
  let metadata = {};

  if (boundary) {
    ({ modules, metadata } = parseMultipartBytes(buffer, boundary));
  }

  if (!modules.length && buffer.length) {
    const text = buffer.toString('utf8');
    const filename = metadata.main_module || 'worker.js';
    modules = [{
      name: filename,
      content: text,
      contentType: contentType.split(';')[0] || mimeFor(filename),
      size: buffer.length,
      isBinary: false,
    }];
  }

  return { modules, metadata };
}

export async function uploadBundle(token, accountId, workerName, modules, metadata = {}, options = {}) {
  const mainModule = metadata.main_module || modules[0]?.name;
  if (!mainModule || !modules.some(m => m.name === mainModule)) {
    throw new Error('Main entry module is missing from the Worker bundle.');
  }

  const nextMetadata = {
    main_module: mainModule,
    compatibility_date: metadata.compatibility_date || DEFAULT_COMPAT_DATE,
    ...(metadata.compatibility_flags ? { compatibility_flags: metadata.compatibility_flags } : {}),
    ...(options.preserveBindings !== false ? { keep_bindings: ['plain_text', 'secret_text'] } : {}),
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(nextMetadata)], { type: 'application/json' }),
    'metadata.json'
  );

  for (const file of modules) {
    const payload = Buffer.isBuffer(file.content)
      ? file.content
      : file.content instanceof Uint8Array
        ? file.content
        : String(file.content ?? '');
    form.append(
      file.name,
      new Blob([payload], { type: file.contentType || mimeFor(file.name) }),
      file.name
    );
  }

  await cfRequest(
    token,
    `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}`,
    { method: 'PUT', body: form }
  );

  return nextMetadata;
}

export async function extractModulesFromZip(zipBase64) {
  if (!zipBase64) throw new Error('ZIP file data is required.');
  if (zipBase64.length > 13 * 1024 * 1024) {
    throw new Error('ZIP file is too large. Please keep it under 9 MB.');
  }

  const zip = await JSZip.loadAsync(Buffer.from(zipBase64, 'base64'));
  const rawEntries = Object.values(zip.files)
    .filter(f => !f.dir)
    .map(f => ({ file: f, normalized: String(f.name || '').replace(/\\/g, '/').replace(/^\/+/, '') }))
    .filter(e => safePath(e.normalized));

  const files = stripCommonRoot(rawEntries).filter(e => safePath(e.normalized));

  if (!files.length) {
    throw new Error('No supported project files were found inside the ZIP archive.');
  }
  if (files.length > 80) {
    throw new Error(`ZIP contains ${files.length} files. Maximum allowed is 80 files.`);
  }

  const configEntry = files.find(e =>
    ['wrangler.toml', 'wrangler.json', 'wrangler.jsonc'].includes(e.normalized)
  );
  let configuredMain = '';
  if (configEntry) {
    const source = await configEntry.file.async('string');
    configuredMain = parseWranglerMain(configEntry.normalized, source);
  }

  const modules = [];
  for (const entry of files) {
    if (!MODULE_EXT_RE.test(entry.normalized)) continue;
    const buffer = await entry.file.async('nodebuffer');
    modules.push({
      name: entry.normalized,
      content: buffer,
      contentType: mimeFor(entry.normalized),
      size: buffer.length,
      isBinary: BINARY_EXT_RE.test(entry.normalized),
    });
  }

  if (!modules.length) {
    throw new Error('No JavaScript/module files found in ZIP. Build TypeScript projects before uploading.');
  }

  const preferred = [
    configuredMain,
    'src/index.js',
    'src/index.mjs',
    'index.js',
    'index.mjs',
    'worker.js',
    'dist/index.js',
    'dist/worker.js',
  ].filter(Boolean);

  const mainModule = preferred.find(p => modules.some(m => m.name === p)) || modules[0].name;

  return { modules, mainModule, totalZipFiles: files.length };
}

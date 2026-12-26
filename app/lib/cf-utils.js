import JSZip from 'jszip';

export const CF_API = 'https://api.cloudflare.com/client/v4';
export const DEFAULT_COMPAT_DATE = '2025-01-01';

export const TEXT_EXT_RE = /\.(m?js|cjs|json|html|css|txt|svg|xml|toml|md)$/i;
export const MODULE_EXT_RE = /\.(m?js|cjs|json|html|css|txt|wasm|bin)$/i;
export const JS_EXT_RE = /\.(m?js|cjs)$/i;
export const BINARY_EXT_RE = /\.(wasm|bin)$/i;

export function isValidWorkerName(name) {
  return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(String(name || '').trim());
}

export function normalizeWorkerName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63);
}

export function isCloudflareNotHerePage(body) {
  const s = String(body || '');
  return (
    s.includes('There is nothing here yet') &&
    (s.includes('workers.cloudflare.com') || s.includes('<title>Page not found</title>'))
  );
}

export function isServiceWorkerSyntax(code, contentType = '') {
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('javascript+module')) return false;
  const src = String(code || '');
  if (/\bexport\s+(default|{)/.test(src)) return false;
  return /\baddEventListener\s*\(\s*['"]fetch['"]/.test(src);
}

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
    err.cfErrors = cfErrors;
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
    if (name === 'metadata' || (partType === 'application/json' && name === 'metadata.json')) {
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
    const filename = metadata.main_module || metadata.body_part || 'worker.js';
    const isSW = isServiceWorkerSyntax(text, contentType);
    modules = [{
      name: filename,
      content: text,
      contentType: isSW ? 'application/javascript' : (contentType.split(';')[0] || mimeFor(filename)),
      size: buffer.length,
      isBinary: false,
    }];
    if (isSW) metadata.body_part = filename;
  }

  return { modules, metadata };
}

export async function getExistingBindingTypes(token, accountId, workerName) {
  try {
    const { data } = await cfRequest(
      token,
      `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}/settings`
    );
    const bindings = data?.result?.settings?.bindings || data?.result?.bindings || [];
    const types = [...new Set(bindings.map(b => b?.type).filter(t => t && t !== 'inherit'))];
    return types.length ? types : ['plain_text', 'secret_text'];
  } catch {
    return ['plain_text', 'secret_text'];
  }
}

export async function uploadBundle(token, accountId, workerName, modules, metadata = {}, options = {}) {
  const mainModule = metadata.main_module || metadata.body_part || modules.find(m => JS_EXT_RE.test(m.name))?.name || modules[0]?.name;
  if (!mainModule || !modules.some(m => m.name === mainModule)) {
    throw new Error('Main entry module is missing from the Worker bundle.');
  }

  const mainObj = modules.find(m => m.name === mainModule);
  const mainCode = Buffer.isBuffer(mainObj?.content) ? mainObj.content.toString('utf8') : String(mainObj?.content || '');
  const useServiceWorker = Boolean(
    modules.length === 1 && (metadata.body_part && !metadata.main_module || isServiceWorkerSyntax(mainCode, mainObj?.contentType))
  );

  let keepBindings;
  if (options.preserveBindings !== false) {
    keepBindings = await getExistingBindingTypes(token, accountId, workerName);
  }

  const nextMetadata = {
    ...(useServiceWorker ? { body_part: mainModule } : { main_module: mainModule }),
    compatibility_date: metadata.compatibility_date || DEFAULT_COMPAT_DATE,
    ...(Array.isArray(metadata.compatibility_flags) && metadata.compatibility_flags.length
      ? { compatibility_flags: metadata.compatibility_flags }
      : {}),
    ...(keepBindings?.length ? { keep_bindings: keepBindings } : {}),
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
    const isJs = JS_EXT_RE.test(file.name);
    const fileMime = useServiceWorker && file.name === mainModule
      ? 'application/javascript'
      : isJs
        ? 'application/javascript+module'
        : mimeFor(file.name);
    form.append(
      file.name,
      new Blob([payload], { type: fileMime }),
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

export async function getAccountSubdomainSafe(token, accountId) {
  try {
    const { data } = await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/subdomain`);
    const subdomain = data?.result?.subdomain || '';
    return { ok: true, subdomain };
  } catch (err) {
    return { ok: false, subdomain: '', error: err.message, status: err.status };
  }
}

export async function getWorkerRouteStatus(token, accountId, workerName) {
  try {
    const { data } = await cfRequest(
      token,
      `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}/subdomain`
    );
    const result = data?.result || {};
    return {
      ok: true,
      enabled: Boolean(result.enabled),
      previewsEnabled: Boolean(result.previews_enabled),
    };
  } catch (err) {
    return {
      ok: false,
      enabled: null,
      previewsEnabled: null,
      error: err.message,
      status: err.status,
    };
  }
}

/**
 * Ensures the Worker's *.workers.dev route is enabled on Cloudflare.
 * Never swallows errors silently — reports exact actionable diagnostics.
 */
export async function ensureWorkerRoute(token, accountId, workerName) {
  const acc = await getAccountSubdomainSafe(token, accountId);
  if (!acc.subdomain) {
    return {
      enabled: false,
      accountSubdomain: '',
      url: '',
      error: acc.error
        ? `Could not read account workers.dev subdomain: ${acc.error}`
        : 'Account workers.dev subdomain is not set. Configure one in Create → Subdomain Manager (or open Workers & Pages once in Cloudflare Dashboard).',
    };
  }

  const url = `https://${workerName}.${acc.subdomain}.workers.dev`;
  const endpoint = `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}/subdomain`;

  // Already enabled?
  const current = await getWorkerRouteStatus(token, accountId, workerName);
  if (current.ok && current.enabled) {
    return {
      enabled: true,
      previewsEnabled: current.previewsEnabled,
      accountSubdomain: acc.subdomain,
      url,
      alreadyEnabled: true,
    };
  }

  // Try POST with enabled + previews_enabled, then fallback payloads / PUT
  const attempts = [
    { method: 'POST', body: { enabled: true, previews_enabled: true } },
    { method: 'POST', body: { enabled: true } },
    { method: 'PUT', body: { enabled: true, previews_enabled: true } },
    { method: 'PUT', body: { enabled: true } },
  ];

  let lastError = current.error || 'Unknown error enabling workers.dev route';
  for (const attempt of attempts) {
    try {
      const { data } = await cfRequest(token, endpoint, {
        method: attempt.method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(attempt.body),
      });
      if (data?.result?.enabled !== false) {
        return {
          enabled: true,
          previewsEnabled: Boolean(data?.result?.previews_enabled),
          accountSubdomain: acc.subdomain,
          url,
        };
      }
    } catch (err) {
      lastError = err.message;
      // Auth/permission errors won't be solved by retrying different bodies
      if (err.status === 401 || err.status === 403 || String(err.message).includes('10000')) {
        break;
      }
    }
  }

  // Final verification read in case Cloudflare enabled it despite weird response
  const verify = await getWorkerRouteStatus(token, accountId, workerName);
  if (verify.ok && verify.enabled) {
    return {
      enabled: true,
      previewsEnabled: verify.previewsEnabled,
      accountSubdomain: acc.subdomain,
      url,
    };
  }

  return {
    enabled: false,
    accountSubdomain: acc.subdomain,
    url,
    error: `Failed to enable workers.dev route: ${lastError}. Check that your API Token has "Workers Scripts: Edit" permission and your account subdomain is active.`,
  };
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

  const jsModules = modules.filter(m => JS_EXT_RE.test(m.name));
  if (!jsModules.length) {
    throw new Error('No JavaScript entry modules (.js/.mjs/.cjs) found in ZIP. Compile TypeScript projects before uploading.');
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

  // Never accidentally pick package.json / CSS / HTML as main_module
  const mainModule = preferred.find(p => jsModules.some(m => m.name === p)) || jsModules[0].name;

  return { modules, mainModule, totalZipFiles: files.length };
}

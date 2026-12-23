'use server';

import {
  cfRequest,
  readWorkerBundle,
  uploadBundle,
  DEFAULT_COMPAT_DATE,
} from './lib/cf-utils';

export async function verifyToken(token, accountId) {
  try {
    const cleanToken = String(token || '').trim();
    const cleanAcc = String(accountId || '').trim();
    if (!cleanToken) return { success: false, message: 'Please enter your Cloudflare API Token.' };
    if (!/^[a-f0-9]{32}$/i.test(cleanAcc)) {
      return { success: false, message: 'Account ID must be a 32-character hexadecimal Cloudflare Account ID.' };
    }

    const { data: verified } = await cfRequest(cleanToken, '/user/tokens/verify');
    if (verified?.result?.status !== 'active') {
      return { success: false, message: 'This API Token is not active. Generate a new scoped token and try again.' };
    }

    await cfRequest(cleanToken, `/accounts/${cleanAcc}/workers/scripts?per_page=1`);
    return { success: true, message: 'Connected! Token and Workers account access verified.' };
  } catch (err) {
    const message = String(err?.message || 'Cloudflare authentication failed');
    if (message.includes('10000') || message.toLowerCase().includes('authentication error')) {
      return {
        success: false,
        message: 'Cloudflare rejected the token (Error 10000). Ensure it has Workers Scripts: Read (and Edit for deploys) scoped to this Account ID. Do not use a Global API Key.',
      };
    }
    if (message.includes('9106')) {
      return {
        success: false,
        message: 'Invalid API Token format (Error 9106). Paste the full Bearer API Token from Cloudflare Dashboard → API Tokens.',
      };
    }
    return { success: false, message: `Verification failed: ${message}` };
  }
}

export async function getWorkers(token, accountId) {
  try {
    const { data } = await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts`);
    return { success: true, data: Array.isArray(data?.result) ? data.result : [] };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

export async function createWorker(token, accountId, name) {
  try {
    const cleanName = String(name || '').trim().toLowerCase();
    if (!/^[a-z0-9-]{1,63}$/.test(cleanName)) {
      return { success: false, message: 'Worker name must use lowercase letters, numbers, and hyphens (max 63 chars).' };
    }

    const starterCode = `export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    return new Response(
      JSON.stringify({
        ok: true,
        worker: "${cleanName}",
        path: url.pathname,
        timestamp: new Date().toISOString(),
      }, null, 2),
      {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "access-control-allow-origin": "*",
        },
      }
    );
  },
};
`;

    await uploadBundle(
      token,
      accountId,
      cleanName,
      [{ name: 'worker.js', content: starterCode, contentType: 'application/javascript+module' }],
      { main_module: 'worker.js', compatibility_date: DEFAULT_COMPAT_DATE },
      { preserveBindings: false }
    );

    try {
      await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(cleanName)}/subdomain`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: true }),
      });
    } catch {}

    return { success: true, message: `Worker "${cleanName}" created and subdomain enabled.` };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

export async function cloneWorker(token, accountId, sourceName, targetName) {
  try {
    const cleanTarget = String(targetName || '').trim().toLowerCase();
    if (!/^[a-z0-9-]{1,63}$/.test(cleanTarget)) {
      return { success: false, message: 'New Worker name must use lowercase letters, numbers, and hyphens (max 63 chars).' };
    }
    if (cleanTarget === sourceName) {
      return { success: false, message: 'Target name must be different from the source Worker.' };
    }

    const existingList = await getWorkers(token, accountId);
    if (existingList.success && existingList.data.some(w => w.id === cleanTarget)) {
      return { success: false, message: `Worker "${cleanTarget}" already exists. Choose a different name.` };
    }

    const bundle = await readWorkerBundle(token, accountId, sourceName);
    if (!bundle.modules.length) {
      return { success: false, message: 'Source Worker returned no modules to clone.' };
    }

    await uploadBundle(token, accountId, cleanTarget, bundle.modules, bundle.metadata, {
      preserveBindings: false,
    });

    try {
      await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(cleanTarget)}/subdomain`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: true }),
      });
    } catch {}

    return {
      success: true,
      message: `Cloned "${sourceName}" → "${cleanTarget}" (${bundle.modules.length} module${bundle.modules.length === 1 ? '' : 's'}).`,
    };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

export async function getWorkerCode(token, accountId, workerName) {
  try {
    const bundle = await readWorkerBundle(token, accountId, workerName);
    const mainName = bundle.metadata?.main_module || bundle.modules[0]?.name || 'worker.js';
    const mainFile = bundle.modules.find(m => m.name === mainName) || bundle.modules[0];
    if (!mainFile) throw new Error('No code module found for this Worker.');
    const content = Buffer.isBuffer(mainFile.content) ? mainFile.content.toString('utf8') : String(mainFile.content || '');
    return {
      success: true,
      data: content,
      mainModule: mainFile.name,
      moduleCount: bundle.modules.length,
    };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

export async function deployWorker(token, accountId, workerName, code, targetModule) {
  try {
    const existing = await readWorkerBundle(token, accountId, workerName).catch(() => ({
      modules: [],
      metadata: { main_module: targetModule || 'worker.js', compatibility_date: DEFAULT_COMPAT_DATE },
    }));

    const mainName = targetModule || existing.metadata?.main_module || existing.modules[0]?.name || 'worker.js';
    let nextModules = [...existing.modules];
    const idx = nextModules.findIndex(m => m.name === mainName);
    if (idx >= 0) {
      nextModules[idx] = { ...nextModules[idx], content: code };
    } else {
      nextModules = [{ name: mainName, content: code, contentType: 'application/javascript+module' }];
    }

    await uploadBundle(token, accountId, workerName, nextModules, {
      ...existing.metadata,
      main_module: mainName,
    }, { preserveBindings: true });

    return { success: true, message: `Deployed "${workerName}" (${mainName}) with bindings preserved.` };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

export async function deleteWorker(token, accountId, workerName) {
  try {
    await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}`, {
      method: 'DELETE',
    });
    return { success: true, message: `Deleted Worker "${workerName}".` };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

export async function getSubdomain(token, accountId) {
  try {
    const { data } = await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/subdomain`);
    return { success: true, data: data?.result?.subdomain || '' };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

export async function updateSubdomain(token, accountId, subdomain) {
  try {
    const clean = String(subdomain || '').trim().toLowerCase();
    if (!/^[a-z0-9-]{1,63}$/.test(clean)) {
      return { success: false, message: 'Subdomain must use lowercase letters, numbers, and hyphens.' };
    }
    await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/subdomain`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subdomain: clean }),
    });
    return { success: true, message: `Subdomain updated to *.${clean}.workers.dev` };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

/* ------------------------------------------------------------------
   API Tester Server Proxy (with SSRF protection)
------------------------------------------------------------------- */
const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']);

function isBlockedHost(hostname) {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h.startsWith('[')) return true;
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  if (/^\d+$/.test(h)) return true;
  return false;
}

export async function testApi(url, method = 'GET', body = '', customHeaders = {}) {
  let u;
  try { u = new URL(url); } catch { return { success: false, message: 'Invalid URL' }; }
  if (!['https:', 'http:'].includes(u.protocol)) return { success: false, message: 'Only HTTP and HTTPS URLs are allowed.' };
  if (isBlockedHost(u.hostname)) return { success: false, message: 'Local / private network addresses are blocked.' };

  const verb = String(method || 'GET').toUpperCase();
  if (!ALLOWED_METHODS.has(verb)) return { success: false, message: `HTTP method ${verb} is not supported.` };

  const safeHeaders = {};
  if (customHeaders && typeof customHeaders === 'object') {
    for (const [k, v] of Object.entries(customHeaders)) {
      const key = String(k || '').trim();
      if (!key || /^(host|content-length|connection|transfer-encoding)$/i.test(key)) continue;
      safeHeaders[key] = String(v ?? '');
    }
  }
  const hasBody = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(verb) && Boolean(String(body || '').trim());
  if (hasBody && !Object.keys(safeHeaders).some(k => k.toLowerCase() === 'content-type')) {
    safeHeaders['Content-Type'] = 'application/json';
  }

  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(u.toString(), {
      method: verb,
      headers: safeHeaders,
      body: hasBody ? body : undefined,
      signal: controller.signal,
      redirect: 'manual',
      cache: 'no-store',
    });
    const text = verb === 'HEAD' ? '' : await res.text();
    const resHeaders = {};
    res.headers.forEach((value, key) => { resHeaders[key] = value; });
    return {
      success: true,
      status: res.status,
      statusText: res.statusText || '',
      ok: res.ok,
      time: Date.now() - started,
      contentType: res.headers.get('content-type') || '',
      headers: resHeaders,
      size: Buffer.byteLength(text, 'utf8'),
      body: text.length > 60000 ? text.slice(0, 60000) + '\n\n[Response preview truncated at 60 KB]' : text,
    };
  } catch (err) {
    return {
      success: false,
      message: err.name === 'AbortError' ? 'Request timed out after 20 seconds.' : err.message,
    };
  } finally {
    clearTimeout(timer);
  }
}

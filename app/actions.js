'use server';

import {
  cfRequest,
  readWorkerBundle,
  uploadBundle,
  ensureWorkerRoute,
  getWorkerRouteStatus,
  getAccountSubdomainSafe,
  isValidWorkerName,
  isCloudflareNotHerePage,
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

    // Support both User API Tokens (/user/tokens/verify) and Account-owned API Tokens (/accounts/:id/tokens/verify)
    let tokenActive = false;
    try {
      const { data: verified } = await cfRequest(cleanToken, '/user/tokens/verify');
      tokenActive = verified?.result?.status === 'active';
    } catch {
      try {
        const { data: accVerified } = await cfRequest(cleanToken, `/accounts/${cleanAcc}/tokens/verify`);
        tokenActive = accVerified?.result?.status === 'active';
      } catch {
        // Fallback: verify directly against the Workers scripts endpoint below
        tokenActive = true;
      }
    }
    if (!tokenActive) {
      return { success: false, message: 'This API Token is not active. Generate a new scoped token and try again.' };
    }

    await cfRequest(cleanToken, `/accounts/${cleanAcc}/workers/scripts?per_page=1`);
    const sub = await getAccountSubdomainSafe(cleanToken, cleanAcc);
    return {
      success: true,
      subdomain: sub.subdomain || '',
      message: sub.subdomain
        ? 'Connected! Token, account access, and workers.dev subdomain verified.'
        : 'Connected! Note: workers.dev subdomain is not configured yet — set it in Create → Subdomain Manager.',
    };
  } catch (err) {
    const message = String(err?.message || 'Cloudflare authentication failed');
    if (message.includes('10000') || message.toLowerCase().includes('authentication error')) {
      return {
        success: false,
        message: 'Cloudflare rejected the token (Error 10000). Ensure it has Workers Scripts: Read & Edit scoped to this Account ID. Do not use a Global API Key.',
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

export async function getWorkersRouteStatuses(token, accountId, workerNames = []) {
  const names = (Array.isArray(workerNames) ? workerNames : []).filter(Boolean).slice(0, 60);
  const statuses = {};
  const batchSize = 6;
  for (let i = 0; i < names.length; i += batchSize) {
    const slice = names.slice(i, i + batchSize);
    const results = await Promise.all(
      slice.map(async (name) => {
        const res = await getWorkerRouteStatus(token, accountId, name);
        return [name, res];
      })
    );
    for (const [name, res] of results) {
      statuses[name] = res;
    }
  }
  return { success: true, statuses };
}

export async function enableWorkerRoute(token, accountId, workerName) {
  try {
    const cleanName = String(workerName || '').trim();
    if (!cleanName) return { success: false, message: 'Worker name is required.' };
    const route = await ensureWorkerRoute(token, accountId, cleanName);
    if (!route.enabled) {
      return { success: false, routeEnabled: false, url: route.url, message: route.error };
    }
    return {
      success: true,
      routeEnabled: true,
      url: route.url,
      previewsEnabled: route.previewsEnabled,
      message: route.alreadyEnabled
        ? `Route for "${cleanName}" is already enabled.`
        : `Route enabled for "${cleanName}"! Allow 15–60s for propagation.`,
    };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

export async function diagnoseWorker(token, accountId, workerName) {
  const checks = [];
  try {
    const acc = await getAccountSubdomainSafe(token, accountId);
    checks.push({
      id: 'account-subdomain',
      label: 'Account workers.dev Subdomain',
      ok: Boolean(acc.subdomain),
      detail: acc.subdomain ? `*.${acc.subdomain}.workers.dev` : (acc.error || 'Not configured on this account'),
    });

    try {
      const bundle = await readWorkerBundle(token, accountId, workerName);
      const mainModule = bundle.metadata?.main_module || bundle.modules[0]?.name || '';
      checks.push({
        id: 'bundle',
        label: 'Uploaded Script & Modules',
        ok: bundle.modules.length > 0,
        detail: bundle.modules.length > 0 ? `${bundle.modules.length} module(s) · entry: ${mainModule}` : 'No modules found in script',
      });
    } catch (err) {
      checks.push({ id: 'bundle', label: 'Uploaded Script & Modules', ok: false, detail: err.message });
    }

    const route = await getWorkerRouteStatus(token, accountId, workerName);
    checks.push({
      id: 'route',
      label: 'Worker Route (workers.dev)',
      ok: Boolean(route.ok && route.enabled),
      detail: route.ok
        ? (route.enabled ? 'Enabled' : 'Disabled — causes "There is nothing here yet" 404!')
        : `Unknown (${route.error || 'permission needed'})`,
    });

    const url = acc.subdomain ? `https://${workerName}.${acc.subdomain}.workers.dev/` : '';
    let isCfPlaceholder = false;
    if (url) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const res = await fetch(`${url}?__probe=${Date.now()}`, { method: 'GET', cache: 'no-store', signal: controller.signal });
        const text = await res.text();
        isCfPlaceholder = isCloudflareNotHerePage(text);
        const snippet = text.replace(/\s+/g, ' ').trim().slice(0, 200);
        checks.push({
          id: 'live',
          label: 'Live Edge Response',
          ok: !isCfPlaceholder && res.status < 500,
          detail: isCfPlaceholder
            ? 'HTTP 404 — Cloudflare returned "There is nothing here yet" placeholder'
            : `HTTP ${res.status} ${res.statusText || ''} (${text.length} bytes)${snippet && res.status >= 400 ? ` · ${snippet}` : ''}`,
        });
      } catch (err) {
        checks.push({ id: 'live', label: 'Live Edge Response', ok: false, detail: err.name === 'AbortError' ? 'Timed out (12s)' : err.message });
      } finally {
        clearTimeout(timer);
      }
    }

    return {
      success: true,
      url,
      routeEnabled: Boolean(route.ok && route.enabled),
      isCfPlaceholder,
      checks,
    };
  } catch (err) {
    return { success: false, message: err.message, checks };
  }
}

export async function createWorker(token, accountId, name) {
  try {
    const cleanName = String(name || '').trim().toLowerCase();
    if (!isValidWorkerName(cleanName)) {
      return { success: false, message: 'Worker name must start/end with a letter or number and use lowercase letters, numbers, and hyphens (max 63 chars).' };
    }

    const helloCode = `export default {
  async fetch(request) {
    return new Response("Hello from ${cleanName}!", {
      status: 200,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "access-control-allow-origin": "*",
      },
    });
  },
};`;

    await uploadBundle(
      token,
      accountId,
      cleanName,
      [{ name: 'worker.js', content: helloCode, contentType: 'application/javascript+module' }],
      { main_module: 'worker.js', compatibility_date: DEFAULT_COMPAT_DATE }
    );

    const route = await ensureWorkerRoute(token, accountId, cleanName);
    if (!route.enabled) {
      return {
        success: true,
        warning: true,
        routeEnabled: false,
        url: route.url,
        message: `Worker "${cleanName}" created, BUT route is NOT enabled: ${route.error}`,
      };
    }

    return {
      success: true,
      routeEnabled: true,
      url: route.url,
      message: `Worker "${cleanName}" created & route enabled!`,
    };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

export async function cloneWorker(token, accountId, sourceName, targetName) {
  try {
    const cleanTarget = String(targetName || '').trim().toLowerCase();
    if (!isValidWorkerName(cleanTarget)) {
      return { success: false, message: 'New Worker name must start/end with a letter or number and use lowercase letters, numbers, and hyphens (max 63 chars).' };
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

    await uploadBundle(token, accountId, cleanTarget, bundle.modules, {
      main_module: bundle.metadata?.main_module || bundle.modules[0].name,
      compatibility_date: DEFAULT_COMPAT_DATE,
    });

    const route = await ensureWorkerRoute(token, accountId, cleanTarget);
    if (!route.enabled) {
      return {
        success: true,
        warning: true,
        routeEnabled: false,
        url: route.url,
        message: `Cloned "${sourceName}" → "${cleanTarget}", BUT route could not be enabled: ${route.error}`,
      };
    }

    return {
      success: true,
      routeEnabled: true,
      url: route.url,
      message: `Cloned "${sourceName}" → "${cleanTarget}" (${bundle.modules.length} module${bundle.modules.length === 1 ? '' : 's'}) & route enabled!`,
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
    const mainName = targetModule || 'worker.js';
    let modules = [{ name: mainName, content: code, contentType: 'application/javascript+module' }];

    // Only keep sibling code modules if this is a multi-module Worker
    try {
      const existing = await readWorkerBundle(token, accountId, workerName);
      if (existing.modules.length > 1) {
        const idx = existing.modules.findIndex(m => m.name === mainName);
        modules = [...existing.modules];
        if (idx >= 0) modules[idx] = { ...modules[idx], content: code };
        else modules.push({ name: mainName, content: code, contentType: 'application/javascript+module' });
      }
    } catch {}

    await uploadBundle(token, accountId, workerName, modules, {
      main_module: mainName,
      compatibility_date: DEFAULT_COMPAT_DATE,
    });

    const route = await ensureWorkerRoute(token, accountId, workerName);
    if (!route.enabled) {
      return {
        success: true,
        warning: true,
        routeEnabled: false,
        url: route.url,
        message: `Deployed "${workerName}", BUT route is disabled: ${route.error}`,
      };
    }

    return {
      success: true,
      routeEnabled: true,
      url: route.url,
      message: `Deployed "${workerName}" successfully!`,
    };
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
  const res = await getAccountSubdomainSafe(token, accountId);
  if (res.ok) return { success: true, data: res.subdomain };
  return { success: false, message: res.error };
}

export async function updateSubdomain(token, accountId, subdomain) {
  try {
    const clean = String(subdomain || '').trim().toLowerCase();
    if (!isValidWorkerName(clean)) {
      return { success: false, message: 'Subdomain must start/end with a letter or number and use lowercase letters, numbers, and hyphens.' };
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
  const hasHeader = (name) => Object.keys(safeHeaders).some(k => k.toLowerCase() === name.toLowerCase());
  if (!hasHeader('accept')) {
    safeHeaders['Accept'] = 'application/json, text/plain, */*';
  }
  if (!hasHeader('user-agent')) {
    safeHeaders['User-Agent'] = 'APIsCloner/1.0 (Cloudflare Workers Studio)';
  }
  const hasBody = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(verb) && Boolean(String(body || '').trim());
  if (hasBody && !hasHeader('content-type')) {
    safeHeaders['Content-Type'] = 'application/json';
  }

  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    let currentUrl = u;
    let res;
    for (let hops = 0; hops < 4; hops++) {
      res = await fetch(currentUrl.toString(), {
        method: hops === 0 ? verb : 'GET',
        headers: hops === 0 ? safeHeaders : {},
        body: hops === 0 && hasBody ? body : undefined,
        signal: controller.signal,
        redirect: 'manual',
        cache: 'no-store',
      });
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const loc = res.headers.get('location');
        if (!loc) break;
        const nextUrl = new URL(loc, currentUrl);
        if (!['https:', 'http:'].includes(nextUrl.protocol) || isBlockedHost(nextUrl.hostname)) break;
        currentUrl = nextUrl;
        continue;
      }
      break;
    }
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
      isCfPlaceholder: isCloudflareNotHerePage(text),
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

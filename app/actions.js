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

    const { data: verified } = await cfRequest(cleanToken, '/user/tokens/verify');
    if (verified?.result?.status !== 'active') {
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
        ? `Route for "${cleanName}" is already enabled. Note: new routes can take 30–60s to propagate globally.`
        : `Route enabled for "${cleanName}"! Allow 15–60s for global edge propagation.`,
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

    let bundleOk = false;
    let mainModule = '';
    try {
      const bundle = await readWorkerBundle(token, accountId, workerName);
      bundleOk = bundle.modules.length > 0;
      mainModule = bundle.metadata?.main_module || bundle.metadata?.body_part || bundle.modules[0]?.name || '';
      checks.push({
        id: 'bundle',
        label: 'Uploaded Script & Modules',
        ok: bundleOk,
        detail: bundleOk ? `${bundle.modules.length} module(s) · entry: ${mainModule}` : 'No modules found in script',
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
        ? (route.enabled ? `Enabled${route.previewsEnabled ? ' (previews on)' : ''}` : 'Disabled — causes "There is nothing here yet" 404!')
        : `Unknown (${route.error || 'permission needed'})`,
    });

    try {
      const { data } = await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}/deployments`);
      const list = Array.isArray(data?.result) ? data.result : (Array.isArray(data?.result?.deployments) ? data.result.deployments : []);
      const latest = list[0];
      const pct = latest?.versions?.[0]?.percentage;
      checks.push({
        id: 'deployment',
        label: 'Active Deployment',
        ok: list.length > 0,
        detail: list.length > 0
          ? `${list.length} deployment(s) · latest ${pct ?? 100}% traffic`
          : 'No deployment record found (redeploy script)',
      });
    } catch (err) {
      checks.push({ id: 'deployment', label: 'Active Deployment', ok: true, detail: `Skipped (${err.message})` });
    }

    let url = acc.subdomain ? `https://${workerName}.${acc.subdomain}.workers.dev/` : '';
    let isCfPlaceholder = false;
    let bindingsInfo = { plain: 0, secrets: 0, other: 0 };
    try {
      const [{ data: settingsData }, { data: secretsData }] = await Promise.all([
        cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}/settings`),
        cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}/secrets`).catch(() => ({ data: { result: [] } })),
      ]);
      const allBindings = settingsData?.result?.settings?.bindings || settingsData?.result?.bindings || [];
      bindingsInfo.plain = allBindings.filter(b => b.type === 'plain_text').length;
      bindingsInfo.other = allBindings.filter(b => b.type !== 'plain_text' && b.type !== 'secret_text').length;
      bindingsInfo.secrets = Array.isArray(secretsData?.result) ? secretsData.result.length : 0;
      checks.push({
        id: 'bindings',
        label: 'ENV Variables & Secrets',
        ok: true,
        detail: `${bindingsInfo.plain} ENV · ${bindingsInfo.secrets} secret(s) · ${bindingsInfo.other} other binding(s)`,
      });
    } catch {}

    if (url) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const res = await fetch(`${url}?__probe=${Date.now()}`, { method: 'GET', cache: 'no-store', signal: controller.signal });
        const text = await res.text();
        isCfPlaceholder = isCloudflareNotHerePage(text);
        const snippet = text.replace(/\s+/g, ' ').trim().slice(0, 180);
        const isBadGateway = [502, 503, 504].includes(res.status);
        checks.push({
          id: 'live',
          label: 'Live Edge Response',
          ok: !isCfPlaceholder && res.status < 500,
          detail: isCfPlaceholder
            ? 'HTTP 404 — Cloudflare returned "There is nothing here yet" placeholder'
            : isBadGateway
              ? `HTTP ${res.status} Bad Gateway — Worker ran, but its upstream fetch/origin failed or returned ${res.status}. ${snippet ? `Body: ${snippet}` : ''}`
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

    const starterCode = `export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    return new Response(
      JSON.stringify({
        ok: true,
        worker: "${cleanName}",
        method: request.method,
        path: url.pathname,
        timestamp: new Date().toISOString(),
      }, null, 2),
      {
        status: 200,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
          "access-control-allow-headers": "*",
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

    const route = await ensureWorkerRoute(token, accountId, cleanName);
    if (!route.enabled) {
      return {
        success: true,
        warning: true,
        routeEnabled: false,
        url: route.url,
        message: `Worker "${cleanName}" created, BUT route is NOT live yet: ${route.error}`,
      };
    }

    return {
      success: true,
      routeEnabled: true,
      url: route.url,
      message: `Worker "${cleanName}" created & workers.dev route enabled! (First visit may take 15–60s to propagate.)`,
    };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

export async function cloneWorker(token, accountId, sourceName, targetName, copyEnv = true) {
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

    await uploadBundle(token, accountId, cleanTarget, bundle.modules, bundle.metadata, {
      preserveBindings: false,
    });

    // Copy plain-text ENV variables & detect uncopyable secrets/bindings (prevents 502/500 on clone)
    let copiedEnvCount = 0;
    let secretNames = [];
    let otherBindingNames = [];
    try {
      const [{ data: settingsData }, { data: secretsData }] = await Promise.all([
        cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(sourceName)}/settings`),
        cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(sourceName)}/secrets`).catch(() => ({ data: { result: [] } })),
      ]);
      const sourceBindings = settingsData?.result?.settings?.bindings || settingsData?.result?.bindings || [];
      const plainVars = sourceBindings
        .filter(b => b.type === 'plain_text' && b.name)
        .map(b => ({ type: 'plain_text', name: b.name, text: b.text || '' }));
      otherBindingNames = sourceBindings
        .filter(b => b.type !== 'plain_text' && b.type !== 'secret_text' && b.name)
        .map(b => `${b.name} (${b.type})`);
      secretNames = Array.isArray(secretsData?.result) ? secretsData.result.map(s => s.name).filter(Boolean) : [];

      if (copyEnv && plainVars.length > 0) {
        const form = new FormData();
        form.append('settings', new Blob([JSON.stringify({ bindings: plainVars })], { type: 'application/json' }), 'settings.json');
        await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(cleanTarget)}/settings`, {
          method: 'PATCH',
          body: form,
        });
        copiedEnvCount = plainVars.length;
      }
    } catch {}

    const route = await ensureWorkerRoute(token, accountId, cleanTarget);
    const warnings = [];
    if (!route.enabled) warnings.push(`Route off: ${route.error}`);
    if (secretNames.length) warnings.push(`Add secrets manually (not copied): ${secretNames.join(', ')}`);
    if (otherBindingNames.length) warnings.push(`Re-attach bindings: ${otherBindingNames.join(', ')}`);

    const summary = `Cloned "${sourceName}" → "${cleanTarget}" (${bundle.modules.length} module${bundle.modules.length === 1 ? '' : 's'}${copiedEnvCount ? `, ${copiedEnvCount} ENV copied` : ''})`;
    if (warnings.length) {
      return {
        success: true,
        warning: true,
        routeEnabled: route.enabled,
        url: route.url,
        message: `${summary}. Note: ${warnings.join(' · ')}`,
      };
    }

    return {
      success: true,
      routeEnabled: true,
      url: route.url,
      message: `${summary} & route enabled!`,
    };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

export async function getWorkerCode(token, accountId, workerName) {
  try {
    const bundle = await readWorkerBundle(token, accountId, workerName);
    const mainName = bundle.metadata?.main_module || bundle.metadata?.body_part || bundle.modules[0]?.name || 'worker.js';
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
    let existing;
    try {
      existing = await readWorkerBundle(token, accountId, workerName);
    } catch (err) {
      if (err.status === 404) {
        existing = {
          modules: [],
          metadata: { main_module: targetModule || 'worker.js', compatibility_date: DEFAULT_COMPAT_DATE },
        };
      } else {
        throw new Error(`Could not read existing Worker bundle before deploy: ${err.message}`);
      }
    }

    const mainName = targetModule || existing.metadata?.main_module || existing.metadata?.body_part || existing.modules[0]?.name || 'worker.js';
    let nextModules = [...existing.modules];
    const idx = nextModules.findIndex(m => m.name === mainName);
    if (idx >= 0) {
      nextModules[idx] = { ...nextModules[idx], content: code };
    } else {
      nextModules = [{ name: mainName, content: code, contentType: 'application/javascript+module' }];
    }

    await uploadBundle(token, accountId, workerName, nextModules, {
      ...existing.metadata,
      main_module: existing.metadata?.body_part && !existing.metadata?.main_module ? undefined : mainName,
      body_part: existing.metadata?.body_part && !existing.metadata?.main_module ? mainName : undefined,
    }, { preserveBindings: existing.modules.length > 0 });

    const route = await ensureWorkerRoute(token, accountId, workerName);
    if (!route.enabled) {
      return {
        success: true,
        warning: true,
        routeEnabled: false,
        url: route.url,
        message: `Deployed "${workerName}" (${mainName}), BUT workers.dev route is off: ${route.error}`,
      };
    }

    return {
      success: true,
      routeEnabled: true,
      url: route.url,
      message: `Deployed "${workerName}" (${mainName}) with bindings preserved & route live.`,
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
  const hasBody = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(verb) && Boolean(String(body || '').trim());
  if (hasBody && !Object.keys(safeHeaders).some(k => k.toLowerCase() === 'content-type')) {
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

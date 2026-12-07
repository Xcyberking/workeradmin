'use server';

const CF_API = 'https://api.cloudflare.com/client/v4';

async function cfFetch(token, endpoint, options = {}) {
  const url = `${CF_API}${endpoint}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      'Authorization': `Bearer ${token}`,
      ...(options.headers || {})
    }
  });
  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(errorText);
  }
  const contentType = res.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) return await res.json();
  return await res.text();
}

export async function verifyToken(token) {
  try {
    const data = await cfFetch(token, '/user/tokens/verify');
    return { success: true, message: `Token valid: ${data.result.status}` };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function getWorkers(token, accountId) {
  try {
    const data = await cfFetch(token, `/accounts/${accountId}/workers/scripts`);
    return { success: true, data: data.result };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function createWorker(token, accountId, name) {
  try {
    const helloCode = `export default { async fetch(request) { return new Response("Hello from ${name}!"); } };`;
    const formData = new FormData();

    formData.append('metadata', new Blob([JSON.stringify({
      main_module: 'worker.js',
      compatibility_date: '2024-01-01'
    })], { type: 'application/json' }), 'metadata.json');

    formData.append('worker.js', new Blob([helloCode], { type: 'application/javascript+module' }), 'worker.js');

    // 1. Worker बनाएं
    await cfFetch(token, `/accounts/${accountId}/workers/scripts/${name}`, {
      method: 'PUT',
      body: formData
    });

    // 2. डोमेन (workers.dev route) को Auto-Enable करें
    try {
      await cfFetch(token, `/accounts/${accountId}/workers/scripts/${name}/subdomain`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: true })
      });
    } catch (domainErr) {
      console.warn('Domain auto-enable failed:', domainErr.message);
    }

    return { success: true, message: 'Worker Created & Domain Enabled!' };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function getWorkerCode(token, accountId, workerName) {
  try {
    const code = await cfFetch(token, `/accounts/${accountId}/workers/scripts/${workerName}`, { headers: { 'Accept': 'application/javascript' } });
    let cleanCode = code;
    if (cleanCode.trim().startsWith('--')) {
      const parts = cleanCode.split('name="worker.js"');
      if (parts.length > 1) cleanCode = parts[1].split('--')[0].trim();
    }
    return { success: true, data: cleanCode };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function deployWorker(token, accountId, workerName, code) {
  try {
    const formData = new FormData();

    formData.append('metadata', new Blob([JSON.stringify({
      main_module: 'worker.js',
      compatibility_date: '2024-01-01'
    })], { type: 'application/json' }), 'metadata.json');

    formData.append('worker.js', new Blob([code], { type: 'application/javascript+module' }), 'worker.js');

    await cfFetch(token, `/accounts/${accountId}/workers/scripts/${workerName}`, {
      method: 'PUT',
      body: formData
    });
    return { success: true, message: 'Deploy हो गया!' };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function deleteWorker(token, accountId, workerName) {
  try {
    await cfFetch(token, `/accounts/${accountId}/workers/scripts/${workerName}`, { method: 'DELETE' });
    return { success: true, message: 'Delete हो गया!' };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function getSubdomain(token, accountId) {
  try {
    const data = await cfFetch(token, `/accounts/${accountId}/workers/subdomain`);
    return { success: true, data: data.result?.subdomain || '' };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function updateSubdomain(token, accountId, subdomain) {
  try {
    await cfFetch(token, `/accounts/${accountId}/workers/subdomain`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subdomain })
    });
    return { success: true, message: 'Subdomain Updated!' };
  } catch (err) { return { success: false, message: err.message }; }
}

/* ------------------------------------------------------------------
   API Tester proxy
   Browser se direct request CORS ki wajah se fail ho sakti hai, isliye
   fallback ke roop me request server se bheji jati hai.
   Private / local addresses block hain (SSRF protection).
------------------------------------------------------------------- */
function isBlockedHost(hostname) {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h.startsWith('[')) return true; // raw IPv6
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  if (/^\d+$/.test(h)) return true; // decimal IP tricks
  return false;
}

export async function testApi(url, method = 'GET', body = '') {
  let u;
  try { u = new URL(url); } catch { return { success: false, message: 'Invalid URL' }; }
  if (!['https:', 'http:'].includes(u.protocol)) return { success: false, message: 'सिर्फ HTTP / HTTPS URL allowed है' };
  if (isBlockedHost(u.hostname)) return { success: false, message: 'Local / private address allowed नहीं है' };
  if (!['GET', 'POST'].includes(method)) return { success: false, message: 'Method not supported' };

  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(u.toString(), {
      method,
      headers: method === 'POST' ? { 'Content-Type': 'application/json' } : {},
      body: method === 'POST' && body ? body : undefined,
      signal: controller.signal,
      redirect: 'manual',
      cache: 'no-store',
    });
    const text = await res.text();
    return {
      success: true,
      status: res.status,
      ok: res.ok,
      time: Date.now() - started,
      contentType: res.headers.get('content-type') || '',
      size: text.length,
      body: text.length > 50000 ? text.slice(0, 50000) + '\n\n[Response preview truncated at 50 KB]' : text,
    };
  } catch (err) {
    return { success: false, message: err.name === 'AbortError' ? 'Request timed out (20 seconds)' : err.message };
  } finally { clearTimeout(timer); }
}


/* ---------------- Cloudflare resource overview ---------------- */
export async function getZones(token) {
  try {
    const data = await cfFetch(token, '/zones?per_page=50');
    return { success: true, data: data.result || [] };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function getDnsRecords(token, zoneId) {
  try {
    const data = await cfFetch(token, `/zones/${encodeURIComponent(zoneId)}/dns_records?per_page=100`);
    return { success: true, data: data.result || [] };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function createDnsRecord(token, zoneId, record) {
  try {
    const data = await cfFetch(token, `/zones/${encodeURIComponent(zoneId)}/dns_records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record)
    });
    return { success: true, data: data.result };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function deleteDnsRecord(token, zoneId, recordId) {
  try {
    await cfFetch(token, `/zones/${encodeURIComponent(zoneId)}/dns_records/${encodeURIComponent(recordId)}`, { method: 'DELETE' });
    return { success: true };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function getKVNamespaces(token, accountId) {
  try {
    const data = await cfFetch(token, `/accounts/${encodeURIComponent(accountId)}/storage/kv/namespaces`);
    return { success: true, data: data.result || [] };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function getD1Databases(token, accountId) {
  try {
    const data = await cfFetch(token, `/accounts/${encodeURIComponent(accountId)}/d1/database`);
    return { success: true, data: data.result || [] };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function getR2Buckets(token, accountId) {
  try {
    const data = await cfFetch(token, `/accounts/${encodeURIComponent(accountId)}/r2/buckets`);
    return { success: true, data: data.result?.buckets || [] };
  } catch (err) { return { success: false, message: err.message }; }
}


/* ---------------- Expanded Cloudflare modules ---------------- */
export async function getCloudflareAccounts(token) {
  try {
    const data = await cfFetch(token, '/accounts?per_page=50');
    return { success: true, data: data.result || [] };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function getWorkerSchedules(token, accountId, scriptName) {
  try {
    const data = await cfFetch(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(scriptName)}/schedules`);
    return { success: true, data: data.result?.schedules || [] };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function updateWorkerSchedules(token, accountId, scriptName, schedules) {
  try {
    const data = await cfFetch(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(scriptName)}/schedules`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ schedules })
    });
    return { success: true, data: data.result?.schedules || [] };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function getPagesProjects(token, accountId) {
  try {
    const data = await cfFetch(token, `/accounts/${encodeURIComponent(accountId)}/pages/projects?per_page=50`);
    return { success: true, data: data.result || [] };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function getQueues(token, accountId) {
  try {
    const data = await cfFetch(token, `/accounts/${encodeURIComponent(accountId)}/queues`);
    return { success: true, data: data.result || [] };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function getWorkflows(token, accountId) {
  try {
    const data = await cfFetch(token, `/accounts/${encodeURIComponent(accountId)}/workflows`);
    return { success: true, data: data.result || [] };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function getWorkerRoutes(token, zoneId) {
  try {
    const data = await cfFetch(token, `/zones/${encodeURIComponent(zoneId)}/workers/routes`);
    return { success: true, data: data.result || [] };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function createWorkerRoute(token, zoneId, pattern, script) {
  try {
    const data = await cfFetch(token, `/zones/${encodeURIComponent(zoneId)}/workers/routes`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pattern, script: script || undefined })
    });
    return { success: true, data: data.result };
  } catch (err) { return { success: false, message: err.message }; }
}

export async function deleteWorkerRoute(token, zoneId, routeId) {
  try {
    await cfFetch(token, `/zones/${encodeURIComponent(zoneId)}/workers/routes/${encodeURIComponent(routeId)}`, { method: 'DELETE' });
    return { success: true };
  } catch (err) { return { success: false, message: err.message }; }
}

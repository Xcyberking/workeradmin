'use server';

import JSZip from 'jszip';

const CF_API = 'https://api.cloudflare.com/client/v4';

async function cfRequest(token, endpoint, options = {}) {
  const response = await fetch(`${CF_API}${endpoint}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) },
    cache: 'no-store',
  });
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = raw; }
  if (!response.ok || (data && data.success === false)) {
    const message = data?.errors?.map(e => e.message).join('; ') || data?.message || `Cloudflare API error (${response.status})`;
    throw new Error(message);
  }
  return { data, raw, headers: response.headers };
}

function mimeFor(name) {
  const ext = name.toLowerCase().split('.').pop();
  return ({
    js: 'application/javascript+module', mjs: 'application/javascript+module',
    cjs: 'application/javascript+module', json: 'application/json',
    html: 'text/html', css: 'text/css', txt: 'text/plain',
  })[ext] || 'text/plain';
}

function safePath(name) {
  const normalized = String(name || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.split('/').some(part => !part || part === '.' || part === '..')) return false;
  if (normalized.startsWith('.git/') || normalized.startsWith('node_modules/') || normalized.startsWith('.wrangler/')) return false;
  if (/(^|\/)\.env([^/]*$)/i.test(normalized)) return false;
  return true;
}

async function readWorkerBundle(token, accountId, workerName) {
  const { raw, headers } = await cfRequest(token, `/accounts/${accountId}/workers/scripts/${encodeURIComponent(workerName)}`, {
    headers: { Accept: 'multipart/mixed, application/javascript, text/plain' },
  });
  const contentType = headers.get('content-type') || '';
  const boundary = contentType.match(/boundary="?([^";]+)"?/i)?.[1];
  const modules = [];
  let metadata = {};
  if (boundary && raw.includes(`--${boundary}`)) {
    const parts = raw.split(`--${boundary}`);
    for (const part of parts) {
      const splitAt = part.indexOf('\r\n\r\n');
      const altSplit = part.indexOf('\n\n');
      const at = splitAt >= 0 ? splitAt : altSplit;
      if (at < 0) continue;
      const headerText = part.slice(0, at);
      let body = part.slice(at + (splitAt >= 0 ? 4 : 2)).replace(/\r?\n--?\s*$/, '');
      const name = headerText.match(/name="([^"]+)"/i)?.[1] || headerText.match(/filename="([^"]+)"/i)?.[1];
      if (!name) continue;
      if (name === 'metadata') {
        try { metadata = JSON.parse(body.trim()); } catch {}
      } else {
        modules.push({ name, content: body, contentType: headerText.match(/content-type:\s*([^\r\n]+)/i)?.[1]?.trim() || mimeFor(name) });
      }
    }
  }
  if (!modules.length && raw) {
    const filename = metadata.main_module || 'worker.js';
    modules.push({ name: filename, content: raw, contentType: contentType.split(';')[0] || mimeFor(filename) });
  }
  return { modules, metadata };
}

async function uploadBundle(token, accountId, workerName, modules, metadata = {}) {
  const mainModule = metadata.main_module || modules[0]?.name;
  if (!mainModule || !modules.some(m => m.name === mainModule)) throw new Error('Main module file missing from project.');
  const form = new FormData();
  const nextMetadata = {
    ...metadata,
    main_module: mainModule,
    compatibility_date: metadata.compatibility_date || '2026-12-21',
    keep_bindings: ['secret_text'],
  };
  form.append('metadata', new Blob([JSON.stringify(nextMetadata)], { type: 'application/json' }), 'metadata.json');
  for (const file of modules) {
    form.append(file.name, new Blob([file.content], { type: file.contentType || mimeFor(file.name) }), file.name);
  }
  await cfRequest(token, `/accounts/${accountId}/workers/scripts/${encodeURIComponent(workerName)}`, { method: 'PUT', body: form });
}

export async function uploadWorkerZip(token, accountId, workerName, zipBase64) {
  try {
    if (!token || !accountId || !workerName || !zipBase64) throw new Error('Worker, account, token और ZIP जरूरी हैं।');
    if (zipBase64.length > 12 * 1024 * 1024) throw new Error('ZIP बहुत बड़ी है। 9 MB से छोटी ZIP try करें।');
    const zip = await JSZip.loadAsync(Buffer.from(zipBase64, 'base64'));
    const files = Object.values(zip.files).filter(f => !f.dir && safePath(f.name));
    if (!files.length) throw new Error('ZIP में supported project files नहीं मिलीं।');
    if (files.length > 80) throw new Error('एक ZIP में अधिकतम 80 files upload कर सकते हैं।');
    const toml = files.find(f => f.name === 'wrangler.toml' || f.name === 'wrangler.json' || f.name === 'wrangler.jsonc');
    let configuredMain = '';
    if (toml && toml.name.endsWith('.toml')) {
      const text = await toml.async('string');
      configuredMain = text.match(/^\s*main\s*=\s*["']([^"']+)["']/m)?.[1] || '';
    } else if (toml) {
      const text = await toml.async('string');
      try { configuredMain = JSON.parse(text).main || ''; } catch {}
    }
    const modules = [];
    for (const file of files) {
      if (!/\.(m?js|cjs|json|html|css|txt)$/i.test(file.name)) continue;
      modules.push({ name: file.name, content: await file.async('nodebuffer'), contentType: mimeFor(file.name) });
    }
    if (!modules.length) throw new Error('ZIP में JavaScript modules नहीं मिले। TypeScript को पहले build करके JavaScript ZIP करें।');
    const preferred = [configuredMain, 'src/index.js', 'index.js', 'worker.js', 'index.mjs', 'src/index.mjs'].filter(Boolean);
    const main = preferred.find(p => modules.some(m => m.name === p)) || modules[0].name;
    const existing = await readWorkerBundle(token, accountId, workerName).catch(() => ({ metadata: {} }));
    await uploadBundle(token, accountId, workerName, modules, { ...existing.metadata, main_module: main });
    return { success: true, message: `ZIP upload और deploy हो गया। ${modules.length} files uploaded; entry: ${main}`, files: modules.map(m => m.name) };
  } catch (error) { return { success: false, message: error.message }; }
}

export async function getWorkerFiles(token, accountId, workerName) {
  try {
    const bundle = await readWorkerBundle(token, accountId, workerName);
    return { success: true, files: bundle.modules.map(m => ({ ...m, content: Buffer.isBuffer(m.content) ? m.content.toString('utf8') : m.content })), mainModule: bundle.metadata.main_module || bundle.modules[0]?.name || '' };
  } catch (error) { return { success: false, message: error.message }; }
}

export async function saveWorkerFile(token, accountId, workerName, fileName, content) {
  try {
    if (!safePath(fileName)) throw new Error('Invalid file path.');
    const bundle = await readWorkerBundle(token, accountId, workerName);
    const target = bundle.modules.find(m => m.name === fileName);
    if (!target) throw new Error('File नहीं मिली।');
    if (/\.(wasm|bin)$/i.test(fileName)) throw new Error('Binary file को text editor से edit नहीं कर सकते।');
    target.content = content;
    await uploadBundle(token, accountId, workerName, bundle.modules, bundle.metadata);
    return { success: true, message: 'File save और deploy हो गई।' };
  } catch (error) { return { success: false, message: error.message }; }
}

export async function addWorkerFile(token, accountId, workerName, fileName, content) {
  try {
    if (!safePath(fileName) || !/\.(js|mjs|json|html|css|txt)$/i.test(fileName)) throw new Error('Valid file path और supported extension डालें।');
    const bundle = await readWorkerBundle(token, accountId, workerName);
    if (bundle.modules.some(m => m.name === fileName)) throw new Error('इस नाम की file पहले से मौजूद है।');
    bundle.modules.push({ name: fileName, content, contentType: mimeFor(fileName) });
    await uploadBundle(token, accountId, workerName, bundle.modules, bundle.metadata);
    return { success: true, message: 'नई file add और deploy हो गई।' };
  } catch (error) { return { success: false, message: error.message }; }
}

export async function deleteWorkerFile(token, accountId, workerName, fileName) {
  try {
    const bundle = await readWorkerBundle(token, accountId, workerName);
    if (bundle.metadata.main_module === fileName) throw new Error('Main entry file delete नहीं कर सकते। पहले दूसरी main file चुनें।');
    const next = bundle.modules.filter(m => m.name !== fileName);
    if (next.length === bundle.modules.length) throw new Error('File नहीं मिली।');
    await uploadBundle(token, accountId, workerName, next, bundle.metadata);
    return { success: true, message: 'File delete और deploy हो गई।' };
  } catch (error) { return { success: false, message: error.message }; }
}

export async function getWorkerBindings(token, accountId, workerName) {
  try {
    const { data } = await cfRequest(token, `/accounts/${accountId}/workers/scripts/${encodeURIComponent(workerName)}/settings`);
    const bindings = data.result?.settings?.bindings || data.result?.bindings || [];
    return {
      success: true,
      vars: bindings.filter(b => b.type === 'plain_text').map(b => ({ name: b.name, value: b.text || '' })),
      otherBindings: bindings.filter(b => b.type !== 'plain_text' && b.type !== 'secret_text'),
    };
  } catch (error) { return { success: false, message: error.message }; }
}

export async function saveWorkerVar(token, accountId, workerName, name, value) {
  try {
    if (!/^[A-Z_][A-Z0-9_]*$/.test(name)) throw new Error('Variable name uppercase letters, numbers और underscore में रखें।');
    const { data } = await cfRequest(token, `/accounts/${accountId}/workers/scripts/${encodeURIComponent(workerName)}/settings`);
    const current = data.result?.settings || data.result || {};
    const bindings = (current.bindings || []).filter(b => b.name !== name);
    bindings.push({ type: 'plain_text', name, text: value });
    const form = new FormData();
    form.append('settings', new Blob([JSON.stringify({ bindings })], { type: 'application/json' }), 'settings.json');
    await cfRequest(token, `/accounts/${accountId}/workers/scripts/${encodeURIComponent(workerName)}/settings`, {
      method: 'PATCH', body: form,
    });
    return { success: true, message: 'Environment variable save हो गया।' };
  } catch (error) { return { success: false, message: error.message }; }
}

export async function deleteWorkerVar(token, accountId, workerName, name) {
  try {
    const { data } = await cfRequest(token, `/accounts/${accountId}/workers/scripts/${encodeURIComponent(workerName)}/settings`);
    const current = data.result?.settings || data.result || {};
    const bindings = (current.bindings || []).filter(b => !(b.type === 'plain_text' && b.name === name));
    const form = new FormData();
    form.append('settings', new Blob([JSON.stringify({ bindings })], { type: 'application/json' }), 'settings.json');
    await cfRequest(token, `/accounts/${accountId}/workers/scripts/${encodeURIComponent(workerName)}/settings`, {
      method: 'PATCH', body: form,
    });
    return { success: true, message: 'Variable delete हो गया।' };
  } catch (error) { return { success: false, message: error.message }; }
}

export async function listWorkerSecrets(token, accountId, workerName) {
  try {
    const { data } = await cfRequest(token, `/accounts/${accountId}/workers/scripts/${encodeURIComponent(workerName)}/secrets`);
    return { success: true, secrets: data.result || [] };
  } catch (error) { return { success: false, message: error.message }; }
}

export async function saveWorkerSecret(token, accountId, workerName, name, value) {
  try {
    if (!/^[A-Z_][A-Z0-9_]*$/.test(name) || !value) throw new Error('Secret name और value जरूरी हैं।');
    await cfRequest(token, `/accounts/${accountId}/workers/scripts/${encodeURIComponent(workerName)}/secrets`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, text: value, type: 'secret_text' }),
    });
    return { success: true, message: 'Secret save हो गया। Cloudflare secret की value वापस नहीं दिखाता।' };
  } catch (error) { return { success: false, message: error.message }; }
}

export async function deleteWorkerSecret(token, accountId, workerName, name) {
  try {
    await cfRequest(token, `/accounts/${accountId}/workers/scripts/${encodeURIComponent(workerName)}/secrets/${encodeURIComponent(name)}`, { method: 'DELETE' });
    return { success: true, message: 'Secret delete हो गया।' };
  } catch (error) { return { success: false, message: error.message }; }
}

export async function getWorkerDeployments(token, accountId, workerName) {
  try {
    const { data } = await cfRequest(token, `/accounts/${accountId}/workers/scripts/${encodeURIComponent(workerName)}/deployments`);
    return { success: true, deployments: data.result || [] };
  } catch (error) { return { success: false, message: error.message }; }
}

export async function rollbackWorker(token, accountId, workerName, versionId) {
  try {
    await cfRequest(token, `/accounts/${accountId}/workers/scripts/${encodeURIComponent(workerName)}/deployments`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ strategy: 'percentage', versions: [{ version_id: versionId, percentage: 100 }] }),
    });
    return { success: true, message: 'Selected version पर rollback deploy हो गया।' };
  } catch (error) { return { success: false, message: error.message }; }
}

export async function createWorkerProjectFromZip(token, accountId, workerName, zipBase64) {
  try {
    if (!token || !accountId || !/^[a-z0-9-]{1, workers ? 63 : 63}$/.test(workerName)) {
      if (!/^[a-z0-9-]{1,63}$/.test(workerName || '')) throw new Error('Worker name: lowercase letters, numbers और hyphen (max 63) रखें।');
    }
    if (!/^[a-z0-9-]{1,63}$/.test(workerName || '')) throw new Error('Worker name सही नहीं है।');
    if (zipBase64.length > 12 * 1024 * 1024) throw new Error('ZIP 9 MB से छोटी रखें।');
    const zip = await JSZip.loadAsync(Buffer.from(zipBase64, 'base64'));
    const files = Object.values(zip.files).filter(f => !f.dir && safePath(f.name));
    if (!files.length || files.length > 80) throw new Error('ZIP में 1 से 80 तक supported files रखें।');
    const config = files.find(f => ['wrangler.toml', 'wrangler.json', 'wrangler.jsonc'].includes(f.name));
    let configuredMain = '';
    if (config) {
      const source = await config.async('string');
      if (config.name.endsWith('.toml')) configuredMain = source.match(/^\\s*main\\s*=\\s*["']([^"']+)["']/m)?.[1] || '';
      else { try { configuredMain = JSON.parse(source).main || ''; } catch {} }
    }
    const modules = [];
    for (const file of files) if (/\\.(m?js|cjs|json|html|css|txt)$/i.test(file.name)) {
      modules.push({ name: file.name, content: await file.async('nodebuffer'), contentType: mimeFor(file.name) });
    }
    if (!modules.length) throw new Error('ZIP में JavaScript modules नहीं मिले। TypeScript को पहले build करें।');
    const main = [configuredMain, 'src/index.js', 'index.js', 'worker.js', 'index.mjs'].find(p => p && modules.some(m => m.name === p)) || modules[0].name;
    await uploadBundle(token, accountId, workerName, modules, { main_module: main, compatibility_date: '2026-12-21' });
    try {
      await cfRequest(token, `/accounts/${accountId}/workers/scripts/${encodeURIComponent(workerName)}/subdomain`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: true }),
      });
    } catch {}
    return { success: true, message: `Project ${workerName} create और deploy हो गया। ${modules.length} files upload हुईं।` };
  } catch (error) { return { success: false, message: error.message }; }
}

export async function listPagesProjects(token, accountId) {
  try {
    const { data } = await cfRequest(token, `/accounts/${accountId}/pages/projects`);
    return { success: true, projects: data.result || [] };
  } catch (error) { return { success: false, message: error.message }; }
}

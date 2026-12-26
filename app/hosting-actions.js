'use server';

import {
  cfRequest,
  safePath,
  mimeFor,
  readWorkerBundle,
  uploadBundle,
  ensureWorkerRoute,
  isValidWorkerName,
  extractModulesFromZip,
  BINARY_EXT_RE,
  MODULE_EXT_RE,
  DEFAULT_COMPAT_DATE,
} from './lib/cf-utils';

export async function uploadWorkerZip(token, accountId, workerName, zipBase64) {
  try {
    if (!token || !accountId || !workerName || !zipBase64) {
      throw new Error('Worker, Account ID, API Token, and ZIP file are required.');
    }
    const { modules, mainModule } = await extractModulesFromZip(zipBase64);
    const existing = await readWorkerBundle(token, accountId, workerName).catch(() => ({ metadata: {} }));
    await uploadBundle(token, accountId, workerName, modules, {
      ...existing.metadata,
      main_module: mainModule,
    }, { preserveBindings: true });

    const route = await ensureWorkerRoute(token, accountId, workerName);
    if (!route.enabled) {
      return {
        success: true,
        warning: true,
        routeEnabled: false,
        url: route.url,
        message: `Deployed ${modules.length} file(s) to "${workerName}" (entry: ${mainModule}), BUT route is disabled: ${route.error}`,
        files: modules.map(m => m.name),
        mainModule,
      };
    }

    return {
      success: true,
      routeEnabled: true,
      url: route.url,
      message: `Deployed ${modules.length} file${modules.length === 1 ? '' : 's'} to "${workerName}" (entry: ${mainModule}) & route live!`,
      files: modules.map(m => m.name),
      mainModule,
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

export async function createWorkerProjectFromZip(token, accountId, workerName, zipBase64) {
  try {
    const cleanName = String(workerName || '').trim().toLowerCase();
    if (!token || !accountId) throw new Error('Cloudflare API Token and Account ID are required.');
    if (!isValidWorkerName(cleanName)) {
      throw new Error('Project name must start/end with a letter or number and use lowercase letters, numbers, and hyphens (max 63 chars).');
    }

    // Never silently overwrite an existing Worker
    const { data: listData } = await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts`);
    const existing = Array.isArray(listData?.result) ? listData.result : [];
    if (existing.some(w => w.id === cleanName)) {
      throw new Error(`Worker "${cleanName}" already exists. Use Update ZIP to replace it or pick a new name.`);
    }

    const { modules, mainModule } = await extractModulesFromZip(zipBase64);
    await uploadBundle(token, accountId, cleanName, modules, {
      main_module: mainModule,
      compatibility_date: DEFAULT_COMPAT_DATE,
    }, { preserveBindings: false });

    const route = await ensureWorkerRoute(token, accountId, cleanName);
    if (!route.enabled) {
      return {
        success: true,
        warning: true,
        routeEnabled: false,
        url: route.url,
        message: `Project "${cleanName}" created (${modules.length} files, entry: ${mainModule}), BUT route could not be enabled: ${route.error}`,
        workerName: cleanName,
        mainModule,
      };
    }

    return {
      success: true,
      routeEnabled: true,
      url: route.url,
      message: `Project "${cleanName}" created & deployed (${modules.length} files, entry: ${mainModule}) — route enabled!`,
      workerName: cleanName,
      mainModule,
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

export async function getWorkerFiles(token, accountId, workerName) {
  try {
    const bundle = await readWorkerBundle(token, accountId, workerName);
    return {
      success: true,
      files: bundle.modules.map(m => ({
        name: m.name,
        contentType: m.contentType,
        size: m.size ?? (Buffer.isBuffer(m.content) ? m.content.length : Buffer.byteLength(String(m.content || ''), 'utf8')),
        isBinary: Boolean(m.isBinary || BINARY_EXT_RE.test(m.name)),
        content: m.isBinary || BINARY_EXT_RE.test(m.name)
          ? ''
          : (Buffer.isBuffer(m.content) ? m.content.toString('utf8') : String(m.content || '')),
      })),
      mainModule: bundle.metadata?.main_module || bundle.modules[0]?.name || '',
      compatibilityDate: bundle.metadata?.compatibility_date || '',
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

export async function saveWorkerFile(token, accountId, workerName, fileName, content) {
  try {
    if (!safePath(fileName)) throw new Error('Invalid file path.');
    if (BINARY_EXT_RE.test(fileName)) throw new Error('Binary modules cannot be edited in the text editor.');
    const bundle = await readWorkerBundle(token, accountId, workerName);
    const target = bundle.modules.find(m => m.name === fileName);
    if (!target) throw new Error('File not found in this Worker bundle.');
    target.content = content;
    await uploadBundle(token, accountId, workerName, bundle.modules, bundle.metadata, { preserveBindings: true });
    return { success: true, message: `Saved and deployed "${fileName}".` };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

export async function addWorkerFile(token, accountId, workerName, fileName, content) {
  try {
    const cleanPath = String(fileName || '').replace(/\\/g, '/').replace(/^\/+/, '').trim();
    if (!safePath(cleanPath) || !MODULE_EXT_RE.test(cleanPath) || BINARY_EXT_RE.test(cleanPath)) {
      throw new Error('Provide a valid relative path with extension: .js, .mjs, .cjs, .json, .html, .css, or .txt.');
    }
    const bundle = await readWorkerBundle(token, accountId, workerName);
    if (bundle.modules.some(m => m.name === cleanPath)) {
      throw new Error(`A file named "${cleanPath}" already exists.`);
    }
    bundle.modules.push({ name: cleanPath, content, contentType: mimeFor(cleanPath) });
    await uploadBundle(token, accountId, workerName, bundle.modules, bundle.metadata, { preserveBindings: true });
    return { success: true, message: `Added and deployed "${cleanPath}".` };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

export async function deleteWorkerFile(token, accountId, workerName, fileName) {
  try {
    const bundle = await readWorkerBundle(token, accountId, workerName);
    const mainModule = bundle.metadata?.main_module || bundle.modules[0]?.name;
    if (mainModule === fileName) {
      throw new Error('Cannot delete the main entry module.');
    }
    const next = bundle.modules.filter(m => m.name !== fileName);
    if (next.length === bundle.modules.length) throw new Error('File not found.');
    await uploadBundle(token, accountId, workerName, next, bundle.metadata, { preserveBindings: true });
    return { success: true, message: `Deleted "${fileName}" and redeployed.` };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

export async function getWorkerBindings(token, accountId, workerName) {
  try {
    const { data } = await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}/settings`);
    const bindings = data?.result?.settings?.bindings || data?.result?.bindings || [];
    return {
      success: true,
      vars: bindings.filter(b => b.type === 'plain_text').map(b => ({ name: b.name, value: b.text || '' })),
      otherBindings: bindings.filter(b => b.type !== 'plain_text' && b.type !== 'secret_text'),
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

export async function saveWorkerVarsBatch(token, accountId, workerName, rows) {
  try {
    const cleanRows = (Array.isArray(rows) ? rows : [])
      .map(r => ({ name: String(r?.name || '').trim().toUpperCase(), value: String(r?.value ?? '') }))
      .filter(r => r.name);

    if (!cleanRows.length) throw new Error('Enter at least one variable name.');
    for (const r of cleanRows) {
      if (!/^[A-Z_][A-Z0-9_]*$/.test(r.name)) {
        throw new Error(`Invalid variable name "${r.name}". Use A–Z, 0–9, and underscores.`);
      }
    }

    const { data } = await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}/settings`);
    const current = data?.result?.settings || data?.result || {};
    const namesToReplace = new Set(cleanRows.map(r => r.name));
    const bindings = (current.bindings || []).filter(b => !namesToReplace.has(b.name));
    for (const r of cleanRows) {
      bindings.push({ type: 'plain_text', name: r.name, text: r.value });
    }

    const form = new FormData();
    form.append('settings', new Blob([JSON.stringify({ bindings })], { type: 'application/json' }), 'settings.json');
    await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}/settings`, {
      method: 'PATCH',
      body: form,
    });

    return {
      success: true,
      message: `Saved ${cleanRows.length} environment variable${cleanRows.length === 1 ? '' : 's'} in one update.`,
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

export async function saveWorkerVar(token, accountId, workerName, name, value) {
  return saveWorkerVarsBatch(token, accountId, workerName, [{ name, value }]);
}

export async function deleteWorkerVar(token, accountId, workerName, name) {
  try {
    const { data } = await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}/settings`);
    const current = data?.result?.settings || data?.result || {};
    const bindings = (current.bindings || []).filter(b => !(b.type === 'plain_text' && b.name === name));
    const form = new FormData();
    form.append('settings', new Blob([JSON.stringify({ bindings })], { type: 'application/json' }), 'settings.json');
    await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}/settings`, {
      method: 'PATCH',
      body: form,
    });
    return { success: true, message: `Deleted variable "${name}".` };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

export async function listWorkerSecrets(token, accountId, workerName) {
  try {
    const { data } = await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}/secrets`);
    return { success: true, secrets: Array.isArray(data?.result) ? data.result : [] };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

export async function saveWorkerSecret(token, accountId, workerName, name, value) {
  try {
    const cleanName = String(name || '').trim().toUpperCase();
    if (!/^[A-Z_][A-Z0-9_]*$/.test(cleanName)) {
      throw new Error('Secret name must use uppercase letters, numbers, and underscores.');
    }
    if (!value) throw new Error('Secret value cannot be empty.');

    await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}/secrets`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: cleanName, text: value, type: 'secret_text' }),
    });
    return { success: true, message: `Secret "${cleanName}" saved securely.` };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

export async function deleteWorkerSecret(token, accountId, workerName, name) {
  try {
    await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}/secrets/${encodeURIComponent(name)}`, {
      method: 'DELETE',
    });
    return { success: true, message: `Deleted secret "${name}".` };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

export async function getWorkerDeployments(token, accountId, workerName) {
  try {
    const { data } = await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}/deployments`);
    const list = Array.isArray(data?.result)
      ? data.result
      : Array.isArray(data?.result?.deployments)
        ? data.result.deployments
        : [];
    return { success: true, deployments: list };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

export async function rollbackWorker(token, accountId, workerName, versionId) {
  try {
    if (!versionId) throw new Error('Version ID is required for rollback.');
    await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}/deployments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ strategy: 'percentage', versions: [{ version_id: versionId, percentage: 100 }] }),
    });
    return { success: true, message: `Traffic rolled back to version ${versionId.slice(0, 8)}… (100%).` };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

export async function listPagesProjects(token, accountId) {
  try {
    const { data } = await cfRequest(token, `/accounts/${encodeURIComponent(accountId)}/pages/projects`);
    return { success: true, projects: Array.isArray(data?.result) ? data.result : [] };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

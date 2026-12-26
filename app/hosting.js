'use client';

import { useEffect, useMemo, useState } from 'react';
import Icon from './components/Icons';
import { CodeEditor, ConfirmModal, DiagnoseModal } from './components/UiPrimitives';
import { enableWorkerRoute, diagnoseWorker } from './actions';
import {
  uploadWorkerZip,
  createWorkerProjectFromZip,
  listPagesProjects,
  getWorkerFiles,
  saveWorkerFile,
  addWorkerFile,
  deleteWorkerFile,
  getWorkerBindings,
  saveWorkerVarsBatch,
  deleteWorkerVar,
  listWorkerSecrets,
  saveWorkerSecret,
  deleteWorkerSecret,
  getWorkerDeployments,
  rollbackWorker,
} from './hosting-actions';

const TABS = [
  { id: 'projects', label: 'Projects', icon: 'layers' },
  { id: 'create', label: 'New ZIP', icon: 'plus' },
  { id: 'zip', label: 'Update ZIP', icon: 'upload' },
  { id: 'files', label: 'Files', icon: 'folder' },
  { id: 'env', label: 'ENV & Secrets', icon: 'key' },
  { id: 'deploy', label: 'Deployments', icon: 'clock' },
];

const fmtBytes = (n) => (!n ? '0 B' : n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / (1024 * 1024)).toFixed(2)} MB`);

function encodeBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function fmtDate(raw) {
  if (!raw) return 'Unknown date';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function HostingPanel({
  token,
  accountId,
  workers = [],
  initialWorker = '',
  onNotify = () => {},
  onRefresh = async () => {},
  onCopy = () => {},
}) {
  const [worker, setWorker] = useState(initialWorker || workers[0]?.id || '');
  const [tab, setTab] = useState(workers.length ? 'projects' : 'create');
  const [busy, setBusy] = useState(false);

  // Files state
  const [files, setFiles] = useState([]);
  const [fileQuery, setFileQuery] = useState('');
  const [mainModule, setMainModule] = useState('');
  const [compatDate, setCompatDate] = useState('');
  const [selectedFile, setSelectedFile] = useState('');
  const [fileCode, setFileCode] = useState('');
  const [fileOriginal, setFileOriginal] = useState('');
  const [newFileName, setNewFileName] = useState('');
  const [newFileCode, setNewFileCode] = useState('export default {\n  async fetch(request, env) {\n    return new Response("Hello from module");\n  }\n};\n');

  // ENV & Secrets state
  const [vars, setVars] = useState([]);
  const [secrets, setSecrets] = useState([]);
  const [revealVars, setRevealVars] = useState(false);
  const [envRows, setEnvRows] = useState([{ id: 1, name: '', value: '' }]);
  const [nextEnvId, setNextEnvId] = useState(2);
  const [secretName, setSecretName] = useState('');
  const [secretValue, setSecretValue] = useState('');

  // Projects & ZIP state
  const [projectName, setProjectName] = useState('');
  const [projectZip, setProjectZip] = useState(null);
  const [updateZip, setUpdateZip] = useState(null);
  const [dragActive, setDragActive] = useState('');
  const [pagesProjects, setPagesProjects] = useState([]);
  const [pagesLoaded, setPagesLoaded] = useState(false);

  // Deployments & Feedback
  const [deployments, setDeployments] = useState([]);
  const [banner, setBanner] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  const [diagData, setDiagData] = useState(null);
  const [diagBusy, setDiagBusy] = useState(false);

  useEffect(() => {
    if (initialWorker && workers.some(w => w.id === initialWorker)) {
      setWorker(initialWorker);
      setTab('files');
    } else if (!worker && workers[0]?.id) {
      setWorker(workers[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialWorker, workers.length]);

  const notify = (type, text) => {
    setBanner({ type, text });
    onNotify(type, text);
  };

  async function loadFiles(target = worker) {
    if (!target) return;
    setBusy(true);
    try {
      const r = await getWorkerFiles(token, accountId, target);
      if (!r.success) return notify('error', r.message);
      setFiles(r.files || []);
      setMainModule(r.mainModule || '');
      setCompatDate(r.compatibilityDate || '');
      if (r.files?.length) {
        const current = r.files.find(f => f.name === selectedFile)
          || r.files.find(f => f.name === r.mainModule)
          || r.files[0];
        setSelectedFile(current.name);
        setFileCode(current.content || '');
        setFileOriginal(current.content || '');
      } else {
        setSelectedFile('');
        setFileCode('');
        setFileOriginal('');
      }
    } finally {
      setBusy(false);
    }
  }

  async function loadEnv(target = worker) {
    if (!target) return;
    setBusy(true);
    try {
      const [b, s] = await Promise.all([
        getWorkerBindings(token, accountId, target),
        listWorkerSecrets(token, accountId, target),
      ]);
      if (b.success) setVars(b.vars || []);
      else notify('error', b.message);
      if (s.success) setSecrets(s.secrets || []);
      else notify('error', s.message);
    } finally {
      setBusy(false);
    }
  }

  async function loadProjects() {
    const r = await listPagesProjects(token, accountId);
    setPagesLoaded(true);
    if (r.success) setPagesProjects(r.projects || []);
  }

  async function loadDeployments(target = worker) {
    if (!target) return;
    setBusy(true);
    try {
      const r = await getWorkerDeployments(token, accountId, target);
      if (r.success) setDeployments(r.deployments || []);
      else notify('error', r.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (tab === 'projects' && !pagesLoaded) loadProjects();
    if (!worker) return;
    if (tab === 'files') loadFiles(worker);
    if (tab === 'env') loadEnv(worker);
    if (tab === 'deploy') loadDeployments(worker);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worker, tab]);

  const activeFileObj = useMemo(() => files.find(f => f.name === selectedFile), [files, selectedFile]);
  const filteredFiles = useMemo(() => {
    const q = fileQuery.trim().toLowerCase();
    return q ? files.filter(f => f.name.toLowerCase().includes(q)) : files;
  }, [files, fileQuery]);

  async function runAction(fn, afterTab = tab) {
    setBusy(true);
    try {
      const r = await fn();
      if (!r.success) notify('error', r.message || 'Operation failed');
      else {
        notify(r.warning ? 'warning' : 'success', r.message || 'Done');
        if (afterTab === 'files') await loadFiles(worker);
        if (afterTab === 'env') await loadEnv(worker);
        if (afterTab === 'deploy') await loadDeployments(worker);
      }
      return r;
    } catch (err) {
      notify('error', err.message);
      return { success: false };
    } finally {
      setBusy(false);
    }
  }

  async function handleEnableRoute(target = worker) {
    if (!target) return;
    setBusy(true);
    try {
      const r = await enableWorkerRoute(token, accountId, target);
      notify(r.success ? 'success' : 'error', r.message);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDiagnose(target = worker) {
    if (!target) return;
    setDiagBusy(true);
    setDiagData(null);
    try {
      const r = await diagnoseWorker(token, accountId, target);
      setDiagData(r);
    } finally {
      setDiagBusy(false);
    }
  }

  function validateZipFile(file) {
    if (!file) return null;
    if (!file.name.toLowerCase().endsWith('.zip')) {
      notify('error', 'Please select a valid .zip archive.');
      return null;
    }
    if (file.size > 9 * 1024 * 1024) {
      notify('error', 'ZIP file must be 9 MB or smaller.');
      return null;
    }
    return file;
  }

  async function deployNewProject() {
    const clean = projectName.trim().toLowerCase();
    if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(clean)) {
      return notify('error', 'Project name must start/end with a letter or number and use lowercase letters, numbers, and hyphens (max 63 chars).');
    }
    if (!projectZip) return notify('error', 'Choose a project ZIP file first.');
    setBusy(true);
    try {
      const base64 = encodeBase64(await projectZip.arrayBuffer());
      const r = await createWorkerProjectFromZip(token, accountId, clean, base64);
      if (r.success) {
        notify(r.warning ? 'warning' : 'success', r.message);
        setProjectName('');
        setProjectZip(null);
        await onRefresh();
        setWorker(clean);
        setTab('files');
      } else {
        notify('error', r.message);
      }
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusy(false);
    }
  }

  async function deployUpdateZip() {
    if (!worker) return notify('error', 'Select a Worker first.');
    if (!updateZip) return notify('error', 'Choose a ZIP archive to deploy.');
    setBusy(true);
    try {
      const base64 = encodeBase64(await updateZip.arrayBuffer());
      const r = await uploadWorkerZip(token, accountId, worker, base64);
      if (r.success) {
        notify(r.warning ? 'warning' : 'success', r.message);
        setUpdateZip(null);
        setTab('files');
      } else {
        notify('error', r.message);
      }
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusy(false);
    }
  }

  const chooseFile = (name) => {
    const f = files.find(x => x.name === name);
    setSelectedFile(name);
    setFileCode(f?.content || '');
    setFileOriginal(f?.content || '');
  };

  const requiresWorker = ['zip', 'files', 'env', 'deploy'].includes(tab);

  return (
    <section className="hosting-wrap">
      <div className="card hosting-hero">
        <div className="hosting-hero-top">
          <div>
            <span className="kicker">CLOUDFLARE CONTROL CENTER</span>
            <h2>Hosting Manager</h2>
            <p>Deploy ZIP bundles, edit multi-module code, batch-manage ENV variables, secrets, and rollbacks.</p>
          </div>
          <span className="live-pill"><i />Edge Ready</span>
        </div>

        <div className="hosting-selector-row">
          <div className="grow">
            <label className="field-label" htmlFor="hosting-worker-select">Active Worker</label>
            <select
              id="hosting-worker-select"
              className="input no-mb"
              value={worker}
              onChange={e => setWorker(e.target.value)}
            >
              <option value="">Select a Worker…</option>
              {workers.map(w => (
                <option key={w.id} value={w.id}>{w.id}</option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="btn ghost align-end"
            disabled={busy || !worker}
            onClick={() => handleEnableRoute(worker)}
            title="Enable workers.dev route for selected Worker"
          >
            <Icon n="zap" size={15} />Enable Route
          </button>
          <button
            type="button"
            className="btn ghost align-end"
            disabled={busy || !worker}
            onClick={() => handleDiagnose(worker)}
            title="Run full live diagnostics"
          >
            <Icon n="shield" size={15} />Diagnose
          </button>
          <button
            type="button"
            className="btn ghost align-end"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await onRefresh();
              await loadProjects();
              setBusy(false);
            }}
          >
            <Icon n="refresh" size={15} className={busy ? 'spin' : ''} />Refresh
          </button>
        </div>

        <div className="hosting-tabbar" role="tablist">
          {TABS.map(t => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`h-tab${tab === t.id ? ' active' : ''}`}
              onClick={() => { setTab(t.id); setBanner(null); }}
            >
              <Icon n={t.icon} size={14} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {banner && (
        <div className={`inline-banner ${banner.type}`}>
          <Icon n={banner.type === 'success' ? 'check' : banner.type === 'error' ? 'warning' : 'info'} size={15} />
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} aria-label="Dismiss"><Icon n="x" size={13} /></button>
        </div>
      )}

      {requiresWorker && !worker ? (
        <div className="card empty-state">
          <span className="empty-ico"><Icon n="server" size={26} /></span>
          <h3>{workers.length ? 'Select a Worker' : 'No Workers Yet'}</h3>
          <p>{workers.length ? 'Choose a Worker from the dropdown above to manage its files, ENV, or deployments.' : 'Create your first Worker from a ZIP archive right here.'}</p>
          <button type="button" className="btn sm" onClick={() => setTab('create')}>
            <Icon n="plus" size={15} />New ZIP Project
          </button>
        </div>
      ) : null}

      {/* ---------- ALL PROJECTS ---------- */}
      {tab === 'projects' && (
        <div className="card">
          <div className="panel-head">
            <div>
              <h3><span className="ico-pill"><Icon n="zap" size={15} /></span>Cloudflare Workers</h3>
              <p className="muted-sm">{workers.length} script{workers.length === 1 ? '' : 's'} in this account</p>
            </div>
            <button type="button" className="btn xs" onClick={() => setTab('create')}>
              <Icon n="plus" size={13} />New Project
            </button>
          </div>

          {workers.length === 0 ? (
            <div className="empty-sm">No Workers found in this account yet.</div>
          ) : (
            <div className="proj-grid">
              {workers.map(w => (
                <div className={`proj-item${worker === w.id ? ' selected' : ''}`} key={w.id}>
                  <div className="proj-info">
                    <span className="ico-pill"><Icon n="zap" size={14} /></span>
                    <div>
                      <b>{w.id}</b>
                      <small>{w.modified_on ? `Updated ${fmtDate(w.modified_on)}` : 'Cloudflare Worker'}</small>
                    </div>
                  </div>
                  <div className="proj-actions">
                    <button type="button" className="btn xs ghost" onClick={() => { setWorker(w.id); setTab('files'); }}>Files</button>
                    <button type="button" className="btn xs ghost" onClick={() => { setWorker(w.id); setTab('env'); }}>ENV</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="soft-divider" />

          <div className="panel-head">
            <div>
              <h3><span className="ico-pill"><Icon n="globe" size={15} /></span>Cloudflare Pages</h3>
              <p className="muted-sm">Read-only inventory (requires Pages: Read permission)</p>
            </div>
            <button type="button" className="btn xs ghost" onClick={loadProjects} disabled={busy}>
              <Icon n="refresh" size={13} />Reload
            </button>
          </div>

          {pagesProjects.length === 0 ? (
            <div className="empty-sm">
              {pagesLoaded ? 'No Pages projects found (or Pages: Read scope is not granted).' : 'Loading Pages projects…'}
            </div>
          ) : (
            <div className="proj-grid">
              {pagesProjects.map(p => (
                <div className="proj-item" key={p.name}>
                  <div className="proj-info">
                    <span className="ico-pill"><Icon n="globe" size={14} /></span>
                    <div>
                      <b>{p.name}</b>
                      <small>{p.subdomain || 'Pages project'} · {p.production_branch || 'default'}</small>
                    </div>
                  </div>
                  <span className="badge-soft">Pages</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---------- CREATE NEW PROJECT FROM ZIP ---------- */}
      {tab === 'create' && (
        <div className="card">
          <div className="panel-head">
            <div>
              <h3><span className="ico-pill"><Icon n="box" size={15} /></span>Create New Worker from ZIP</h3>
              <p className="muted-sm">Safely deploys a brand-new Worker without overwriting any existing script.</p>
            </div>
          </div>

          <label className="field-label" htmlFor="new-proj-name">Project / Worker Name</label>
          <input
            id="new-proj-name"
            className="input"
            placeholder="my-edge-api"
            value={projectName}
            onChange={e => setProjectName(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
            maxLength={63}
          />

          <label
            className={`dropzone${dragActive === 'create' ? ' drag' : ''}${projectZip ? ' has-file' : ''}`}
            onDragOver={e => { e.preventDefault(); setDragActive('create'); }}
            onDragLeave={() => setDragActive('')}
            onDrop={e => {
              e.preventDefault();
              setDragActive('');
              const f = validateZipFile(e.dataTransfer.files?.[0]);
              if (f) setProjectZip(f);
            }}
          >
            <input
              type="file"
              accept=".zip,application/zip"
              onChange={e => {
                const f = validateZipFile(e.target.files?.[0]);
                if (f) setProjectZip(f);
                e.target.value = '';
              }}
            />
            <span className="dz-icon"><Icon n={projectZip ? 'check' : 'upload'} size={22} /></span>
            <b>{projectZip ? projectZip.name : 'Drop your project .zip here or tap to browse'}</b>
            <small>{projectZip ? `${fmtBytes(projectZip.size)} · Ready to deploy` : 'Max 9 MB · Up to 80 files · Auto-strips root folder'}</small>
          </label>

          <div className="info-note">
            <Icon n="info" size={14} />
            <span>Supports <code>.js</code>, <code>.mjs</code>, <code>.cjs</code>, <code>.json</code>, <code>.html</code>, <code>.css</code>, <code>.txt</code>, <code>.wasm</code>, and <code>.bin</code>. Reads <code>wrangler.toml</code> / <code>wrangler.json(c)</code> main entry. Excludes <code>node_modules</code>, <code>.git</code>, and <code>.env</code>.</span>
          </div>

          <button type="button" className="btn block" disabled={busy || !projectName.trim() || !projectZip} onClick={deployNewProject}>
            <Icon n={busy ? 'refresh' : 'zap'} size={16} className={busy ? 'spin' : ''} />
            {busy ? 'Creating & Deploying…' : 'Create & Deploy Project'}
          </button>
        </div>
      )}

      {/* ---------- UPDATE EXISTING WORKER VIA ZIP ---------- */}
      {tab === 'zip' && worker && (
        <div className="card">
          <div className="panel-head">
            <div>
              <h3><span className="ico-pill"><Icon n="upload" size={15} /></span>Update Bundle for <code>{worker}</code></h3>
              <p className="muted-sm">Replaces code modules while keeping your plain ENV variables and secrets intact.</p>
            </div>
          </div>

          <label
            className={`dropzone${dragActive === 'update' ? ' drag' : ''}${updateZip ? ' has-file' : ''}`}
            onDragOver={e => { e.preventDefault(); setDragActive('update'); }}
            onDragLeave={() => setDragActive('')}
            onDrop={e => {
              e.preventDefault();
              setDragActive('');
              const f = validateZipFile(e.dataTransfer.files?.[0]);
              if (f) setUpdateZip(f);
            }}
          >
            <input
              type="file"
              accept=".zip,application/zip"
              onChange={e => {
                const f = validateZipFile(e.target.files?.[0]);
                if (f) setUpdateZip(f);
                e.target.value = '';
              }}
            />
            <span className="dz-icon"><Icon n={updateZip ? 'check' : 'upload'} size={22} /></span>
            <b>{updateZip ? updateZip.name : 'Drop updated .zip bundle or tap to select'}</b>
            <small>{updateZip ? `${fmtBytes(updateZip.size)} · Ready to replace bundle` : 'Max 9 MB · Preserves existing bindings & secrets'}</small>
          </label>

          <button type="button" className="btn block" disabled={busy || !updateZip} onClick={deployUpdateZip}>
            <Icon n={busy ? 'refresh' : 'zap'} size={16} className={busy ? 'spin' : ''} />
            {busy ? 'Uploading & Deploying…' : `Deploy Update to ${worker}`}
          </button>
        </div>
      )}

      {/* ---------- FILES IDE ---------- */}
      {tab === 'files' && worker && (
        <div className="card">
          <div className="panel-head">
            <div>
              <h3><span className="ico-pill"><Icon n="folder" size={15} /></span>Modules · <code>{worker}</code></h3>
              <p className="muted-sm">{files.length} file{files.length === 1 ? '' : 's'}{compatDate ? ` · compat ${compatDate}` : ''}</p>
            </div>
            <button type="button" className="btn xs ghost" onClick={() => loadFiles(worker)} disabled={busy}>
              <Icon n="refresh" size={13} className={busy ? 'spin' : ''} />Refresh
            </button>
          </div>

          {!files.length ? (
            <div className="empty-sm">No modules loaded yet. Upload a ZIP bundle or refresh.</div>
          ) : (
            <div className="files-layout">
              <div className="files-sidebar">
                <div className="search-mini">
                  <Icon n="search" size={13} />
                  <input value={fileQuery} onChange={e => setFileQuery(e.target.value)} placeholder="Filter files…" />
                </div>
                <div className="file-list">
                  {filteredFiles.map(f => (
                    <button
                      key={f.name}
                      type="button"
                      className={`file-item${selectedFile === f.name ? ' active' : ''}`}
                      onClick={() => chooseFile(f.name)}
                    >
                      <Icon n="file" size={14} />
                      <span className="file-name">{f.name}</span>
                      {f.name === mainModule && <em className="entry-tag">ENTRY</em>}
                      <small>{fmtBytes(f.size)}</small>
                    </button>
                  ))}
                </div>
                {selectedFile && selectedFile !== mainModule && (
                  <button
                    type="button"
                    className="btn xs danger-outline block"
                    disabled={busy}
                    onClick={() => setConfirmState({
                      title: 'Delete Module?',
                      message: `Delete "${selectedFile}" from ${worker} and redeploy immediately?`,
                      confirmLabel: 'Delete File',
                      danger: true,
                      onConfirm: async () => {
                        setConfirmState(null);
                        await runAction(() => deleteWorkerFile(token, accountId, worker, selectedFile), 'files');
                      },
                    })}
                  >
                    <Icon n="trash" size={13} />Delete {selectedFile}
                  </button>
                )}
              </div>

              <div className="files-editor">
                {activeFileObj?.isBinary ? (
                  <div className="empty-state">
                    <span className="empty-ico"><Icon n="box" size={24} /></span>
                    <h3>Binary Module</h3>
                    <p><code>{activeFileObj.name}</code> ({fmtBytes(activeFileObj.size)}) cannot be edited as text.</p>
                  </div>
                ) : selectedFile ? (
                  <CodeEditor
                    compact
                    fileName={selectedFile}
                    value={fileCode}
                    initialValue={fileOriginal}
                    onChange={setFileCode}
                    saving={busy}
                    onCopy={() => onCopy(fileCode, 'Module code copied!')}
                    onSave={() => runAction(() => saveWorkerFile(token, accountId, worker, selectedFile, fileCode), 'files')}
                  />
                ) : null}
              </div>
            </div>
          )}

          <details className="add-module-box">
            <summary><Icon n="plus" size={14} />Add New Module File</summary>
            <div className="add-module-body">
              <label className="field-label" htmlFor="new-mod-path">Relative Path</label>
              <input
                id="new-mod-path"
                className="input"
                placeholder="src/utils.js"
                value={newFileName}
                onChange={e => setNewFileName(e.target.value)}
              />
              <label className="field-label" htmlFor="new-mod-code">File Content</label>
              <textarea
                id="new-mod-code"
                className="code-area"
                value={newFileCode}
                onChange={e => setNewFileCode(e.target.value)}
                spellCheck={false}
              />
              <button
                type="button"
                className="btn sm"
                disabled={busy || !newFileName.trim()}
                onClick={async () => {
                  const r = await runAction(() => addWorkerFile(token, accountId, worker, newFileName.trim(), newFileCode), 'files');
                  if (r?.success) setNewFileName('');
                }}
              >
                <Icon n="plus" size={14} />Add &amp; Deploy Module
              </button>
            </div>
          </details>
        </div>
      )}

      {/* ---------- ENV & SECRETS ---------- */}
      {tab === 'env' && worker && (
        <div className="card">
          <div className="panel-head">
            <div>
              <h3><span className="ico-pill"><Icon n="terminal" size={15} /></span>Environment Variables</h3>
              <p className="muted-sm">Plain-text bindings readable in Worker code as <code>env.KEY</code></p>
            </div>
            <div className="row-btns">
              <button type="button" className="btn xs ghost" onClick={() => setRevealVars(v => !v)}>
                <Icon n={revealVars ? 'eyeOff' : 'eye'} size={13} />{revealVars ? 'Hide' : 'Reveal'}
              </button>
              <button type="button" className="btn xs ghost" onClick={() => loadEnv(worker)} disabled={busy}>
                <Icon n="refresh" size={13} />Refresh
              </button>
            </div>
          </div>

          <div className="env-list">
            {vars.length === 0 ? (
              <div className="empty-sm">No plain-text environment variables configured.</div>
            ) : vars.map(v => (
              <div className="env-row" key={v.name}>
                <div className="env-meta">
                  <b>{v.name}</b>
                  <code>{revealVars ? v.value : '••••••••••••'}</code>
                </div>
                <div className="env-btns">
                  <button type="button" className="btn xs ghost" onClick={() => onCopy(v.value, `${v.name} value copied!`)}>Copy</button>
                  <button type="button" className="btn xs ghost" onClick={() => { setEnvRows([{ id: 1, name: v.name, value: v.value }]); setNextEnvId(2); }}>Edit</button>
                  <button
                    type="button"
                    className="btn xs danger-outline"
                    disabled={busy}
                    onClick={() => setConfirmState({
                      title: 'Delete Variable?',
                      message: `Remove environment variable "${v.name}" from ${worker}?`,
                      confirmLabel: 'Delete',
                      danger: true,
                      onConfirm: async () => {
                        setConfirmState(null);
                        await runAction(() => deleteWorkerVar(token, accountId, worker, v.name), 'env');
                      },
                    })}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="sub-card">
            <div className="panel-head">
              <h4>Batch Add / Update Variables</h4>
              <button
                type="button"
                className="btn xs ghost"
                onClick={() => {
                  setEnvRows(rows => [...rows, { id: nextEnvId, name: '', value: '' }]);
                  setNextEnvId(id => id + 1);
                }}
              >
                <Icon n="plus" size={13} />Add Row
              </button>
            </div>
            {envRows.map((row, idx) => (
              <div className="draft-row" key={row.id}>
                <div className="draft-head">
                  <span>Variable #{idx + 1}</span>
                  {envRows.length > 1 && (
                    <button type="button" className="mini-btn" onClick={() => setEnvRows(rows => rows.filter(r => r.id !== row.id))}>Remove</button>
                  )}
                </div>
                <input
                  className="input no-mb"
                  placeholder="API_BASE_URL"
                  value={row.name}
                  onChange={e => setEnvRows(rows => rows.map(r => r.id === row.id ? { ...r, name: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_') } : r))}
                />
                <textarea
                  className="input no-mb draft-val"
                  placeholder="Value…"
                  value={row.value}
                  onChange={e => setEnvRows(rows => rows.map(r => r.id === row.id ? { ...r, value: e.target.value } : r))}
                />
              </div>
            ))}
            <button
              type="button"
              className="btn sm"
              disabled={busy || !envRows.some(r => r.name.trim())}
              onClick={async () => {
                const filled = envRows.filter(r => r.name.trim());
                const r = await runAction(() => saveWorkerVarsBatch(token, accountId, worker, filled), 'env');
                if (r?.success) {
                  setEnvRows([{ id: 1, name: '', value: '' }]);
                  setNextEnvId(2);
                }
              }}
            >
              <Icon n="save" size={14} />Save All Variables (Single Patch)
            </button>
          </div>

          <div className="soft-divider" />

          <div className="panel-head">
            <div>
              <h3><span className="ico-pill"><Icon n="key" size={15} /></span>Encrypted Secrets</h3>
              <p className="muted-sm">Cloudflare never returns secret values after saving. Enter a new value to rotate.</p>
            </div>
          </div>

          <div className="env-list">
            {secrets.length === 0 ? (
              <div className="empty-sm">No secrets configured on this Worker.</div>
            ) : secrets.map(s => (
              <div className="env-row" key={s.name}>
                <div className="env-meta">
                  <b>{s.name}</b>
                  <code>••••••••••••••••</code>
                </div>
                <div className="env-btns">
                  <button type="button" className="btn xs ghost" onClick={() => setSecretName(s.name)}>Rotate</button>
                  <button
                    type="button"
                    className="btn xs danger-outline"
                    disabled={busy}
                    onClick={() => setConfirmState({
                      title: 'Delete Secret?',
                      message: `Permanently remove secret "${s.name}" from ${worker}?`,
                      confirmLabel: 'Delete Secret',
                      danger: true,
                      onConfirm: async () => {
                        setConfirmState(null);
                        await runAction(() => deleteWorkerSecret(token, accountId, worker, s.name), 'env');
                      },
                    })}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="sub-card">
            <h4>Add / Rotate Secret</h4>
            <div className="secret-grid">
              <input
                className="input no-mb"
                placeholder="SECRET_NAME"
                value={secretName}
                onChange={e => setSecretName(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_'))}
              />
              <input
                className="input no-mb"
                type="password"
                autoComplete="new-password"
                placeholder="New encrypted secret value"
                value={secretValue}
                onChange={e => setSecretValue(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn sm"
              disabled={busy || !secretName.trim() || !secretValue}
              onClick={async () => {
                const r = await runAction(() => saveWorkerSecret(token, accountId, worker, secretName.trim(), secretValue), 'env');
                if (r?.success) { setSecretName(''); setSecretValue(''); }
              }}
            >
              <Icon n="lock" size={14} />Save Secret
            </button>
          </div>
        </div>
      )}

      {/* ---------- DEPLOYMENTS ---------- */}
      {tab === 'deploy' && worker && (
        <div className="card">
          <div className="panel-head">
            <div>
              <h3><span className="ico-pill"><Icon n="clock" size={15} /></span>Deployment History</h3>
              <p className="muted-sm">Inspect deployed versions and roll back 100% of traffic instantly.</p>
            </div>
            <button type="button" className="btn xs ghost" onClick={() => loadDeployments(worker)} disabled={busy}>
              <Icon n="refresh" size={13} className={busy ? 'spin' : ''} />Refresh
            </button>
          </div>

          {deployments.length === 0 ? (
            <div className="empty-sm">No deployment history returned for this Worker.</div>
          ) : (
            <div className="timeline">
              {deployments.map((d, i) => {
                const version = d.versions?.[0]?.version_id || d.version_id || '';
                const pct = d.versions?.[0]?.percentage;
                return (
                  <div className={`timeline-item${i === 0 ? ' latest' : ''}`} key={d.id || version || i}>
                    <span className="tl-dot" />
                    <div className="tl-body">
                      <div className="tl-top">
                        <b>{d.annotations?.['workers/message'] || d.annotations?.workers_message || (i === 0 ? 'Current Live Deployment' : `Deployment #${deployments.length - i}`)}</b>
                        {i === 0 && <span className="badge-ok">Live</span>}
                        {pct !== undefined && <span className="badge-soft">{pct}% traffic</span>}
                      </div>
                      <small>{fmtDate(d.created_on || d.created_at)}</small>
                      <div className="tl-meta">
                        <code>{version || 'Version ID unavailable'}</code>
                        {version && (
                          <button type="button" className="mini-btn" onClick={() => onCopy(version, 'Version ID copied!')}>
                            <Icon n="copy" size={11} />Copy ID
                          </button>
                        )}
                      </div>
                    </div>
                    {i > 0 && (
                      <button
                        type="button"
                        className="btn xs ghost"
                        disabled={busy || !version}
                        onClick={() => setConfirmState({
                          title: 'Rollback Deployment?',
                          message: `Route 100% of traffic for "${worker}" back to version ${version.slice(0, 12)}…?`,
                          confirmLabel: 'Rollback Now',
                          danger: false,
                          onConfirm: async () => {
                            setConfirmState(null);
                            await runAction(() => rollbackWorker(token, accountId, worker, version), 'deploy');
                          },
                        })}
                      >
                        <Icon n="undo" size={13} />Rollback
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title}
        message={confirmState?.message}
        confirmLabel={confirmState?.confirmLabel}
        danger={confirmState?.danger}
        busy={busy}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => confirmState?.onConfirm?.()}
      />

      <DiagnoseModal
        data={diagData}
        workerName={worker}
        busy={diagBusy}
        onClose={() => { setDiagData(null); setDiagBusy(false); }}
        onRetest={() => handleDiagnose(worker)}
        onEnableRoute={async () => {
          await handleEnableRoute(worker);
          await handleDiagnose(worker);
        }}
      />
    </section>
  );
}

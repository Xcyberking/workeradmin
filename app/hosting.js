'use client';

import { useEffect, useState } from 'react';
import {
  uploadWorkerZip, createWorkerProjectFromZip, listPagesProjects, getWorkerFiles, saveWorkerFile, addWorkerFile, deleteWorkerFile,
  getWorkerBindings, saveWorkerVar, deleteWorkerVar, listWorkerSecrets,
  saveWorkerSecret, deleteWorkerSecret, getWorkerDeployments, rollbackWorker,
} from './hosting-actions';

const tabs = [
  ['projects', 'All Projects'], ['create', 'New Project'], ['zip', 'ZIP Upload'], ['files', 'Files'], ['env', 'ENV & Secrets'], ['deploy', 'Deployments'],
];

function encodeBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
}

export default function HostingPanel({ token, accountId, workers = [], onNotify = () => {}, onRefresh = () => {} }) {
  const [worker, setWorker] = useState(workers[0]?.id || '');
  const [tab, setTab] = useState('zip');
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState([]);
  const [mainModule, setMainModule] = useState('');
  const [selectedFile, setSelectedFile] = useState('');
  const [fileCode, setFileCode] = useState('');
  const [newFileName, setNewFileName] = useState('');
  const [newFileCode, setNewFileCode] = useState('export default {\n  async fetch(request, env) {\n    return new Response("Hello from new module");\n  }\n};');
  const [vars, setVars] = useState([]);
  const [secrets, setSecrets] = useState([]);
  const [envRows, setEnvRows] = useState([{ id: 1, name: '', value: '' }]);
  const [nextEnvId, setNextEnvId] = useState(2);
  const [projectName, setProjectName] = useState('');
  const [projectZipName, setProjectZipName] = useState('');
  const [pagesProjects, setPagesProjects] = useState([]);
  const [secretName, setSecretName] = useState('');
  const [secretValue, setSecretValue] = useState('');
  const [deployments, setDeployments] = useState([]);
  const [zipName, setZipName] = useState('');
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('info');

  const notify = (type, text) => { setMessage(text); setMessageType(type); onNotify(type, text); };

  async function loadFiles() {
    if (!worker) return;
    const r = await getWorkerFiles(token, accountId, worker);
    if (!r.success) return notify('error', r.message);
    setFiles(r.files || []);
    setMainModule(r.mainModule || '');
    if (r.files?.length) {
      const current = r.files.find(f => f.name === selectedFile) || r.files.find(f => f.name === r.mainModule) || r.files[0];
      setSelectedFile(current.name);
      setFileCode(current.content || '');
    } else { setSelectedFile(''); setFileCode(''); }
  }

  async function loadEnv() {
    if (!worker) return;
    const [b, s] = await Promise.all([
      getWorkerBindings(token, accountId, worker),
      listWorkerSecrets(token, accountId, worker),
    ]);
    if (b.success) setVars(b.vars || []);
    else notify('error', b.message);
    if (s.success) setSecrets(s.secrets || []);
    else notify('error', s.message);
  }

  async function loadProjects() {\n    const r = await listPagesProjects(token, accountId);\n    if (r.success) setPagesProjects(r.projects || []);\n    else notify('error', 'Pages projects load नहीं हुए: ' + r.message);\n  }\n\n  async function loadDeployments() {
    if (!worker) return;
    const r = await getWorkerDeployments(token, accountId, worker);
    if (r.success) setDeployments(r.deployments || []);
    else notify('error', r.message);
  }

  useEffect(() => {
    if (!worker) return;
    if (tab === 'files') loadFiles();
    if (tab === 'env') loadEnv();
    if (tab === 'deploy') loadDeployments();\n    if (tab === 'projects') loadProjects();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worker, tab]);

  async function run(action, successText) {
    setBusy(true);
    try {
      const result = await action();
      if (!result.success) notify('error', result.message || 'Operation failed');
      else {
        notify('success', result.message || successText);
        if (tab === 'files') await loadFiles();
        if (tab === 'env') await loadEnv();
        if (tab === 'deploy') await loadDeployments();
      }
    } catch (error) { notify('error', error.message); }
    finally { setBusy(false); }
  }

  async function handleCreateProject(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setProjectZipName(file.name);
    if (!/^[a-z0-9-]{1,63}$/.test(projectName.trim())) return notify('error', 'Project name में lowercase, numbers और hyphen रखें (max 63)।');
    if (!file.name.toLowerCase().endsWith('.zip')) return notify('error', 'केवल ZIP file चुनें।');
    if (file.size > 9 * 1024 * 1024) return notify('error', 'ZIP 9 MB से छोटी रखें।');
    setBusy(true);
    try {
      const base64 = encodeBase64(await file.arrayBuffer());
      const r = await createWorkerProjectFromZip(token, accountId, projectName.trim(), base64);
      if (r.success) { notify('success', r.message); setProjectName(''); setProjectZipName(''); await onRefresh(); setTab('projects'); }
      else notify('error', r.message);
    } catch (error) { notify('error', error.message); }
    finally { setBusy(false); e.target.value = ''; }
  }

  async function handleZip(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setZipName(file.name);
    if (!file.name.toLowerCase().endsWith('.zip')) return notify('error', 'केवल ZIP file चुनें।');
    if (file.size > 9 * 1024 * 1024) return notify('error', 'ZIP 9 MB से छोटी रखें।');
    setBusy(true);
    try {
      const base64 = encodeBase64(await file.arrayBuffer());
      const r = await uploadWorkerZip(token, accountId, worker, base64);
      if (r.success) { notify('success', r.message); setTab('files'); }
      else notify('error', r.message);
    } catch (error) { notify('error', error.message); }
    finally { setBusy(false); e.target.value = ''; }
  }

  function chooseFile(name) {
    const f = files.find(x => x.name === name);
    setSelectedFile(name);
    setFileCode(f?.content || '');
  }

  return <section className="hosting-shell">
    <div className="hosting-head">
      <div><span className="hosting-kicker">CLOUDFLARE CONTROL CENTER</span><h2>Hosting Manager</h2><p>ZIP source, files, environment और deployment history एक ही जगह।</p></div>
      <span className="hosting-live">Connected</span>
    </div>

    <label className="hosting-label" htmlFor="hosting-worker">Select Worker</label>
    <select id="hosting-worker" className="hosting-input" value={worker} onChange={e => setWorker(e.target.value)}>
      <option value="">Choose a Worker</option>
      {workers.map(w => <option key={w.id} value={w.id}>{w.id}</option>)}
    </select>

    {!workers.length ? <div className="hosting-empty">पहले Cloudflare से connect करके एक Worker बनाएं।</div> : !worker ? <div className="hosting-empty">ऊपर से Worker चुनें।</div> : <>
      <div className="hosting-tabs">
        {tabs.map(([id, label]) => <button key={id} type="button" className={tab === id ? 'selected' : ''} onClick={() => setTab(id)}>{label}</button>)}
      </div>
      {message && <div className={'hosting-message ' + messageType}>{message}</div>}

      {tab === 'projects' && <div className="hosting-card">
        <div className="hosting-row"><h3>All Cloudflare Workers</h3><button type="button" className="hosting-small" onClick={async () => { await onRefresh(); await loadProjects(); }} disabled={busy}>Refresh all</button></div>
        <p>Connected Cloudflare account के सभी Workers. किसी Worker को चुनकर उसकी files, ENV, secrets और deployments manage करें।</p>
        <div className="hosting-project-list">{workers.map(w => <div className="hosting-project" key={w.id}><div><b>{w.id}</b><small>{w.modified_on ? new Date(w.modified_on).toLocaleString() : 'Cloudflare Worker'}</small></div><button className="hosting-small" onClick={() => { setWorker(w.id); setTab('files'); }}>Manage</button></div>)}</div>
        {!workers.length && <div className="hosting-empty">इस account में Worker नहीं मिला।</div>}
        <div className="hosting-divider" /><h3>Cloudflare Pages projects</h3>
        <div className="hosting-project-list">{pagesProjects.map(p => <div className="hosting-project" key={p.name}><div><b>{p.name}</b><small>{p.subdomain || 'Pages project'} · {p.production_branch || 'No production branch'}</small></div><span className="hosting-readonly">Pages</span></div>)}</div>
        {!pagesProjects.length && <div className="hosting-empty">Pages projects नहीं मिले या token permission उपलब्ध नहीं है।</div>}
      </div>}

      {tab === 'create' && <div className="hosting-card">
        <h3>Create a new Worker project</h3>
        <p>Project का नाम और ZIP चुनें। नया Worker बनाया जाएगा और ZIP का source उसी में deploy होगा; existing Worker overwrite नहीं होगा।</p>
        <label className="hosting-label">Project / Worker name</label>
        <input className="hosting-input" placeholder="my-api-project" value={projectName} onChange={e => setProjectName(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))} />
        <label className="hosting-upload"><span className="hosting-upload-icon">↑</span><b>{projectZipName || 'Choose project ZIP'}</b><small>Maximum 9 MB · Up to 80 files</small><input type="file" accept=".zip,application/zip" onChange={handleCreateProject} disabled={busy} /></label>
        <div className="hosting-note">नया Worker बनाने के लिए token में Workers Scripts: Edit permission जरूरी है। ZIP में JavaScript build output रखें।</div>
      </div>}

      {tab === 'zip' && <div className="hosting-card">
        <h3>Upload project ZIP</h3>
        <p>ZIP में Worker का JavaScript source और उसके local modules रखें। Existing Worker source को replace करके deploy किया जाएगा।</p>
        <label className="hosting-upload">
          <span className="hosting-upload-icon">↑</span>
          <b>{zipName || 'Choose project ZIP'}</b>
          <small>Maximum 9 MB · Up to 80 supported files</small>
          <input type="file" accept=".zip,application/zip" onChange={handleZip} disabled={busy} />
        </label>
        <div className="hosting-note"><b>ध्यान दें:</b> ZIP में wrangler.toml की <code>main</code> entry को पढ़ा जाएगा। TypeScript/Node projects को पहले build करके JavaScript bundle upload करें। <code>.env</code>, <code>node_modules</code> और Git files upload नहीं होंगी।</div>
      </div>}

      {tab === 'files' && <div className="hosting-card">
        <div className="hosting-row"><h3>Project files</h3><button type="button" className="hosting-small" onClick={loadFiles} disabled={busy}>Refresh</button></div>
        {!files.length ? <div className="hosting-empty">इस Worker की files load नहीं हुईं। ZIP upload करके शुरू करें।</div> : <>
          <div className="hosting-file-list">
            {files.map(f => <button key={f.name} type="button" className={selectedFile === f.name ? 'active' : ''} onClick={() => chooseFile(f.name)}><span>▤</span>{f.name}{f.name === mainModule && <em>ENTRY</em>}</button>)}
          </div>
          {selectedFile && <><label className="hosting-label">Editing: {selectedFile}</label><textarea className="hosting-code" value={fileCode} onChange={e => setFileCode(e.target.value)} spellCheck={false} disabled={false} /><div className="hosting-actions"><button className="hosting-primary" disabled={busy} onClick={() => run(() => saveWorkerFile(token, accountId, worker, selectedFile, fileCode))}>Save &amp; Deploy</button><button className="hosting-danger" disabled={busy || selectedFile === mainModule} onClick={() => { if (confirm('इस file को delete और deploy करें?')) run(() => deleteWorkerFile(token, accountId, worker, selectedFile)); }}>Delete file</button></div></>}
        </>}
        <details className="hosting-add"><summary>+ Add new file</summary><label className="hosting-label">File path</label><input className="hosting-input" placeholder="src/helper.js" value={newFileName} onChange={e => setNewFileName(e.target.value)} /><label className="hosting-label">File content</label><textarea className="hosting-code short" value={newFileCode} onChange={e => setNewFileCode(e.target.value)} /><button className="hosting-primary" disabled={busy || !newFileName.trim()} onClick={() => run(async () => { const r = await addWorkerFile(token, accountId, worker, newFileName.trim(), newFileCode); if (r.success) { setNewFileName(''); } return r; })}>Add file &amp; Deploy</button></details>
      </div>}

      {tab === 'env' && <div className="hosting-card">
        <div className="hosting-row"><h3>Environment variables</h3><button className="hosting-small" onClick={loadEnv} disabled={busy}>Refresh</button></div>
        <p>Plain variables की value पढ़ी और edit की जा सकती है। Sensitive values के लिए Secrets का उपयोग करें।</p>
        <div className="hosting-env-list">{vars.map(v => <div className="hosting-env" key={v.name}><div><b>{v.name}</b><code>{v.value}</code></div><button className="hosting-danger" disabled={busy} onClick={() => { if (confirm(v.name + ' delete करें?')) run(() => deleteWorkerVar(token, accountId, worker, v.name)); }}>Delete</button><button className="hosting-small" disabled={busy} onClick={() => { setEnvName(v.name); setEnvValue(v.value); }}>Edit</button></div>)}{!vars.length && <div className="hosting-empty">कोई plain environment variable नहीं है।</div>}</div>
        <div className="hosting-form"><div className="hosting-row"><h4>Add multiple environment variables</h4><button type="button" className="hosting-small" onClick={() => { setEnvRows(rows => [...rows, { id: nextEnvId, name: '', value: '' }]); setNextEnvId(id => id + 1); }}>+ Add ENV</button></div>
          {envRows.map((row, index) => <div className="hosting-env-draft" key={row.id}><div className="hosting-row"><b>ENV #{index + 1}</b>{envRows.length > 1 && <button type="button" className="hosting-danger" onClick={() => setEnvRows(rows => rows.filter(r => r.id !== row.id))}>Remove</button>}</div><input className="hosting-input" placeholder="VARIABLE_NAME" value={row.name} onChange={e => setEnvRows(rows => rows.map(r => r.id === row.id ? { ...r, name: e.target.value.toUpperCase() } : r))} /><textarea className="hosting-input hosting-value" placeholder="Variable value" value={row.value} onChange={e => setEnvRows(rows => rows.map(r => r.id === row.id ? { ...r, value: e.target.value } : r))} /></div>)}
          <button className="hosting-primary" disabled={busy || !envRows.some(r => r.name.trim())} onClick={() => run(async () => { const filled = envRows.filter(r => r.name.trim()); for (const row of filled) { const result = await saveWorkerVar(token, accountId, worker, row.name.trim(), row.value); if (!result.success) return result; } setEnvRows([{ id: 1, name: '', value: '' }]); setNextEnvId(2); return { success: true, message: filled.length + ' ENV variables save हो गए।' }; })}>Save all ENV variables</button></div>
        <div className="hosting-divider" />
        <h3>Secrets</h3><p>Secret values Cloudflare वापस नहीं दिखाता। Update करने के लिए नया value डालें।</p>
        <div className="hosting-env-list">{secrets.map(s => <div className="hosting-env" key={s.name}><div><b>{s.name}</b><code>••••••••••••••••</code></div><button className="hosting-danger" disabled={busy} onClick={() => { if (confirm(s.name + ' secret delete करें?')) run(() => deleteWorkerSecret(token, accountId, worker, s.name)); }}>Delete</button><button className="hosting-small" onClick={() => setSecretName(s.name)}>Replace</button></div>)}{!secrets.length && <div className="hosting-empty">कोई secret नहीं मिला।</div>}</div>
        <div className="hosting-form"><h4>Add / Replace secret</h4><input className="hosting-input" placeholder="SECRET_NAME" value={secretName} onChange={e => setSecretName(e.target.value.toUpperCase())} /><input className="hosting-input" type="password" autoComplete="new-password" placeholder="New secret value" value={secretValue} onChange={e => setSecretValue(e.target.value)} /><button className="hosting-primary" disabled={busy || !secretName.trim() || !secretValue} onClick={() => run(async () => { const r = await saveWorkerSecret(token, accountId, worker, secretName.trim(), secretValue); if (r.success) { setSecretName(''); setSecretValue(''); } return r; })}>Save secret</button></div>
      </div>}

      {tab === 'deploy' && <div className="hosting-card">
        <div className="hosting-row"><h3>Deployment history</h3><button className="hosting-small" onClick={loadDeployments} disabled={busy}>Refresh</button></div>
        <p>Available deployments और versions देखें। Rollback करने पर selected version को 100% traffic मिलेगा।</p>
        {!deployments.length ? <div className="hosting-empty">Deployment history उपलब्ध नहीं है।</div> : deployments.map((d, i) => {
          const version = d.versions?.[0]?.version_id || d.version_id || '';
          return <div className="hosting-deployment" key={d.id || version || i}><div><b>{d.annotations?.workers_message || d.id || 'Deployment ' + (i + 1)}</b><small>{d.created_on || d.created_at || 'Deployment version'}</small><code>{version || 'Version ID unavailable'}</code></div><button className="hosting-small" disabled={busy || !version} onClick={() => { if (confirm('इस version पर rollback करें?')) run(() => rollbackWorker(token, accountId, worker, version)); }}>Rollback</button></div>;
        })}
      </div>}
    </>}
    {busy && <div className="hosting-busy">Cloudflare पर काम हो रहा है…</div>}

    <style jsx>{`
      .hosting-shell{display:grid;gap:14px;color:#173b65}
      .hosting-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:18px;border:1px solid #dce9f8;border-radius:19px;background:#fff}
      .hosting-kicker{font-size:10px;letter-spacing:.12em;font-weight:900;color:#4283cb}
      .hosting-head h2{font-size:22px;margin:6px 0;color:#123c70}
      .hosting-head p,.hosting-card p{font-size:12px;line-height:1.6;color:#7187a2;margin:0}
      .hosting-live{font-size:10px;font-weight:800;color:#08744f;background:#e9f9f1;border-radius:99px;padding:7px 10px}
      .hosting-label{display:block;margin:5px 0 7px;font-size:12px;font-weight:800;color:#42658e}
      .hosting-input{width:100%;min-height:46px;border:1px solid #d8e6f7;border-radius:12px;padding:10px 12px;background:#fff;color:#173b65;outline:none}
      .hosting-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;padding:5px;border:1px solid #dce9f8;border-radius:14px;background:#edf5ff}
      .hosting-tabs button{min-height:42px;border:0;border-radius:10px;background:transparent;color:#547394;font-size:11px;font-weight:800}
      .hosting-tabs button.selected{background:#1769d8;color:white;box-shadow:0 3px 10px #1769d833}
      .hosting-card{padding:17px;border:1px solid #dce9f8;border-radius:18px;background:#fff;display:grid;gap:12px}
      .hosting-card h3{font-size:15px;margin:0;color:#123c70}
      .hosting-upload{display:grid;justify-items:center;gap:7px;padding:24px 12px;border:1px dashed #9fc2ee;border-radius:15px;background:#f5f9ff;text-align:center;cursor:pointer}
      .hosting-upload input{display:none}
      .hosting-upload-icon{display:grid;place-items:center;width:42px;height:42px;border-radius:13px;background:#1769d8;color:white;font-size:25px}
      .hosting-upload small,.hosting-note{font-size:11px;color:#7187a2;line-height:1.6}
      .hosting-note{padding:12px;border-radius:11px;background:#f5f9ff}
      .hosting-row{display:flex;align-items:center;justify-content:space-between;gap:8px}
      .hosting-small,.hosting-primary,.hosting-danger{min-height:38px;padding:8px 12px;border-radius:10px;border:1px solid #d6e6f8;background:#edf5ff;color:#145ebd;font-size:11px;font-weight:800}
      .hosting-primary{background:#1769d8;color:white;border-color:#1769d8}
      .hosting-danger{background:#fff2f3;color:#bd344b;border-color:#f3d5da}
      .hosting-file-list{display:grid;gap:5px;max-height:220px;overflow:auto}
      .hosting-file-list button{display:flex;align-items:center;gap:9px;text-align:left;min-height:40px;padding:8px 10px;border:1px solid #e3edf8;border-radius:10px;background:#fff;color:#315d88;font-size:12px;overflow-wrap:anywhere}
      .hosting-file-list button.active{border-color:#8db9ed;background:#edf5ff;color:#145ebd}
      .hosting-file-list em{margin-left:auto;font-size:9px;font-style:normal;font-weight:900;color:#08744f}
      .hosting-code{width:100%;min-height:300px;resize:vertical;padding:13px;border:1px solid #d6e4f4;border-radius:12px;background:#f6f9fd;color:#183d66;font:12px/1.55 ui-monospace,monospace;white-space:pre;overflow:auto}
      .hosting-code.short{min-height:140px}
      .hosting-actions{display:flex;gap:8px;flex-wrap:wrap}
      .hosting-add{padding-top:12px;border-top:1px solid #e5eef8}
      .hosting-add summary{font-size:12px;font-weight:800;color:#1769d8;cursor:pointer;margin-bottom:10px}
      .hosting-env-list{display:grid;gap:8px}\n      .hosting-project-list{display:grid;gap:8px}\n      .hosting-project{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px;border:1px solid #e0ebf8;border-radius:12px;background:#f9fbff}\n      .hosting-project>div{display:grid;gap:5px;min-width:0}.hosting-project b{font-size:12px;overflow-wrap:anywhere}.hosting-project small{font-size:10px;color:#7c91aa}.hosting-readonly{font-size:10px;color:#657f9e;font-weight:800}\n      .hosting-env-draft{display:grid;gap:7px;padding:10px;border:1px solid #e0ebf8;border-radius:11px;background:#fff}
      .hosting-env,.hosting-deployment{display:flex;align-items:center;gap:7px;padding:11px;border:1px solid #e0ebf8;border-radius:12px;background:#f9fbff}
      .hosting-env>div,.hosting-deployment>div{display:grid;gap:5px;min-width:0;flex:1}
      .hosting-env b,.hosting-deployment b{font-size:12px;overflow-wrap:anywhere}
      .hosting-env code,.hosting-deployment code{font-size:10px;color:#6b829d;overflow-wrap:anywhere}
      .hosting-form{display:grid;gap:8px;padding:13px;border:1px solid #e2edf9;border-radius:13px;background:#f8fbff}
      .hosting-form h4{margin:0 0 3px;font-size:13px}
      .hosting-value{min-height:72px;resize:vertical}
      .hosting-divider{height:1px;background:#e4edf7;margin:5px 0}
      .hosting-deployment small{font-size:10px;color:#7c91aa}
      .hosting-empty{padding:18px;text-align:center;border:1px dashed #cfdeef;border-radius:12px;color:#7a8fa8;font-size:12px;background:#f9fbff}
      .hosting-message{padding:11px 13px;border-radius:11px;font-size:12px;font-weight:700}
      .hosting-message.success{background:#eaf9f1;color:#08744f}.hosting-message.error{background:#fff0f2;color:#b52d45}.hosting-message.info{background:#edf5ff;color:#1759a8}
      .hosting-busy{position:sticky;bottom:8px;padding:10px;text-align:center;border-radius:10px;background:#123c70;color:white;font-size:12px;font-weight:800}
      @media(max-width:520px){.hosting-tabs{grid-template-columns:repeat(2,minmax(0,1fr))}.hosting-head{padding:14px}.hosting-head h2{font-size:19px}.hosting-env,.hosting-deployment{flex-wrap:wrap}.hosting-env>div,.hosting-deployment>div{flex-basis:100%}}
    `}</style>
  </section>;
}

'use client';

import { useState, useEffect } from 'react';
import {
  verifyToken, getWorkers, createWorker, getWorkerCode,
  deployWorker, deleteWorker, getSubdomain, updateSubdomain
} from './actions';

const PATHS = {
  zap: <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />,
  lock: <><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></>,
  globe: <><circle cx="12" cy="12" r="10" /><path d="M2 12h20" /><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  list: <><path d="M8 6h13M8 12h13M8 18h13" /><path d="M3 6h.01M3 12h.01M3 18h.01" /></>,
  edit: <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></>,
  download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></>,
  trash: <><path d="M3 6h18" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></>,
  x: <path d="M18 6L6 18M6 6l12 12" />,
  logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></>,
  link: <><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  flask: <><path d="M9 3h6M10 3v6l-5.2 8.4A2.4 2.4 0 0 0 6.9 21h10.2a2.4 2.4 0 0 0 2.1-3.6L14 9V3" /><path d="M8 15h8" /></>,
  grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
  tool: <><path d="M14.7 6.3a5 5 0 0 0-6.4 6.4L3 18l3 3 5.3-5.3a5 5 0 0 0 6.4-6.4L14 12l-2-2z" /></>,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></>,
};

function Icon({ n, size = 18 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[n]}</svg>;
}

function BrandMark({ big = false }) {
  return <div className={`api-mark${big ? ' big' : ''}`} aria-hidden="true">
    <span className="api-mark-ring ring-one" /><span className="api-mark-ring ring-two" />
    <span className="api-mark-core"><i /><i /><i /></span>
  </div>;
}

const NAV_ITEMS = [
  { id: 'all', label: 'Home', icon: 'grid' },
  { id: 'api', label: 'APIs', icon: 'globe' },
  { id: 'tools', label: 'Tools', icon: 'tool' },
  { id: 'other', label: 'Other', icon: 'list' },
  { id: 'create', label: 'Create', icon: 'plus' },
  { id: 'test', label: 'Test', icon: 'flask' },
];

export default function Home() {
  const [token, setToken] = useState('');
  const [accountId, setAccountId] = useState('');
  const [isConnected, setIsConnected] = useState(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState({ type: '', msg: '' });
  const [workers, setWorkers] = useState([]);
  const [subdomain, setSubdomain] = useState('');
  const [newSubdomain, setNewSubdomain] = useState('');
  const [newWorkerName, setNewWorkerName] = useState('');
  const [newCategory, setNewCategory] = useState('api');
  const [categories, setCategories] = useState({});
  const [activeTab, setActiveTab] = useState('all');
  const [search, setSearch] = useState('');
  const [editingWorker, setEditingWorker] = useState(null);
  const [code, setCode] = useState('');
  const [testUrl, setTestUrl] = useState('');
  const [testMethod, setTestMethod] = useState('GET');
  const [testBody, setTestBody] = useState('');
  const [testLoading, setTestLoading] = useState(false);
  const [testResult, setTestResult] = useState(null);

  useEffect(() => {
    const savedToken = localStorage.getItem('cf_token');
    const savedAcc = localStorage.getItem('cf_acc');
    if (savedToken && savedAcc) {
      setToken(savedToken);
      setAccountId(savedAcc);
      try { setCategories(JSON.parse(localStorage.getItem(`worker_categories_${savedAcc}`) || '{}')); } catch {}
      autoConnect(savedToken, savedAcc);
    }
  }, []);

  useEffect(() => {
    if (status.type !== 'success') return;
    const timer = setTimeout(() => setStatus({ type: '', msg: '' }), 3500);
    return () => clearTimeout(timer);
  }, [status]);

  const autoConnect = async (tk, acc) => {
    setLoading(true);
    const res = await verifyToken(tk);
    if (res.success) { setIsConnected(true); await loadData(tk, acc); }
    else disconnect();
    setLoading(false);
  };

  const handleConnect = async () => {
    if (!token || !accountId) return setStatus({ type: 'error', msg: 'Cloudflare Token और Account ID डालें' });
    setLoading(true);
    const res = await verifyToken(token);
    if (res.success) {
      localStorage.setItem('cf_token', token);
      localStorage.setItem('cf_acc', accountId);
      try { setCategories(JSON.parse(localStorage.getItem(`worker_categories_${accountId}`) || '{}')); } catch { setCategories({}); }
      setIsConnected(true);
      await loadData(token, accountId);
    } else setStatus({ type: 'error', msg: res.message });
    setLoading(false);
  };

  const disconnect = () => {
    localStorage.removeItem('cf_token');
    localStorage.removeItem('cf_acc');
    setIsConnected(false); setToken(''); setAccountId(''); setWorkers([]);
    setCategories({}); setStatus({ type: '', msg: '' });
  };

  const loadData = async (tk = token, acc = accountId) => {
    setStatus({ type: 'info', msg: 'डेटा लोड हो रहा है...' });
    const result = await getWorkers(tk, acc);
    if (result.success) {
      setWorkers(result.data || []);
      const domain = await getSubdomain(tk, acc);
      if (domain.success) setSubdomain(domain.data);
      setStatus({ type: '', msg: '' });
    } else setStatus({ type: 'error', msg: result.message });
  };

  const setWorkerCategory = (name, category) => {
    const next = { ...categories, [name]: category };
    setCategories(next);
    localStorage.setItem(`worker_categories_${accountId}`, JSON.stringify(next));
  };

  const handleCreateWorker = async () => {
    if (!/^[a-z0-9-]+$/.test(newWorkerName)) return setStatus({ type: 'error', msg: 'Worker नाम में lowercase, numbers और hyphen ही रखें' });
    setStatus({ type: 'info', msg: 'Worker बनाया जा रहा है...' });
    const result = await createWorker(token, accountId, newWorkerName);
    if (result.success) {
      setWorkerCategory(newWorkerName, newCategory);
      setNewWorkerName('');
      setStatus({ type: 'success', msg: 'Worker सफलतापूर्वक बन गया!' });
      await loadData();
    } else setStatus({ type: 'error', msg: result.message });
  };

  const handleEdit = async (name) => {
    setStatus({ type: 'info', msg: 'कोड लोड हो रहा है...' });
    const result = await getWorkerCode(token, accountId, name);
    if (result.success) { setCode(result.data); setEditingWorker(name); setStatus({ type: '', msg: '' }); }
    else setStatus({ type: 'error', msg: result.message });
  };

  const handleDeploy = async () => {
    setStatus({ type: 'info', msg: 'Deploy हो रहा है...' });
    const result = await deployWorker(token, accountId, editingWorker, code);
    if (result.success) { setStatus({ type: 'success', msg: 'Deploy सफल!' }); setEditingWorker(null); }
    else setStatus({ type: 'error', msg: result.message });
  };

  const handleDelete = async (name) => {
    if (!confirm(`${name} को डिलीट करें?`)) return;
    setStatus({ type: 'info', msg: 'डिलीट हो रहा है...' });
    const result = await deleteWorker(token, accountId, name);
    if (result.success) {
      const next = { ...categories }; delete next[name]; setCategories(next);
      localStorage.setItem(`worker_categories_${accountId}`, JSON.stringify(next));
      await loadData(); setStatus({ type: 'success', msg: 'Worker डिलीट हो गया' });
    } else setStatus({ type: 'error', msg: result.message });
  };

  const workerUrl = (name) => subdomain ? `https://${name}.${subdomain}.workers.dev` : '';
  const openTester = (name) => {
    const url = workerUrl(name);
    setTestUrl(url); setTestResult(null); setActiveTab('test');
  };

  const runApiTest = async () => {
    let parsed;
    try { parsed = new URL(testUrl.trim()); }
    catch { return setTestResult({ error: 'Valid full URL डालें, जैसे https://your-worker.workers.dev/lookup?value=123' }); }
    if (!['https:', 'http:'].includes(parsed.protocol)) return setTestResult({ error: 'केवल HTTP या HTTPS URL सपोर्ट है।' });
    setTestLoading(true); setTestResult(null);
    const started = performance.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(parsed.toString(), {
        method: testMethod,
        headers: testMethod === 'POST' ? { 'Content-Type': 'application/json' } : {},
        body: testMethod === 'POST' && testBody.trim() ? testBody : undefined,
        signal: controller.signal,
      });
      const responseText = await response.text();
      setTestResult({
        status: response.status, ok: response.ok,
        time: Math.round(performance.now() - started),
        contentType: response.headers.get('content-type') || 'Not provided',
        body: responseText.length > 50000 ? responseText.slice(0, 50000) + '\n\n[Response preview truncated at 50 KB]' : responseText,
      });
    } catch (error) {
      setTestResult({ error: error.name === 'AbortError' ? 'Request timed out (20 seconds).' : `Request failed: ${error.message}. Cross-origin API पर CORS अनुमति जरूरी हो सकती है.` });
    } finally { clearTimeout(timer); setTestLoading(false); }
  };

  const handleDownload = async (name) => {
    const result = await getWorkerCode(token, accountId, name);
    if (result.success) {
      const blob = new Blob([result.data], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${name}.txt`; anchor.click();
      URL.revokeObjectURL(url);
      setStatus({ type: 'success', msg: 'डाउनलोड शुरू!' });
    } else setStatus({ type: 'error', msg: result.message });
  };

  const filteredWorkers = workers.filter((worker) => {
    const category = categories[worker.id] || 'other';
    const categoryMatch = activeTab === 'all' || activeTab === 'test' || category === activeTab;
    const query = search.trim().toLowerCase();
    const url = workerUrl(worker.id).toLowerCase();
    return categoryMatch && (!query || worker.id.toLowerCase().includes(query) || url.includes(query));
  });

  return <div className="app">
    {status.msg && <div className={`toast ${status.type}`} onClick={() => setStatus({ type: '', msg: '' })} role="status">{status.msg}</div>}

    <header className="header">
      <div className="brand"><BrandMark /><div><h1>APIs Cloner</h1><small>Professional API &amp; Workers Studio</small></div></div>
      <div className="header-right">
        <span className="owner-badge"><span className="owner-dot" />Owner <b>Anand Singh</b></span>
        {isConnected && <button onClick={disconnect} className="btn logout"><Icon n="logout" size={15} />Disconnect</button>}
      </div>
    </header>

    <main className="stage">
      {!isConnected ? <section className="card login-card">
        <BrandMark big />
        <h3 className="center-title">Connect Cloudflare</h3>
        <p className="muted center-copy">अपने Cloudflare account को सुरक्षित तरीके से connect करें।</p>
        <label className="field-label" htmlFor="cf-token">API Token</label>
        <input id="cf-token" className="input" type="password" placeholder="Cloudflare API Token" value={token} onChange={e => setToken(e.target.value)} autoComplete="off" />
        <label className="field-label" htmlFor="cf-account">Account ID</label>
        <input id="cf-account" className="input" type="text" placeholder="Cloudflare Account ID" value={accountId} onChange={e => setAccountId(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} />
        <button onClick={handleConnect} disabled={loading} className="btn block"><Icon n="lock" size={16} />{loading ? 'Connecting...' : 'Connect & Save'}</button>
      </section> : editingWorker ? <section className="card">
        <div className="editor-head"><h3><span className="ico"><Icon n="edit" size={16} /></span>{editingWorker}</h3><button onClick={() => setEditingWorker(null)} className="btn sm"><Icon n="x" size={14} />Close</button></div>
        <textarea className="code" value={code} onChange={e => setCode(e.target.value)} spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off" />
        <button onClick={handleDeploy} className="btn block"><Icon n="zap" size={16} />Save &amp; Deploy</button>
      </section> : activeTab === 'test' ? <section className="card tester-card">
        <div className="section-heading"><span className="ico"><Icon n="flask" size={17} /></span><div><h2>API Endpoint Tester</h2><p>अपने Worker URL में endpoint जोड़ें और live response देखें</p></div></div>
        <label className="field-label" htmlFor="test-url">API URL / Endpoint</label>
        <input id="test-url" className="input" value={testUrl} onChange={e => setTestUrl(e.target.value)} placeholder="https://your-worker.workers.dev/api/lookup?value=123" autoCapitalize="off" spellCheck={false} />
        <div className="test-controls">
          <div><label className="field-label" htmlFor="test-method">Method</label><select id="test-method" className="input" value={testMethod} onChange={e => setTestMethod(e.target.value)}><option>GET</option><option>POST</option></select></div>
          <button className="btn test-run" onClick={runApiTest} disabled={testLoading}><Icon n="zap" size={16} />{testLoading ? 'Testing...' : 'Send Request'}</button>
        </div>
        {testMethod === 'POST' && <><label className="field-label" htmlFor="test-body">Request Body (JSON / text)</label><textarea id="test-body" className="test-body" value={testBody} onChange={e => setTestBody(e.target.value)} placeholder='{"key":"value"}' /></>}
        {testResult && <div className="response-panel">
          <div className="response-head"><b>Response</b>{testResult.error ? <span className="response-error">Request Error</span> : <span className={testResult.ok ? 'response-ok' : 'response-error'}>{testResult.status} · {testResult.ok ? 'Success' : 'HTTP Error'}</span>}</div>
          {!testResult.error && <div className="response-meta"><span>{testResult.time} ms</span><span>{testResult.contentType}</span></div>}
          <pre className="response-code">{testResult.error || testResult.body || '(Empty response)'}</pre>
          {!testResult.error && <button className="btn sm copy-response" onClick={() => navigator.clipboard?.writeText(testResult.body || '')}><Icon n="copy" size={14} />Copy Response</button>}
        </div>}
        <p className="tester-note">Note: Browser से external API test करने के लिए उस API पर CORS enabled होना चाहिए। Response preview 50 KB तक दिखेगा।</p>
      </section> : activeTab === 'create' ? <>
        <section className="card">
                  <h3><span className="ico"><Icon n="plus" size={16} /></span>Create New Worker</h3>
                  <div className="create-grid">
                    <div><label className="field-label" htmlFor="worker-name">Worker Name</label><input id="worker-name" className="input" placeholder="my-api-worker" value={newWorkerName} onChange={e => setNewWorkerName(e.target.value.toLowerCase())} autoCapitalize="off" spellCheck={false} /></div>
                    <div><label className="field-label" htmlFor="worker-category">Category</label><select id="worker-category" className="input" value={newCategory} onChange={e => setNewCategory(e.target.value)}><option value="api">API</option><option value="tools">Tools</option><option value="other">Other</option></select></div>
                  </div>
                  <button className="btn block" onClick={handleCreateWorker}><Icon n="plus" size={16} />Create Worker</button>
                </section>
        <section className="card">
                  <h3><span className="ico"><Icon n="globe" size={16} /></span>Subdomain Manager</h3>
                  <p className="muted">Current domain: <b>{subdomain ? `*. ${subdomain}.workers.dev`.replace('*. ', '*.') : 'Not configured'}</b></p>
                  <div className="row"><input className="input" aria-label="New subdomain" placeholder="New Subdomain" value={newSubdomain} onChange={e => setNewSubdomain(e.target.value)} autoCapitalize="off" /><button className="btn" onClick={async () => { const r = await updateSubdomain(token, accountId, newSubdomain); if (r.success) { setStatus({ type: 'success', msg: 'Subdomain updated' }); await loadData(); setNewSubdomain(''); } else setStatus({ type: 'error', msg: r.message }); }}>Save</button></div>
                </section>
      </> : <>
        {activeTab === 'all' && <>
          <section className="card">
                    <h3><span className="ico"><Icon n="globe" size={16} /></span>Subdomain Manager</h3>
                    <p className="muted">Current domain: <b>{subdomain ? `*. ${subdomain}.workers.dev`.replace('*. ', '*.') : 'Not configured'}</b></p>
                    <div className="row"><input className="input" aria-label="New subdomain" placeholder="New Subdomain" value={newSubdomain} onChange={e => setNewSubdomain(e.target.value)} autoCapitalize="off" /><button className="btn" onClick={async () => { const r = await updateSubdomain(token, accountId, newSubdomain); if (r.success) { setStatus({ type: 'success', msg: 'Subdomain updated' }); await loadData(); setNewSubdomain(''); } else setStatus({ type: 'error', msg: r.message }); }}>Save</button></div>
                  </section>
        </>}
        <section className="card">
                  <div className="workers-title"><h3><span className="ico"><Icon n="list" size={16} /></span>Workers &amp; APIs</h3><span className="count">{filteredWorkers.length} / {workers.length}</span></div>
                  <div className="search-wrap"><Icon n="search" size={18} /><input aria-label="Search workers and API URLs" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by worker name or URL..." /><button aria-label="Clear search" onClick={() => setSearch('')}><Icon n="x" size={15} /></button></div>
                  <div className="filter-summary">{activeTab === 'all' ? 'All categories' : `${activeTab === 'api' ? 'APIs' : activeTab === 'tools' ? 'Tools' : 'Other'} category`} · {filteredWorkers.length} results</div>
                  {filteredWorkers.length === 0 ? <div className="empty">{workers.length ? 'इस category में कोई match नहीं मिला। Search बदलकर देखें।' : 'अभी कोई Worker नहीं है। ऊपर से पहला Worker बनाएं।'}</div> : filteredWorkers.map(worker => <article key={worker.id} className="worker">
                    <div className="worker-top"><div className="name"><Icon n="zap" size={16} />{worker.id}</div><select aria-label={`${worker.id} category`} className="category-chip" value={categories[worker.id] || 'other'} onChange={e => setWorkerCategory(worker.id, e.target.value)}><option value="api">API</option><option value="tools">Tools</option><option value="other">Other</option></select></div>
                    <a href={workerUrl(worker.id)} target="_blank" rel="noreferrer"><Icon n="link" size={13} />{workerUrl(worker.id) || 'Set workers.dev subdomain to show URL'}</a>
                    <div className="actions">
                      <button onClick={() => openTester(worker.id)} className="btn sm test-worker"><Icon n="flask" size={14} />Test</button>
                      <button onClick={() => handleEdit(worker.id)} className="btn sm"><Icon n="edit" size={14} />Edit</button>
                      <button onClick={() => handleDownload(worker.id)} className="btn sm blue"><Icon n="download" size={14} />Save</button>
                      <button onClick={() => handleDelete(worker.id)} className="btn sm red"><Icon n="trash" size={14} />Delete</button>
                    </div>
                  </article>)}
                </section>
      </>}
    </main>

    {isConnected && <nav className="bottom-nav" aria-label="Main navigation">
      {NAV_ITEMS.map(item => <button key={item.id} className={activeTab === item.id ? 'nav-item active' : 'nav-item'} onClick={() => { setActiveTab(item.id); if (item.id === 'test') setTestResult(null); if (item.id !== 'create' && editingWorker) setEditingWorker(null); }}><Icon n={item.icon} size={19} /><span>{item.label}</span>{item.id === 'all' && <small>{workers.length}</small>}</button>)}
    </nav>}

    <footer className="app-footer"><span className="footer-brand">APIs Cloner</span><span>Designed &amp; managed by <b>Anand Singh</b></span><span className="footer-status"><i />Professional API Studio</span></footer>
  </div>;
}

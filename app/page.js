'use client';

import { useEffect, useMemo, useState } from 'react';
import Icon from './components/Icons';
import HostingPanel from './hosting';
import ApiTester from './components/ApiTester';
import {
  BrandMark,
  Toast,
  ConfirmModal,
  CloneModal,
  DiagnoseModal,
  ThemeSheet,
  CodeEditor,
} from './components/UiPrimitives';
import {
  verifyToken,
  getWorkers,
  getWorkersRouteStatuses,
  enableWorkerRoute,
  diagnoseWorker,
  createWorker,
  cloneWorker,
  getWorkerCode,
  deployWorker,
  deleteWorker,
  getSubdomain,
  updateSubdomain,
} from './actions';

const THEMES = [
  { id: 'royal', name: 'Royal Blue', tag: 'Crisp studio light', sw: ['#f3f7ff', '#1a68e0', '#5aa5ff'] },
  { id: 'midnight', name: 'Midnight Violet', tag: 'Sleek dark glass', sw: ['#090c1d', '#8b7bff', '#38bdf8'] },
  { id: 'emerald', name: 'Emerald Night', tag: 'Obsidian & mint', sw: ['#04120d', '#10b981', '#6ee7b7'] },
  { id: 'sunset', name: 'Rose Sunset', tag: 'Warm editorial light', sw: ['#fff6f3', '#e11d62', '#fb923c'] },
  { id: 'gold', name: 'Black Gold', tag: 'Executive luxury', sw: ['#0a0805', '#d4a63a', '#f6dc8e'] },
];

const NAV_ITEMS = [
  { id: 'all', label: 'Overview', icon: 'grid' },
  { id: 'api', label: 'APIs', icon: 'globe' },
  { id: 'tools', label: 'Tools', icon: 'tool' },
  { id: 'other', label: 'Other', icon: 'list' },
  { id: 'create', label: 'Create', icon: 'plus' },
  { id: 'test', label: 'API Tester', icon: 'flask' },
  { id: 'hosting', label: 'Hosting', icon: 'server' },
];

function fmtDateShort(raw) {
  if (!raw) return 'Active';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return 'Active';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function maskAccountId(id) {
  if (!id || id.length < 10) return id || '';
  return `${id.slice(0, 6)}…${id.slice(-4)}`;
}

export default function Home() {
  const [token, setToken] = useState('');
  const [accountId, setAccountId] = useState('');
  const [isConnected, setIsConnected] = useState(false);
  const [guest, setGuest] = useState(false);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [status, setStatus] = useState({ type: '', msg: '' });

  const [workers, setWorkers] = useState([]);
  const [subdomain, setSubdomain] = useState('');
  const [newSubdomain, setNewSubdomain] = useState('');
  const [showSubdomain, setShowSubdomain] = useState(false);

  const [newWorkerName, setNewWorkerName] = useState('');
  const [newCategory, setNewCategory] = useState('api');
  const [categories, setCategories] = useState({});

  const [activeTab, setActiveTab] = useState('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('updated');
  const [viewMode, setViewMode] = useState('grid');
  const [revealedUrls, setRevealedUrls] = useState({});

  // Code Editor state
  const [editingWorker, setEditingWorker] = useState(null);
  const [editingModule, setEditingModule] = useState('worker.js');
  const [code, setCode] = useState('');
  const [originalCode, setOriginalCode] = useState('');
  const [deploying, setDeploying] = useState(false);

  // Hosting deep-link target
  const [hostingTarget, setHostingTarget] = useState('');

  // Tester deep-link URL
  const [testerInitialUrl, setTesterInitialUrl] = useState('');
  const [testerKey, setTesterKey] = useState(0);

  // Theme & Menus & Modals
  const [theme, setTheme] = useState('royal');
  const [themeOpen, setThemeOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cloneSource, setCloneSource] = useState('');
  const [cloning, setCloning] = useState(false);
  const [confirmState, setConfirmState] = useState(null);

  // Live Route Status & Diagnostics
  const [routeStatuses, setRouteStatuses] = useState({});
  const [fixingAll, setFixingAll] = useState(false);
  const [diagWorker, setDiagWorker] = useState('');
  const [diagData, setDiagData] = useState(null);
  const [diagBusy, setDiagBusy] = useState(false);

  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem('ac_theme');
      if (savedTheme && THEMES.some(t => t.id === savedTheme)) setTheme(savedTheme);
      const savedView = localStorage.getItem('ac_view');
      if (savedView === 'grid' || savedView === 'list') setViewMode(savedView);
    } catch {}
    const savedToken = localStorage.getItem('cf_token');
    const savedAcc = localStorage.getItem('cf_acc');
    if (savedToken && savedAcc) {
      setToken(savedToken);
      setAccountId(savedAcc);
      try { setCategories(JSON.parse(localStorage.getItem(`worker_categories_${savedAcc}`) || '{}')); } catch {}
      autoConnect(savedToken, savedAcc);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('ac_theme', theme); } catch {}
  }, [theme]);

  useEffect(() => {
    if (status.type !== 'success' && status.type !== 'info') return;
    const ms = status.type === 'success' ? 2800 : 3500;
    const timer = setTimeout(() => setStatus({ type: '', msg: '' }), ms);
    return () => clearTimeout(timer);
  }, [status]);

  const notify = (type, msg) => setStatus({ type, msg });

  const copyText = async (text, label = 'Copied to clipboard!') => {
    if (!text) return notify('error', 'Nothing to copy.');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch {}
      ta.remove();
    }
    notify('success', label);
  };

  const autoConnect = async (tk, acc) => {
    setLoading(true);
    const res = await verifyToken(tk, acc);
    if (res.success) {
      setIsConnected(true);
      await loadData(tk, acc);
    } else {
      disconnect();
    }
    setLoading(false);
  };

  const handleConnect = async () => {
    if (!token.trim() || !accountId.trim()) {
      return notify('error', 'Please enter both Cloudflare API Token and Account ID.');
    }
    setLoading(true);
    const res = await verifyToken(token.trim(), accountId.trim());
    if (res.success) {
      const cleanToken = token.trim();
      const cleanAcc = accountId.trim();
      localStorage.setItem('cf_token', cleanToken);
      localStorage.setItem('cf_acc', cleanAcc);
      setToken(cleanToken);
      setAccountId(cleanAcc);
      try { setCategories(JSON.parse(localStorage.getItem(`worker_categories_${cleanAcc}`) || '{}')); } catch { setCategories({}); }
      setIsConnected(true);
      setGuest(false);
      await loadData(cleanToken, cleanAcc);
      notify('success', 'Connected to Cloudflare successfully!');
    } else {
      notify('error', res.message);
    }
    setLoading(false);
  };

  const disconnect = () => {
    localStorage.removeItem('cf_token');
    localStorage.removeItem('cf_acc');
    setIsConnected(false);
    setToken('');
    setAccountId('');
    setWorkers([]);
    setRouteStatuses({});
    setSubdomain('');
    setCategories({});
    setEditingWorker(null);
    setActiveTab('all');
    setStatus({ type: '', msg: '' });
  };

  const loadData = async (tk = token, acc = accountId) => {
    if (!tk || !acc) return;
    setSyncing(true);
    const [result, domain] = await Promise.all([
      getWorkers(tk, acc),
      getSubdomain(tk, acc),
    ]);
    const list = result.success ? (result.data || []) : [];
    if (result.success) setWorkers(list);
    else notify('error', result.message);
    if (domain.success) setSubdomain(domain.data || '');
    setSyncing(false);

    // Fetch route enabled status in background for live badges
    if (list.length) {
      const r = await getWorkersRouteStatuses(tk, acc, list.map(w => w.id));
      if (r.success) setRouteStatuses(r.statuses || {});
    } else {
      setRouteStatuses({});
    }
  };

  const handleEnableRoute = async (name) => {
    if (!name) return false;
    notify('info', `Enabling workers.dev route for ${name}…`);
    const r = await enableWorkerRoute(token, accountId, name);
    if (r.success) {
      setRouteStatuses(prev => ({ ...prev, [name]: { ok: true, enabled: true, previewsEnabled: r.previewsEnabled } }));
      notify('success', r.message);
      return true;
    }
    notify('error', r.message);
    return false;
  };

  const handleFixAllRoutes = async () => {
    const disabled = workers.filter(w => routeStatuses[w.id]?.ok && !routeStatuses[w.id]?.enabled);
    if (!disabled.length) return;
    setFixingAll(true);
    let fixed = 0;
    let lastErr = '';
    for (const w of disabled) {
      const r = await enableWorkerRoute(token, accountId, w.id);
      if (r.success) {
        fixed++;
        setRouteStatuses(prev => ({ ...prev, [w.id]: { ok: true, enabled: true, previewsEnabled: r.previewsEnabled } }));
      } else {
        lastErr = r.message;
      }
    }
    setFixingAll(false);
    if (fixed === disabled.length) {
      notify('success', `Enabled routes for all ${fixed} Worker(s)! Allow 15–60s for propagation.`);
    } else {
      notify('warning', `Enabled ${fixed}/${disabled.length} route(s). Error: ${lastErr}`);
    }
  };

  const handleDiagnose = async (name) => {
    setDiagWorker(name);
    setDiagBusy(true);
    setDiagData(null);
    const r = await diagnoseWorker(token, accountId, name);
    setDiagData(r);
    setDiagBusy(false);
  };

  const setWorkerCategory = (name, category) => {
    const next = { ...categories, [name]: category };
    setCategories(next);
    try { localStorage.setItem(`worker_categories_${accountId}`, JSON.stringify(next)); } catch {}
  };

  const handleCreateWorker = async () => {
    const clean = newWorkerName.trim().toLowerCase();
    if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(clean)) {
      return notify('error', 'Worker name must start/end with a letter or number and use lowercase letters, numbers, and hyphens (max 63 chars).');
    }
    setLoading(true);
    const result = await createWorker(token, accountId, clean);
    if (result.success) {
      setWorkerCategory(clean, newCategory);
      setNewWorkerName('');
      notify(result.warning ? 'warning' : 'success', result.message);
      await loadData();
      setActiveTab('all');
    } else {
      notify('error', result.message);
    }
    setLoading(false);
  };

  const handleCloneConfirm = async (targetName, category) => {
    setCloning(true);
    const res = await cloneWorker(token, accountId, cloneSource, targetName);
    if (res.success) {
      setWorkerCategory(targetName, category);
      setCloneSource('');
      notify(res.warning ? 'warning' : 'success', res.message);
      await loadData();
    } else {
      notify('error', res.message);
    }
    setCloning(false);
  };

  const handleEdit = async (name) => {
    notify('info', `Loading ${name}…`);
    const result = await getWorkerCode(token, accountId, name);
    if (result.success) {
      setEditingWorker(name);
      setEditingModule(result.mainModule || 'worker.js');
      setCode(result.data);
      setOriginalCode(result.data);
      setStatus({ type: '', msg: '' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      notify('error', result.message);
    }
  };

  const handleDeploy = async () => {
    setDeploying(true);
    const result = await deployWorker(token, accountId, editingWorker, code, editingModule);
    if (result.success) {
      setOriginalCode(code);
      notify(result.warning ? 'warning' : 'success', result.message);
      await loadData();
    } else {
      notify('error', result.message);
    }
    setDeploying(false);
  };

  const handleDeleteConfirm = async (name) => {
    setConfirmState(prev => (prev ? { ...prev, busy: true } : null));
    const result = await deleteWorker(token, accountId, name);
    setConfirmState(null);
    if (result.success) {
      const next = { ...categories };
      delete next[name];
      setCategories(next);
      try { localStorage.setItem(`worker_categories_${accountId}`, JSON.stringify(next)); } catch {}
      notify('success', result.message);
      await loadData();
    } else {
      notify('error', result.message);
    }
  };

  const handleSubdomain = async () => {
    const clean = newSubdomain.trim().toLowerCase();
    if (!clean) return notify('error', 'Enter a new subdomain name.');
    const r = await updateSubdomain(token, accountId, clean);
    if (r.success) {
      notify('success', r.message);
      setNewSubdomain('');
      await loadData();
    } else {
      notify('error', r.message);
    }
  };

  const handleDownload = async (name) => {
    const result = await getWorkerCode(token, accountId, name);
    if (result.success) {
      const blob = new Blob([result.data], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${name}-${result.mainModule || 'worker.js'}`.replace(/\//g, '_');
      a.click();
      URL.revokeObjectURL(url);
      notify('success', `Downloaded ${name}.`);
    } else {
      notify('error', result.message);
    }
  };

  const cleanSub = (s) => String(s || '').trim().toLowerCase().replace(/^https?:\/\//i, '').replace(/\.workers\.dev\/?$/i, '').replace(/^\*\.?/, '');
  const workerUrl = (name) => {
    const sub = cleanSub(subdomain);
    return sub ? `https://${name}.${sub}.workers.dev` : '';
  };

  const openTesterFor = (name) => {
    const url = workerUrl(name);
    if (!url) return notify('error', 'Configure a workers.dev subdomain first.');
    setTesterInitialUrl(url + '/');
    setTesterKey(k => k + 1);
    setEditingWorker(null);
    setActiveTab('test');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openHostingFor = (name) => {
    setHostingTarget(name);
    setEditingWorker(null);
    setActiveTab('hosting');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateTo = (id) => {
    setActiveTab(id);
    setMenuOpen(false);
    setEditingWorker(null);
    if (id !== 'hosting') setHostingTarget('');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const counts = useMemo(() => {
    const c = { all: workers.length, api: 0, tools: 0, other: 0 };
    workers.forEach(w => {
      const cat = categories[w.id] || 'other';
      c[cat] = (c[cat] || 0) + 1;
    });
    return c;
  }, [workers, categories]);

  const filteredWorkers = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = workers.filter(worker => {
      const category = categories[worker.id] || 'other';
      const categoryMatch = activeTab === 'all' || category === activeTab;
      const url = workerUrl(worker.id).toLowerCase();
      return categoryMatch && (!query || worker.id.toLowerCase().includes(query) || url.includes(query));
    });
    if (sortBy === 'name') {
      return [...list].sort((a, b) => a.id.localeCompare(b.id));
    }
    return [...list].sort((a, b) => {
      const da = a.modified_on ? new Date(a.modified_on).getTime() : 0;
      const db = b.modified_on ? new Date(b.modified_on).getTime() : 0;
      return db - da;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workers, categories, activeTab, search, sortBy, subdomain]);

  const disabledRouteCount = useMemo(
    () => workers.filter(w => routeStatuses[w.id]?.ok && !routeStatuses[w.id]?.enabled).length,
    [workers, routeStatuses]
  );

  const showLogin = !isConnected && !guest;

  /* ---------- Login View ---------- */
  if (showLogin) {
    return (
      <div className="login-page">
        <Toast status={status} onClose={() => setStatus({ type: '', msg: '' })} />

        <div className="login-topbar">
          <div className="brand">
            <BrandMark />
            <div>
              <h1>APIs Cloner</h1>
              <small>Edge API &amp; Workers Studio</small>
            </div>
          </div>
          <button type="button" className="btn xs ghost" onClick={() => setThemeOpen(true)}>
            <Icon n="palette" size={15} />
            <span>Theme</span>
          </button>
        </div>

        <main className="login-shell">
          <div className="login-pitch">
            <span className="kicker"><Icon n="sparkles" size={12} />CLOUDFLARE EDGE WORKSPACE</span>
            <h2>Build, clone, deploy &amp; test Workers at studio speed.</h2>
            <p>
              Manage every Cloudflare Worker, upload full multi-module ZIP bundles, rotate secrets,
              roll back versions, and inspect live API responses from one unified console.
            </p>
            <div className="feature-pills">
              <div><Icon n="copy" size={16} /><span>1-Click Worker Cloning</span></div>
              <div><Icon n="folder" size={16} /><span>ZIP Hosting &amp; Modules IDE</span></div>
              <div><Icon n="flask" size={16} /><span>Live HTTP Tester &amp; cURL</span></div>
              <div><Icon n="key" size={16} /><span>Batch ENV &amp; Secret Vault</span></div>
            </div>
            <div className="pitch-owner">
              <span className="owner-dot" />
              <span>Designed &amp; managed by <b>Anand Singh</b></span>
            </div>
          </div>

          <section className="card login-card">
            <div className="login-card-head">
              <BrandMark size="md" />
              <h3>Connect Cloudflare</h3>
              <p className="muted-sm">Use a scoped API Token with Workers Scripts Read &amp; Edit access.</p>
            </div>

            <label className="field-label" htmlFor="cf-token">API Token</label>
            <input
              id="cf-token"
              className="input"
              type="password"
              placeholder="Paste Cloudflare Bearer API Token"
              value={token}
              onChange={e => setToken(e.target.value)}
              autoComplete="off"
            />

            <label className="field-label" htmlFor="cf-account">Account ID</label>
            <input
              id="cf-account"
              className="input"
              type="text"
              placeholder="32-character Cloudflare Account ID"
              value={accountId}
              onChange={e => setAccountId(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleConnect(); }}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
            />

            <button type="button" onClick={handleConnect} disabled={loading} className="btn block">
              <Icon n={loading ? 'refresh' : 'lock'} size={16} className={loading ? 'spin' : ''} />
              {loading ? 'Verifying Access…' : 'Connect & Open Studio'}
            </button>

            <div className="or-divider"><span>OR</span></div>

            <button
              type="button"
              onClick={() => { setGuest(true); setActiveTab('test'); }}
              className="btn ghost block"
            >
              <Icon n="flask" size={15} />
              Open API Tester without Login
            </button>

            <p className="security-note">
              <Icon n="shield" size={13} />
              Credentials stay locally in your browser. Never paste a Global API Key.
            </p>
          </section>
        </main>

        <ThemeSheet
          open={themeOpen}
          themes={THEMES}
          activeTheme={theme}
          onClose={() => setThemeOpen(false)}
          onSelect={(t) => { setTheme(t.id); notify('success', `${t.name} theme applied.`); }}
        />
      </div>
    );
  }

  /* ---------- Connected / Guest Studio Shell ---------- */
  const mobileTabs = isConnected
    ? [
        { id: 'all', label: 'Home', icon: 'grid' },
        { id: 'test', label: 'Tester', icon: 'flask' },
        { id: 'create', label: 'Create', icon: 'plus' },
        { id: 'hosting', label: 'Hosting', icon: 'server' },
      ]
    : [{ id: 'test', label: 'Tester', icon: 'flask' }];

  return (
    <div className="studio-layout">
      <Toast status={status} onClose={() => setStatus({ type: '', msg: '' })} />

      {/* Desktop Sidebar */}
      <aside className="sidebar" aria-label="Workspace navigation">
        <div className="sidebar-brand">
          <BrandMark />
          <div>
            <h1>APIs Cloner</h1>
            <small>Edge Studio</small>
          </div>
        </div>

        <nav className="sidebar-nav">
          {isConnected ? (
            <>
              <div className="nav-section-label">Workspace</div>
              {NAV_ITEMS.map(item => (
                <button
                  key={item.id}
                  type="button"
                  className={`side-link${!editingWorker && activeTab === item.id ? ' active' : ''}`}
                  onClick={() => navigateTo(item.id)}
                >
                  <Icon n={item.icon} size={17} />
                  <span>{item.label}</span>
                  {item.id in counts && <em className="side-count">{counts[item.id]}</em>}
                </button>
              ))}
            </>
          ) : (
            <>
              <div className="nav-section-label">Guest Mode</div>
              <button type="button" className="side-link active">
                <Icon n="flask" size={17} />
                <span>API Tester</span>
              </button>
              <button type="button" className="side-link" onClick={() => setGuest(false)}>
                <Icon n="lock" size={17} />
                <span>Connect Cloudflare</span>
              </button>
            </>
          )}
        </nav>

        <div className="sidebar-footer">
          <button type="button" className="side-link" onClick={() => setThemeOpen(true)}>
            <Icon n="palette" size={17} />
            <span>Theme: {THEMES.find(t => t.id === theme)?.name}</span>
          </button>
          {isConnected && (
            <button type="button" className="side-link danger-link" onClick={() => setConfirmState({
              title: 'Disconnect Account?',
              message: 'Clear your saved Cloudflare API Token and Account ID from this browser?',
              confirmLabel: 'Disconnect',
              danger: true,
              onConfirm: () => { setConfirmState(null); disconnect(); },
            })}>
              <Icon n="logout" size={17} />
              <span>Disconnect</span>
            </button>
          )}
          <div className="owner-card">
            <span className="owner-dot" />
            <div>
              <small>Owner</small>
              <b>Anand Singh</b>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="studio-main">
        <header className="topbar">
          <div className="topbar-left">
            <button type="button" className="btn icon-btn ghost mobile-only" aria-label="Open menu" onClick={() => setMenuOpen(true)}>
              <Icon n="menu" size={19} />
            </button>
            <div className="topbar-brand mobile-only">
              <BrandMark />
              <div>
                <strong>APIs Cloner</strong>
                <small>{isConnected ? `${workers.length} workers` : 'Guest Tester'}</small>
              </div>
            </div>
            <div className="topbar-page-title desktop-only">
              <h2>
                {editingWorker
                  ? `Editing · ${editingWorker}`
                  : isConnected
                    ? (NAV_ITEMS.find(n => n.id === activeTab)?.label || 'Overview')
                    : 'API Endpoint Tester'}
              </h2>
              {isConnected && (
                <span className="conn-pill">
                  <i />Connected · {maskAccountId(accountId)}
                </span>
              )}
            </div>
          </div>

          <div className="topbar-right">
            {isConnected && (
              <button
                type="button"
                className="btn xs ghost"
                disabled={syncing}
                onClick={() => loadData()}
                title="Refresh Workers from Cloudflare"
              >
                <Icon n="refresh" size={14} className={syncing ? 'spin' : ''} />
                <span className="hide-xs">Sync</span>
              </button>
            )}
            <button type="button" className="btn xs ghost" onClick={() => setThemeOpen(true)} title="Switch theme">
              <Icon n="palette" size={15} />
              <span className="hide-xs">Theme</span>
            </button>
            {isConnected && (
              <button type="button" className="btn xs" onClick={() => navigateTo('create')}>
                <Icon n="plus" size={14} />
                <span className="hide-xs">New Worker</span>
              </button>
            )}
            {!isConnected && guest && (
              <button type="button" className="btn xs" onClick={() => setGuest(false)}>
                <Icon n="lock" size={14} />Connect
              </button>
            )}
          </div>
        </header>

        <main className="content-area">
          {!isConnected && guest ? (
            <ApiTester onCopy={copyText} onNotify={notify} />
          ) : editingWorker ? (
            <section className="card editor-card">
              <CodeEditor
                workerName={editingWorker}
                fileName={editingModule}
                value={code}
                initialValue={originalCode}
                onChange={setCode}
                onSave={handleDeploy}
                onClose={() => setEditingWorker(null)}
                onCopy={() => copyText(code, 'Worker code copied!')}
                onDownload={() => handleDownload(editingWorker)}
                saving={deploying}
              />
            </section>
          ) : activeTab === 'hosting' ? (
            <HostingPanel
              token={token}
              accountId={accountId}
              workers={workers}
              initialWorker={hostingTarget}
              onRefresh={loadData}
              onNotify={notify}
              onCopy={copyText}
            />
          ) : activeTab === 'test' ? (
            <ApiTester
              initialBase={testerInitialUrl}
              initialKey={testerKey}
              workers={workers}
              subdomain={cleanSub(subdomain)}
              onCopy={copyText}
              onNotify={notify}
              onFixRoute={isConnected ? handleEnableRoute : undefined}
              onDiagnose={isConnected ? handleDiagnose : undefined}
              onOpenCode={isConnected ? handleEdit : undefined}
            />
          ) : activeTab === 'create' ? (
            <div className="split-grid">
              <section className="card">
                <div className="panel-head">
                  <div>
                    <h3><span className="ico-pill"><Icon n="plus" size={15} /></span>Create New Worker</h3>
                    <p className="muted-sm">Deploys a clean ES Module JSON starter and enables its route.</p>
                  </div>
                </div>
                <label className="field-label" htmlFor="worker-name">Worker Name</label>
                <input
                  id="worker-name"
                  className="input"
                  placeholder="my-edge-api"
                  value={newWorkerName}
                  onChange={e => setNewWorkerName(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
                  onKeyDown={e => { if (e.key === 'Enter') handleCreateWorker(); }}
                  autoCapitalize="off"
                  spellCheck={false}
                  maxLength={63}
                />
                <label className="field-label" htmlFor="worker-category">Category</label>
                <select id="worker-category" className="input" value={newCategory} onChange={e => setNewCategory(e.target.value)}>
                  <option value="api">API</option>
                  <option value="tools">Tools</option>
                  <option value="other">Other</option>
                </select>
                <button type="button" className="btn block" disabled={loading || !newWorkerName.trim()} onClick={handleCreateWorker}>
                  <Icon n={loading ? 'refresh' : 'zap'} size={16} className={loading ? 'spin' : ''} />
                  {loading ? 'Creating Worker…' : 'Create & Enable Route'}
                </button>
              </section>

              <section className="card">
                <div className="panel-head">
                  <div>
                    <h3><span className="ico-pill"><Icon n="globe" size={15} /></span>Subdomain Manager</h3>
                    <p className="muted-sm">Manage your account-wide <code>workers.dev</code> namespace.</p>
                  </div>
                </div>
                <div className="subdomain-box">
                  <span>Current Domain</span>
                  <div className="sub-row">
                    <b>{subdomain ? (showSubdomain ? `*.${subdomain}.workers.dev` : '••••••••••••••••••') : 'Not configured'}</b>
                    {subdomain && (
                      <button type="button" className="mini-btn" onClick={() => setShowSubdomain(v => !v)}>
                        <Icon n={showSubdomain ? 'eyeOff' : 'eye'} size={12} />{showSubdomain ? 'Hide' : 'Show'}
                      </button>
                    )}
                  </div>
                </div>
                <label className="field-label" htmlFor="new-subdomain">New Subdomain</label>
                <div className="row-input">
                  <input
                    id="new-subdomain"
                    className="input no-mb"
                    placeholder="your-namespace"
                    value={newSubdomain}
                    onChange={e => setNewSubdomain(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
                  />
                  <button type="button" className="btn" onClick={handleSubdomain}>
                    <Icon n="check" size={16} />Save
                  </button>
                </div>
              </section>
            </div>
          ) : (
            <>
              {/* Route / Subdomain Health Warnings */}
              {!subdomain && (
                <div className="inline-banner warning">
                  <Icon n="warning" size={16} />
                  <span><b>No workers.dev subdomain configured.</b> New APIs will show Cloudflare &ldquo;There is nothing here yet&rdquo; until you set a subdomain in Subdomain Manager.</span>
                  <button type="button" className="btn xs" onClick={() => navigateTo('create')}>Setup Now</button>
                </div>
              )}
              {subdomain && disabledRouteCount > 0 && (
                <div className="inline-banner warning">
                  <Icon n="warning" size={16} />
                  <span><b>{disabledRouteCount} Worker{disabledRouteCount === 1 ? '' : 's'} have disabled routes</b> (causes Cloudflare &ldquo;There is nothing here yet&rdquo; 404).</span>
                  <button type="button" className="btn xs" disabled={fixingAll} onClick={handleFixAllRoutes}>
                    <Icon n={fixingAll ? 'refresh' : 'zap'} size={13} className={fixingAll ? 'spin' : ''} />
                    {fixingAll ? 'Enabling…' : 'Fix All Routes'}
                  </button>
                </div>
              )}

              {/* Overview KPI Strip */}
              {activeTab === 'all' && (
                <>
                  <section className="kpi-grid" aria-label="Account summary">
                    <div className="kpi-card">
                      <span className="kpi-ico"><Icon n="zap" size={17} /></span>
                      <div><small>Total Workers</small><strong>{counts.all}</strong></div>
                    </div>
                    <div className="kpi-card">
                      <span className="kpi-ico"><Icon n="globe" size={17} /></span>
                      <div><small>APIs</small><strong>{counts.api}</strong></div>
                    </div>
                    <div className="kpi-card">
                      <span className="kpi-ico"><Icon n="tool" size={17} /></span>
                      <div><small>Tools</small><strong>{counts.tools}</strong></div>
                    </div>
                    <div className="kpi-card">
                      <span className="kpi-ico"><Icon n="shield" size={17} /></span>
                      <div>
                        <small>Subdomain</small>
                        <strong className="kpi-sm">
                          {subdomain ? (showSubdomain ? `${subdomain}` : 'Configured') : 'Unset'}
                        </strong>
                      </div>
                    </div>
                  </section>

                  <section className="quick-bar">
                    <button type="button" className="quick-chip" onClick={() => navigateTo('create')}>
                      <Icon n="plus" size={15} /><span>New Worker</span>
                    </button>
                    <button type="button" className="quick-chip" onClick={() => navigateTo('hosting')}>
                      <Icon n="upload" size={15} /><span>Deploy ZIP</span>
                    </button>
                    <button type="button" className="quick-chip" onClick={() => navigateTo('test')}>
                      <Icon n="flask" size={15} /><span>API Tester</span>
                    </button>
                    <button type="button" className="quick-chip" onClick={() => setShowSubdomain(v => !v)}>
                      <Icon n={showSubdomain ? 'eyeOff' : 'eye'} size={15} /><span>{showSubdomain ? 'Mask URLs' : 'Reveal Domain'}</span>
                    </button>
                  </section>
                </>
              )}

              {/* Workers Explorer */}
              <section className="card">
                <div className="panel-head wrap">
                  <div>
                    <h3>
                      <span className="ico-pill"><Icon n="layers" size={15} /></span>
                      {activeTab === 'all' ? 'All Workers & APIs' : `${activeTab === 'api' ? 'APIs' : activeTab === 'tools' ? 'Tools' : 'Other'} Workers`}
                    </h3>
                    <p className="muted-sm">{filteredWorkers.length} of {workers.length} shown</p>
                  </div>
                  <div className="explorer-controls">
                    <select
                      className="select-compact"
                      aria-label="Sort workers"
                      value={sortBy}
                      onChange={e => setSortBy(e.target.value)}
                    >
                      <option value="updated">Recently Updated</option>
                      <option value="name">Name (A–Z)</option>
                    </select>
                    <div className="view-toggle" role="group" aria-label="View mode">
                      <button
                        type="button"
                        className={viewMode === 'grid' ? 'active' : ''}
                        onClick={() => { setViewMode('grid'); try { localStorage.setItem('ac_view', 'grid'); } catch {} }}
                        title="Grid view"
                      >
                        <Icon n="grid" size={15} />
                      </button>
                      <button
                        type="button"
                        className={viewMode === 'list' ? 'active' : ''}
                        onClick={() => { setViewMode('list'); try { localStorage.setItem('ac_view', 'list'); } catch {} }}
                        title="List view"
                      >
                        <Icon n="rows" size={15} />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="filter-row">
                  <div className="search-box">
                    <Icon n="search" size={16} />
                    <input
                      aria-label="Search workers"
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                      placeholder="Search by Worker name or endpoint…"
                    />
                    {search && (
                      <button type="button" onClick={() => setSearch('')} aria-label="Clear search">
                        <Icon n="x" size={14} />
                      </button>
                    )}
                  </div>
                  <div className="cat-pills">
                    {['all', 'api', 'tools', 'other'].map(id => (
                      <button
                        key={id}
                        type="button"
                        className={`chip subtle${activeTab === id ? ' on' : ''}`}
                        onClick={() => setActiveTab(id)}
                      >
                        {id === 'all' ? 'All' : id === 'api' ? 'APIs' : id === 'tools' ? 'Tools' : 'Other'}
                        <em>{counts[id]}</em>
                      </button>
                    ))}
                  </div>
                </div>

                {filteredWorkers.length === 0 ? (
                  <div className="empty-state">
                    <span className="empty-ico"><Icon n="zap" size={24} /></span>
                    <h3>{workers.length ? 'No matching Workers' : 'No Workers deployed yet'}</h3>
                    <p>{workers.length ? 'Try another search query or category filter.' : 'Create your first Worker or upload a ZIP bundle to get started.'}</p>
                    <button type="button" className="btn sm" onClick={() => navigateTo('create')}>
                      <Icon n="plus" size={15} />Create Worker
                    </button>
                  </div>
                ) : (
                  <div className={`workers-${viewMode}`}>
                    {filteredWorkers.map(worker => {
                      const url = workerUrl(worker.id);
                      const revealed = Boolean(revealedUrls[worker.id]);
                      const cat = categories[worker.id] || 'other';
                      const rStatus = routeStatuses[worker.id];
                      const routeOff = Boolean(rStatus?.ok && !rStatus?.enabled);
                      const routeLive = Boolean(rStatus?.ok && rStatus?.enabled);
                      return (
                        <article key={worker.id} className={`worker-card${routeOff ? ' route-off-card' : ''}`}>
                          <div className="wc-top">
                            <div className="wc-title">
                              <span className="wc-ico"><Icon n="zap" size={15} /></span>
                              <div>
                                <h4>{worker.id}</h4>
                                <small>
                                  Updated {fmtDateShort(worker.modified_on)}
                                  {routeLive && <span className="route-badge live">Live</span>}
                                  {routeOff && <span className="route-badge off">Route Off</span>}
                                </small>
                              </div>
                            </div>
                            <select
                              aria-label={`${worker.id} category`}
                              className={`cat-select cat-${cat}`}
                              value={cat}
                              onChange={e => setWorkerCategory(worker.id, e.target.value)}
                            >
                              <option value="api">API</option>
                              <option value="tools">Tools</option>
                              <option value="other">Other</option>
                            </select>
                          </div>

                          <div className="wc-url">
                            <Icon n="link" size={13} />
                            <span className="wc-url-text">
                              {url ? (revealed ? url : '••••••••••••••••••••••••') : 'Set subdomain to enable URL'}
                            </span>
                            {url && (
                              <div className="wc-url-tools">
                                <button
                                  type="button"
                                  className="inline-icon-btn"
                                  onClick={() => setRevealedUrls(p => ({ ...p, [worker.id]: !p[worker.id] }))}
                                  title={revealed ? 'Hide URL' : 'Show URL'}
                                >
                                  <Icon n={revealed ? 'eyeOff' : 'eye'} size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="inline-icon-btn"
                                  onClick={() => copyText(url, 'Worker URL copied!')}
                                  title="Copy URL"
                                >
                                  <Icon n="copy" size={13} />
                                </button>
                                {revealed && (
                                  <a className="inline-icon-btn" href={url} target="_blank" rel="noreferrer" title="Open in new tab">
                                    <Icon n="globe" size={13} />
                                  </a>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="wc-actions">
                            {routeOff && (
                              <button type="button" className="btn xs warn-btn" onClick={() => handleEnableRoute(worker.id)}>
                                <Icon n="zap" size={13} />Enable Route
                              </button>
                            )}
                            <button type="button" className="btn xs" onClick={() => openTesterFor(worker.id)}>
                              <Icon n="flask" size={13} />Test
                            </button>
                            <button type="button" className="btn xs ghost" onClick={() => handleEdit(worker.id)}>
                              <Icon n="code" size={13} />Code
                            </button>
                            <button type="button" className="btn xs ghost" onClick={() => setCloneSource(worker.id)}>
                              <Icon n="copy" size={13} />Clone
                            </button>
                            <button type="button" className="btn xs ghost" onClick={() => openHostingFor(worker.id)} title="Manage files, ENV & deployments">
                              <Icon n="server" size={13} />Host
                            </button>
                            <button type="button" className="btn xs ghost" onClick={() => handleDiagnose(worker.id)} title="Diagnose route & live edge">
                              <Icon n="shield" size={13} />
                            </button>
                            <button type="button" className="btn xs ghost" onClick={() => handleDownload(worker.id)} title="Download source">
                              <Icon n="download" size={13} />
                            </button>
                            <button
                              type="button"
                              className="btn xs danger-outline"
                              title="Delete Worker"
                              onClick={() => setConfirmState({
                                title: `Delete "${worker.id}"?`,
                                message: 'This permanently deletes the Worker script from Cloudflare. This action cannot be undone.',
                                confirmLabel: 'Delete Worker',
                                danger: true,
                                busy: false,
                                onConfirm: () => handleDeleteConfirm(worker.id),
                              })}
                            >
                              <Icon n="trash" size={13} />
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}
        </main>

        <footer className="studio-footer">
          <span className="f-brand">APIs Cloner</span>
          <span>Designed &amp; managed by <b>Anand Singh</b></span>
          <span className="f-live"><i />Premium Edge Studio</span>
        </footer>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="mobile-bottom-nav" aria-label="Quick navigation">
        {mobileTabs.map(t => (
          <button
            key={t.id}
            type="button"
            className={`mbn-item${!editingWorker && activeTab === t.id ? ' active' : ''}`}
            onClick={() => navigateTo(t.id)}
          >
            <Icon n={t.icon} size={19} />
            <span>{t.label}</span>
          </button>
        ))}
        <button type="button" className="mbn-item" onClick={() => setMenuOpen(true)}>
          <Icon n="menu" size={19} />
          <span>Menu</span>
        </button>
      </nav>

      {/* Mobile Slide-Over Drawer */}
      {menuOpen && (
        <div className="drawer-back" onClick={() => setMenuOpen(false)}>
          <nav className="drawer-panel" aria-label="Full navigation menu" onClick={e => e.stopPropagation()}>
            <div className="drawer-head">
              <div className="brand">
                <BrandMark />
                <div>
                  <strong>APIs Cloner</strong>
                  <small>Owner · Anand Singh</small>
                </div>
              </div>
              <button type="button" className="btn icon-btn ghost" onClick={() => setMenuOpen(false)} aria-label="Close menu">
                <Icon n="x" size={17} />
              </button>
            </div>

            {isConnected ? (
              <div className="drawer-list">
                {NAV_ITEMS.map(item => (
                  <button
                    key={item.id}
                    type="button"
                    className={`side-link${!editingWorker && activeTab === item.id ? ' active' : ''}`}
                    onClick={() => navigateTo(item.id)}
                  >
                    <Icon n={item.icon} size={17} />
                    <span>{item.label}</span>
                    {item.id in counts && <em className="side-count">{counts[item.id]}</em>}
                  </button>
                ))}
              </div>
            ) : (
              <div className="drawer-list">
                <button type="button" className="side-link active" onClick={() => setMenuOpen(false)}>
                  <Icon n="flask" size={17} /><span>API Tester</span>
                </button>
                <button type="button" className="side-link" onClick={() => { setGuest(false); setMenuOpen(false); }}>
                  <Icon n="lock" size={17} /><span>Connect Cloudflare</span>
                </button>
              </div>
            )}

            <div className="soft-divider" />

            <button type="button" className="side-link" onClick={() => { setMenuOpen(false); setThemeOpen(true); }}>
              <Icon n="palette" size={17} /><span>Switch Theme</span>
            </button>
            {isConnected && (
              <button type="button" className="side-link danger-link" onClick={() => {
                setMenuOpen(false);
                setConfirmState({
                  title: 'Disconnect Account?',
                  message: 'Remove your Cloudflare API Token and Account ID from this browser?',
                  confirmLabel: 'Disconnect',
                  danger: true,
                  onConfirm: () => { setConfirmState(null); disconnect(); },
                });
              }}>
                <Icon n="logout" size={17} /><span>Disconnect</span>
              </button>
            )}
          </nav>
        </div>
      )}

      <ThemeSheet
        open={themeOpen}
        themes={THEMES}
        activeTheme={theme}
        onClose={() => setThemeOpen(false)}
        onSelect={(t) => { setTheme(t.id); notify('success', `${t.name} theme applied.`); }}
      />

      <CloneModal
        sourceName={cloneSource}
        defaultCategory={categories[cloneSource] || 'api'}
        busy={cloning}
        onCancel={() => !cloning && setCloneSource('')}
        onConfirm={handleCloneConfirm}
      />

      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title}
        message={confirmState?.message}
        confirmLabel={confirmState?.confirmLabel}
        danger={confirmState?.danger}
        busy={confirmState?.busy}
        onCancel={() => !confirmState?.busy && setConfirmState(null)}
        onConfirm={() => confirmState?.onConfirm?.()}
      />

      <DiagnoseModal
        data={diagData}
        workerName={diagWorker}
        busy={diagBusy}
        onClose={() => { setDiagWorker(''); setDiagData(null); setDiagBusy(false); }}
        onRetest={() => diagWorker && handleDiagnose(diagWorker)}
        onEnableRoute={async () => {
          if (!diagWorker) return;
          await handleEnableRoute(diagWorker);
          await handleDiagnose(diagWorker);
        }}
      />
    </div>
  );
}

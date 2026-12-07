'use client';

import { useState, useEffect } from 'react';
import {
  verifyToken, getWorkers, createWorker, getWorkerCode,
  deployWorker, deleteWorker, getSubdomain, updateSubdomain, testApi,
  getZones, getDnsRecords, createDnsRecord, deleteDnsRecord,
  getKVNamespaces, getD1Databases, getR2Buckets,
  getWorkerSchedules, updateWorkerSchedules, getPagesProjects, getQueues, getWorkflows,
  getWorkerRoutes, createWorkerRoute, deleteWorkerRoute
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
  palette: <><circle cx="13.5" cy="6.5" r="1" /><circle cx="17.5" cy="10.5" r="1" /><circle cx="8.5" cy="7.5" r="1" /><circle cx="6.5" cy="12.5" r="1" /><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.5-.7 1.5-1.5 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.5 1.5-1.5H16c3.3 0 6-2.7 6-6 0-4.9-4.5-9-10-9z" /></>,
  check: <polyline points="20 6 9 17 4 12" />,
  send: <><line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" /></>,
  refresh: <><polyline points="23 4 23 10 17 10" /><path d="M20.5 15a9 9 0 1 1-2.1-9.4L23 10" /></>,
  back: <><line x1="19" y1="12" x2="5" y2="12" /><polyline points="12 19 5 12 12 5" /></>,
  menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
  cloud: <><path d="M20 16.2A4.5 4.5 0 0 0 18 7.5a6 6 0 0 0-11.6 1.7A4 4 0 0 0 7 17h12" /></>,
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

const THEMES = [
  { id: 'royal', name: 'Royal Blue', tag: 'Clean & professional', sw: ['#f4f8ff', '#1769d8', '#5da2ff'] },
  { id: 'midnight', name: 'Midnight Violet', tag: 'Deep & modern', sw: ['#0b0f24', '#8b7bff', '#38bdf8'] },
  { id: 'emerald', name: 'Emerald Night', tag: 'Fresh & techy', sw: ['#06140f', '#10b981', '#6ee7b7'] },
  { id: 'sunset', name: 'Rose Sunset', tag: 'Warm & vibrant', sw: ['#fff7f4', '#e11d62', '#fb923c'] },
  { id: 'gold', name: 'Black Gold', tag: 'Luxury edition', sw: ['#0c0a07', '#d4a63a', '#f6dc8e'] },
];

const NAV_ITEMS = [
  { id: 'all', label: 'Home', icon: 'grid' },
  { id: 'api', label: 'APIs', icon: 'globe' },
  { id: 'tools', label: 'Tools', icon: 'tool' },
  { id: 'other', label: 'Other', icon: 'list' },
  { id: 'create', label: 'Create', icon: 'plus' },
  { id: 'test', label: 'Test', icon: 'flask' },
  { id: 'cloud', label: 'Cloudflare', icon: 'cloud' },
];

const DEFAULT_BASE = 'https://postalcodeapi.cyberkingapi.workers.dev/';
const SAMPLE_PINS = ['110001', '400001', '560001', '700001', '226001'];

const prettyBody = (text) => { try { return JSON.stringify(JSON.parse(text), null, 2); } catch { return text; } };
const fmtSize = (n) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);

export default function Home() {
  const [token, setToken] = useState('');
  const [accountId, setAccountId] = useState('');
  const [isConnected, setIsConnected] = useState(false);
  const [guest, setGuest] = useState(false);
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
  const [theme, setTheme] = useState('royal');
  const [themeOpen, setThemeOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [zones, setZones] = useState([]);
  const [selectedZone, setSelectedZone] = useState('');
  const [dnsRecords, setDnsRecords] = useState([]);
  const [kvNamespaces, setKvNamespaces] = useState([]);
  const [d1Databases, setD1Databases] = useState([]);
  const [r2Buckets, setR2Buckets] = useState([]);
  const [dnsType, setDnsType] = useState('A');
  const [dnsName, setDnsName] = useState('@');
  const [dnsContent, setDnsContent] = useState('');
  const [dnsProxied, setDnsProxied] = useState(true);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [pagesProjects, setPagesProjects] = useState([]);
  const [queues, setQueues] = useState([]);
  const [workflows, setWorkflows] = useState([]);
  const [selectedScheduleWorker, setSelectedScheduleWorker] = useState('');
  const [workerSchedules, setWorkerSchedules] = useState([]);
  const [newCron, setNewCron] = useState('');
  const [workerRoutes, setWorkerRoutes] = useState([]);
  const [newRoutePattern, setNewRoutePattern] = useState('');
  const [newRouteScript, setNewRouteScript] = useState('');

  // API tester
  const [testBase, setTestBase] = useState(DEFAULT_BASE);
  const [testParam, setTestParam] = useState('q');
  const [testValue, setTestValue] = useState('');
  const [testMethod, setTestMethod] = useState('GET');
  const [testBody, setTestBody] = useState('');
  const [testLoading, setTestLoading] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [history, setHistory] = useState([]);

  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem('ac_theme');
      if (savedTheme && THEMES.some(t => t.id === savedTheme)) setTheme(savedTheme);
      setHistory(JSON.parse(localStorage.getItem('ac_test_history') || '[]'));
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
    if (status.type !== 'success') return;
    const timer = setTimeout(() => setStatus({ type: '', msg: '' }), 2600);
    return () => clearTimeout(timer);
  }, [status]);

  const copyText = async (text, label = 'Copied!') => {
    if (!text) return setStatus({ type: 'error', msg: 'Copy करने के लिए कुछ नहीं है' });
    try { await navigator.clipboard.writeText(text); }
    catch {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch {}
      ta.remove();
    }
    setStatus({ type: 'success', msg: label });
  };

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
    setCategories({}); setEditingWorker(null); setActiveTab('all'); setStatus({ type: '', msg: '' });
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

  const loadCloudResources = async (tk = token, acc = accountId) => {
    setCloudLoading(true);
    const [z, kv, d1, r2, pages, q, wf] = await Promise.all([
      getZones(tk), getKVNamespaces(tk, acc), getD1Databases(tk, acc), getR2Buckets(tk, acc),
      getPagesProjects(tk, acc), getQueues(tk, acc), getWorkflows(tk, acc)
    ]);
    if (z.success) {
      setZones(z.data);
      if (!selectedZone && z.data.length) setSelectedZone(z.data[0].id);
    }
    if (kv.success) setKvNamespaces(kv.data);
    if (d1.success) setD1Databases(d1.data);
    if (r2.success) setR2Buckets(r2.data);
    if (pages.success) setPagesProjects(pages.data);
    if (q.success) setQueues(q.data);
    if (wf.success) setWorkflows(wf.data);
    const errors = [z, kv, d1, r2, pages, q, wf].filter(x => !x.success);
    if (errors.length) setStatus({ type: 'error', msg: errors[0].message || 'कुछ Cloudflare resources load नहीं हुए' });
    if (!selectedScheduleWorker && workers.length) setSelectedScheduleWorker(workers[0].id || workers[0].script_name || '');
    setCloudLoading(false);
  };

  useEffect(() => {
    if (isConnected && activeTab === 'cloud') loadCloudResources();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConnected, activeTab]);

  useEffect(() => {
    if (!isConnected || !selectedZone || activeTab !== 'cloud') return;
    getDnsRecords(token, selectedZone).then(r => {
      if (r.success) setDnsRecords(r.data);
      else setStatus({ type: 'error', msg: r.message });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedZone, isConnected, activeTab]);

  useEffect(() => {
    if (!isConnected || activeTab !== 'cloud' || !selectedScheduleWorker) return;
    getWorkerSchedules(token, accountId, selectedScheduleWorker).then(r => {
      if (r.success) setWorkerSchedules(r.data);
      else setStatus({ type: 'error', msg: r.message });
    });
  }, [selectedScheduleWorker, isConnected, activeTab, token, accountId]);

  useEffect(() => {
    if (!isConnected || activeTab !== 'cloud' || !selectedZone) return;
    getWorkerRoutes(token, selectedZone).then(r => {
      if (r.success) setWorkerRoutes(r.data);
      else setWorkerRoutes([]);
    });
  }, [selectedZone, isConnected, activeTab, token]);

  const handleSaveSchedules = async () => {
    const schedules = newCron.split(',').map(x => x.trim()).filter(Boolean).map(cron => ({ cron }));
    if (!selectedScheduleWorker || !schedules.length) return setStatus({ type: 'error', msg: 'कम से कम एक valid Cron expression डालें' });
    const r = await updateWorkerSchedules(token, accountId, selectedScheduleWorker, schedules);
    if (r.success) { setWorkerSchedules(r.data); setNewCron(''); setStatus({ type: 'success', msg: 'Cron schedules update हो गए' }); }
    else setStatus({ type: 'error', msg: r.message });
  };

  const handleCreateRoute = async () => {
    if (!selectedZone || !newRoutePattern.trim()) return setStatus({ type: 'error', msg: 'Route pattern डालें' });
    const r = await createWorkerRoute(token, selectedZone, newRoutePattern.trim(), newRouteScript.trim());
    if (r.success) {
      setWorkerRoutes(items => [...items, r.data]);
      setNewRoutePattern(''); setNewRouteScript('');
      setStatus({ type: 'success', msg: 'Worker route create हो गया' });
    } else setStatus({ type: 'error', msg: r.message });
  };

  const handleDeleteRoute = async (route) => {
    if (!confirm('Selected Worker Route delete करें?')) return;
    const r = await deleteWorkerRoute(token, selectedZone, route.id);
    if (r.success) { setWorkerRoutes(items => items.filter(x => x.id !== route.id)); setStatus({ type: 'success', msg: 'Route delete हो गया' }); }
    else setStatus({ type: 'error', msg: r.message });
  };

  const handleCreateDns = async () => {
    if (!selectedZone || !dnsName.trim() || !dnsContent.trim()) {
      return setStatus({ type: 'error', msg: 'DNS name और content भरें' });
    }
    const r = await createDnsRecord(token, selectedZone, {
      type: dnsType, name: dnsName.trim(), content: dnsContent.trim(),
      ttl: 1, proxied: dnsType === 'A' || dnsType === 'AAAA' || dnsType === 'CNAME' ? dnsProxied : false
    });
    if (r.success) {
      setDnsContent('');
      setStatus({ type: 'success', msg: 'DNS record create हो गया' });
      const refreshed = await getDnsRecords(token, selectedZone);
      if (refreshed.success) setDnsRecords(refreshed.data);
    } else setStatus({ type: 'error', msg: r.message });
  };

  const handleDeleteDns = async (record) => {
    if (!confirm(`${record.type} ${record.name} record delete करें?`)) return;
    const r = await deleteDnsRecord(token, selectedZone, record.id);
    if (r.success) {
      setDnsRecords(items => items.filter(item => item.id !== record.id));
      setStatus({ type: 'success', msg: 'DNS record delete हो गया' });
    } else setStatus({ type: 'error', msg: r.message });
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

  const handleSubdomain = async () => {
    if (!newSubdomain.trim()) return setStatus({ type: 'error', msg: 'नया subdomain लिखें' });
    const r = await updateSubdomain(token, accountId, newSubdomain.trim());
    if (r.success) { setStatus({ type: 'success', msg: 'Subdomain updated' }); await loadData(); setNewSubdomain(''); }
    else setStatus({ type: 'error', msg: r.message });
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

  const workerUrl = (name) => subdomain ? `https://${name}.${subdomain}.workers.dev` : '';

  /* ---------------- API Tester ---------------- */
  const buildTestUrl = () => {
    const base = testBase.trim();
    if (!base) return '';
    if (!testParam.trim()) return base;
    try {
      const u = new URL(base);
      u.searchParams.set(testParam.trim(), testValue);
      return u.toString();
    } catch { return ''; }
  };
  const builtUrl = buildTestUrl();

  const openTester = (name) => {
    const url = workerUrl(name);
    if (!url) return setStatus({ type: 'error', msg: 'पहले workers.dev subdomain set करें' });
    setTestBase(url); setTestResult(null); setActiveTab('test');
  };

  const saveHistory = (entry) => {
    const next = [entry, ...history.filter(h => !(h.base === entry.base && h.param === entry.param && h.value === entry.value))].slice(0, 6);
    setHistory(next);
    try { localStorage.setItem('ac_test_history', JSON.stringify(next)); } catch {}
  };

  const runApiTest = async () => {
    if (!builtUrl) return setTestResult({ error: 'Valid full URL डालें, जैसे https://postalcodeapi.cyberkingapi.workers.dev/' });
    let parsed;
    try { parsed = new URL(builtUrl); } catch { return setTestResult({ error: 'URL सही नहीं है' }); }
    if (!['https:', 'http:'].includes(parsed.protocol)) return setTestResult({ error: 'केवल HTTP या HTTPS URL सपोर्ट है।' });

    setTestLoading(true); setTestResult(null);
    const started = performance.now();
    let result;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      const response = await fetch(parsed.toString(), {
        method: testMethod,
        headers: testMethod === 'POST' ? { 'Content-Type': 'application/json' } : {},
        body: testMethod === 'POST' && testBody.trim() ? testBody : undefined,
        signal: controller.signal,
      });
      clearTimeout(timer);
      const text = await response.text();
      result = {
        status: response.status, ok: response.ok, time: Math.round(performance.now() - started),
        contentType: response.headers.get('content-type') || 'Not provided',
        size: text.length, via: 'Browser',
        body: text.length > 50000 ? text.slice(0, 50000) + '\n\n[Response preview truncated at 50 KB]' : text,
      };
    } catch {
      // CORS ya network issue: server proxy se try karo
      const proxied = await testApi(parsed.toString(), testMethod, testBody);
      result = proxied.success
        ? { status: proxied.status, ok: proxied.ok, time: proxied.time, contentType: proxied.contentType || 'Not provided', size: proxied.size, via: 'Server proxy', body: proxied.body }
        : { error: proxied.message || 'Request failed' };
    }
    setTestResult(result);
    setTestLoading(false);
    saveHistory({ base: testBase, param: testParam, value: testValue, status: result.error ? 0 : result.status, ok: !result.error && result.ok, time: result.time || 0 });
  };

  const resetTester = () => { setTestBase(DEFAULT_BASE); setTestParam('q'); setTestValue(''); setTestMethod('GET'); setTestBody(''); setTestResult(null); };

  const filteredWorkers = workers.filter((worker) => {
    const category = categories[worker.id] || 'other';
    const categoryMatch = activeTab === 'all' || activeTab === 'test' || category === activeTab;
    const query = search.trim().toLowerCase();
    const url = workerUrl(worker.id).toLowerCase();
    return categoryMatch && (!query || worker.id.toLowerCase().includes(query) || url.includes(query));
  });

  /* ---------------- Reusable views ---------------- */
  const subdomainCard = <section className="card">
    <h3><span className="ico"><Icon n="globe" size={16} /></span>Subdomain Manager</h3>
    <p className="muted">Current domain: <b>{subdomain ? `*.${subdomain}.workers.dev` : 'Not configured'}</b></p>
    <div className="row">
      <input className="input" aria-label="New subdomain" placeholder="New Subdomain" value={newSubdomain} onChange={e => setNewSubdomain(e.target.value)} autoCapitalize="off" />
      <button className="btn" onClick={handleSubdomain}><Icon n="check" size={16} />Save</button>
    </div>
  </section>;

  const cloudView = <>
    <section className="card cloud-overview">
      <div className="section-heading">
        <span className="ico"><Icon n="cloud" size={18} /></span>
        <div><h2>Cloudflare Control Center</h2><p>Connected account के zones और storage resources</p></div>
        <button className="btn sm" onClick={() => loadCloudResources()} disabled={cloudLoading}><Icon n="refresh" size={14} />{cloudLoading ? 'Loading' : 'Refresh'}</button>
      </div>
      <div className="resource-grid">
        <div className="resource-stat"><b>{zones.length}</b><span>Zones</span></div>
        <div className="resource-stat"><b>{kvNamespaces.length}</b><span>KV Namespaces</span></div>
        <div className="resource-stat"><b>{d1Databases.length}</b><span>D1 Databases</span></div>
        <div className="resource-stat"><b>{r2Buckets.length}</b><span>R2 Buckets</span></div>
      </div>
    </section>
    <section className="card">
      <div className="workers-title"><h3><span className="ico"><Icon n="globe" size={16} /></span>Zones &amp; DNS Manager</h3><span className="count">{zones.length} zones</span></div>
      {zones.length === 0 ? <div className="empty">Zones नहीं मिलीं। Token में Zone:Read और DNS permissions check करें।</div> : <>
        <label className="field-label" htmlFor="zone-select">Select Zone</label>
        <select id="zone-select" className="input" value={selectedZone} onChange={e => setSelectedZone(e.target.value)}>
          {zones.map(zone => <option key={zone.id} value={zone.id}>{zone.name} · {zone.status}</option>)}
        </select>
        <div className="dns-create">
          <h4>Add DNS Record</h4>
          <div className="dns-form-grid">
            <div><label className="field-label" htmlFor="dns-type">Type</label><select id="dns-type" className="input" value={dnsType} onChange={e => setDnsType(e.target.value)}>{['A','AAAA','CNAME','TXT','MX','NS','SRV','CAA'].map(t => <option key={t}>{t}</option>)}</select></div>
            <div><label className="field-label" htmlFor="dns-name">Name</label><input id="dns-name" className="input" value={dnsName} onChange={e => setDnsName(e.target.value)} placeholder="@ or api.example.com" /></div>
          </div>
          <label className="field-label" htmlFor="dns-content">Content / Target</label>
          <input id="dns-content" className="input" value={dnsContent} onChange={e => setDnsContent(e.target.value)} placeholder="IP address, hostname or TXT value" />
          {['A','AAAA','CNAME'].includes(dnsType) && <label className="dns-proxy"><input type="checkbox" checked={dnsProxied} onChange={e => setDnsProxied(e.target.checked)} /> Proxy through Cloudflare</label>}
          <button className="btn block" onClick={handleCreateDns}><Icon n="plus" size={15} />Create DNS Record</button>
        </div>
        <div className="dns-list-head"><b>DNS Records</b><span>{dnsRecords.length} records</span></div>
        {dnsRecords.length === 0 ? <div className="empty">Is zone mein DNS records nahi mile.</div> : dnsRecords.map(record => <div className="dns-record" key={record.id}>
          <div><b>{record.name}</b><small>{record.type} · {record.content}</small></div>
          <button className="btn sm red" onClick={() => handleDeleteDns(record)} aria-label={`Delete ${record.name}`}><Icon n="trash" size={14} />Delete</button>
        </div>)}
      </>}
    </section>
    <section className="card">
      <h3><span className="ico"><Icon n="refresh" size={16} /></span>Workers Cron Triggers</h3>
      <p className="tester-note">Cron schedule UTC time mein execute hota hai. Multiple expressions comma se separate karo.</p>
      <label className="field-label" htmlFor="schedule-worker">Worker</label>
      <select id="schedule-worker" className="input" value={selectedScheduleWorker} onChange={e => setSelectedScheduleWorker(e.target.value)}>
        <option value="">Select Worker</option>
        {workers.map(w => <option key={w.id || w.script_name} value={w.id || w.script_name}>{w.id || w.script_name}</option>)}
      </select>
      <div className="resource-list">
        {workerSchedules.map((item, i) => <div className="resource-row" key={item.cron || i}><b>{item.cron}</b><small>Created: {item.created_on || '—'}</small></div>)}
        {!workerSchedules.length && <div className="empty">No Cron schedules configured.</div>}
      </div>
      <label className="field-label" htmlFor="new-cron">Replace schedules (e.g. */10 * * * *)</label>
      <input id="new-cron" className="input" value={newCron} onChange={e => setNewCron(e.target.value)} placeholder="*/10 * * * *" />
      <button className="btn block" onClick={handleSaveSchedules} disabled={!selectedScheduleWorker}><Icon n="check" size={15} />Save Cron Schedules</button>
    </section>
    <section className="card">
      <h3><span className="ico"><Icon n="link" size={16} /></span>Workers Routes</h3>
      <p className="tester-note">Zone select karne par uske routes load honge.</p>
      <label className="field-label" htmlFor="route-pattern">Route pattern</label>
      <input id="route-pattern" className="input" value={newRoutePattern} onChange={e => setNewRoutePattern(e.target.value)} placeholder="example.com/api/*" />
      <label className="field-label" htmlFor="route-script">Worker script (optional)</label>
      <input id="route-script" className="input" value={newRouteScript} onChange={e => setNewRouteScript(e.target.value)} placeholder="worker-name" />
      <button className="btn block" onClick={handleCreateRoute} disabled={!selectedZone}><Icon n="plus" size={15} />Create Route</button>
      {workerRoutes.map(route => <div className="dns-record" key={route.id}><div><b>{route.pattern}</b><small>{route.script || 'No script'} · {route.id}</small></div><button className="btn sm red" onClick={() => handleDeleteRoute(route)}><Icon n="trash" size={14} />Delete</button></div>)}
    </section>
    <section className="card">
      <h3><span className="ico"><Icon n="grid" size={16} /></span>Pages, Queues &amp; Workflows</h3>
      <div className="resource-list">
        <div><b>Pages Projects</b><span>{pagesProjects.length}</span></div>
        {pagesProjects.map(x => <div className="resource-row" key={x.name}><b>{x.name}</b><small>{x.subdomain || x.production_branch || 'Cloudflare Pages'}</small></div>)}
        <div><b>Queues</b><span>{queues.length}</span></div>
        {queues.map(x => <div className="resource-row" key={x.queue_id || x.name}><b>{x.queue_name || x.name}</b><small>{x.queue_id || x.producers?.length || 'Queue'}</small></div>)}
        <div><b>Workflows</b><span>{workflows.length}</span></div>
        {workflows.map(x => <div className="resource-row" key={x.name}><b>{x.name}</b><small>{x.class_name || x.script_name || 'Workflow'}</small></div>)}
      </div>
      <p className="tester-note">Ye teen resources abhi list/overview mode mein hain; create, edit, deployment aur message operations ke dedicated screens abhi baaki hain.</p>
    </section>
    <section className="card">
      <h3><span className="ico"><Icon n="grid" size={16} /></span>Storage Resources</h3>
      <div className="resource-list">
        <div><b>Workers KV</b><span>{kvNamespaces.length} namespaces</span></div>
        {kvNamespaces.map(x => <div className="resource-row" key={x.id}><b>{x.title || x.id}</b><small>{x.id}</small></div>)}
        <div><b>D1 Databases</b><span>{d1Databases.length} databases</span></div>
        {d1Databases.map(x => <div className="resource-row" key={x.uuid}><b>{x.name}</b><small>{x.uuid}</small></div>)}
        <div><b>R2 Buckets</b><span>{r2Buckets.length} buckets</span></div>
        {r2Buckets.map(x => <div className="resource-row" key={x.name}><b>{x.name}</b><small>{x.creation_date || 'R2 bucket'}</small></div>)}
      </div>
      <p className="tester-note">Is panel mein abhi resource listing aur DNS record management available hai. KV, D1 aur R2 ke create/edit/delete controls next modules mein add kiye ja sakte hain.</p>
    </section>
  </>;

  const testerView = <section className="card tester-card">
    <div className="section-heading">
      <span className="ico"><Icon n="flask" size={17} /></span>
      <div><h2>API Endpoint Tester</h2><p>URL + query डालकर live response देखें और API working है या नहीं check करें</p></div>
    </div>

    <div className="chips">
      <button className="chip" onClick={() => { setTestBase(DEFAULT_BASE); setTestParam('q'); }}><Icon n="zap" size={13} />Postal Code API</button>
      <button className="chip ghost" onClick={resetTester}><Icon n="refresh" size={13} />Reset</button>
    </div>

    <label className="field-label" htmlFor="test-base">API Base URL</label>
    <div className="input-action">
      <input id="test-base" className="input" value={testBase} onChange={e => setTestBase(e.target.value)} placeholder="https://your-worker.workers.dev/" autoCapitalize="off" spellCheck={false} />
      <button className="btn sm icon-only" aria-label="Copy base URL" onClick={() => copyText(testBase.trim(), 'API URL copy हो गया')}><Icon n="copy" size={16} /></button>
    </div>

    <div className="query-grid">
      <div><label className="field-label" htmlFor="test-param">Param</label><input id="test-param" className="input" value={testParam} onChange={e => setTestParam(e.target.value)} placeholder="q" autoCapitalize="off" spellCheck={false} /></div>
      <div><label className="field-label" htmlFor="test-value">Value (<code>{'{ }'}</code>)</label><input id="test-value" className="input" value={testValue} onChange={e => setTestValue(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') runApiTest(); }} placeholder="जैसे 110001" autoCapitalize="off" spellCheck={false} inputMode="search" /></div>
    </div>

    <div className="chips tight">
      <span className="chips-label">Quick test:</span>
      {SAMPLE_PINS.map(p => <button key={p} className={`chip${testValue === p ? ' on' : ''}`} onClick={() => setTestValue(p)}>{p}</button>)}
    </div>

    <div className="url-preview">
      <div className="url-head"><span>Final Test URL</span><button className="mini-btn" onClick={() => copyText(builtUrl, 'Test URL copy हो गया')}><Icon n="copy" size={13} />Copy URL</button></div>
      <code>{builtUrl || 'Valid base URL डालें'}</code>
    </div>

    <div className="test-controls">
      <div><label className="field-label" htmlFor="test-method">Method</label><select id="test-method" className="input" value={testMethod} onChange={e => setTestMethod(e.target.value)}><option>GET</option><option>POST</option></select></div>
      <button className="btn test-run" onClick={runApiTest} disabled={testLoading}><Icon n={testLoading ? 'refresh' : 'send'} size={16} />{testLoading ? 'Testing...' : 'Send Request'}</button>
    </div>

    {testMethod === 'POST' && <><label className="field-label" htmlFor="test-body">Request Body (JSON / text)</label><textarea id="test-body" className="test-body" value={testBody} onChange={e => setTestBody(e.target.value)} placeholder='{"key":"value"}' /></>}

    {testResult && <div className="response-panel">
      {testResult.error
        ? <div className="banner err"><Icon n="x" size={16} /><div><b>API response नहीं मिला</b><span>{testResult.error}</span></div></div>
        : <div className={`banner ${testResult.ok ? 'ok' : 'err'}`}><Icon n={testResult.ok ? 'check' : 'x'} size={16} /><div><b>{testResult.ok ? 'API is working' : 'API ने error लौटाया'}</b><span>HTTP {testResult.status} · {testResult.time} ms</span></div></div>}
      {!testResult.error && <div className="response-meta"><span>{testResult.status}</span><span>{testResult.time} ms</span><span>{fmtSize(testResult.size)}</span><span>{testResult.contentType.split(';')[0]}</span><span>via {testResult.via}</span></div>}
      <pre className="response-code">{testResult.error ? testResult.error : (prettyBody(testResult.body) || '(Empty response)')}</pre>
      <div className="response-actions">
        {!testResult.error && <button className="btn sm" onClick={() => copyText(prettyBody(testResult.body), 'Response copy हो गया')}><Icon n="copy" size={14} />Copy Response</button>}
        <button className="btn sm" onClick={() => copyText(builtUrl, 'Test URL copy हो गया')}><Icon n="link" size={14} />Copy URL</button>
        <button className="btn sm" onClick={() => window.open(builtUrl, '_blank', 'noopener')}><Icon n="globe" size={14} />Open</button>
        <button className="btn sm red" onClick={() => setTestResult(null)}><Icon n="x" size={14} />Clear</button>
      </div>
    </div>}

    {history.length > 0 && <div className="history">
      <div className="history-head"><b>Recent tests</b><button className="mini-btn" onClick={() => { setHistory([]); try { localStorage.removeItem('ac_test_history'); } catch {} }}>Clear</button></div>
      {history.map((h, i) => <button key={i} className="history-item" onClick={() => { setTestBase(h.base); setTestParam(h.param); setTestValue(h.value); setTestResult(null); }}>
        <i className={h.ok ? 'dot ok' : 'dot err'} /><span>{h.param ? `?${h.param}=${h.value}` : '(no query)'}</span><small>{h.base.replace(/^https?:\/\//, '').slice(0, 32)}</small><em>{h.status || 'ERR'}</em>
      </button>)}
    </div>}

    <p className="tester-note">Browser से request पहले सीधे जाती है; CORS block हो तो अपने आप server proxy से try होती है। Response preview 50 KB तक दिखेगा।</p>
  </section>;

  const showLogin = !isConnected && !guest;

  return <div className="app">
    {status.msg && <div className={`toast ${status.type}`} onClick={() => setStatus({ type: '', msg: '' })} role="status">{status.msg}</div>}

    <header className="header">
      <div className="brand"><BrandMark /><div><h1>APIs Cloner</h1><small>Cloudflare Management Studio</small></div></div>
      <div className="header-right">
        <span className="owner-badge"><span className="owner-dot" />{isConnected ? 'Connected' : 'Owner'} <b>Anand Singh</b></span>
        <button className={`menu-toggle${menuOpen ? ' open' : ''}`} onClick={() => setMenuOpen(v => !v)} aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen}><Icon n={menuOpen ? 'x' : 'menu'} size={22} /></button>
      </div>
    </header>
    {menuOpen && <div className="menu-backdrop" onClick={() => setMenuOpen(false)}>
      <aside className="menu-drawer" onClick={e => e.stopPropagation()}>
        <div className="menu-drawer-head"><div><b>Control Menu</b><small>{isConnected ? 'Cloudflare account connected' : 'Guest mode'}</small></div><button className="menu-close" onClick={() => setMenuOpen(false)} aria-label="Close menu"><Icon n="x" /></button></div>
        <div className="menu-links">
          {NAV_ITEMS.map(item => <button key={item.id} className={`menu-link${activeTab === item.id ? ' active' : ''}`} onClick={() => { setActiveTab(item.id); setMenuOpen(false); if (item.id === 'test') setTestResult(null); if (editingWorker) setEditingWorker(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><Icon n={item.icon} size={18} /><span>{item.label}</span>{item.id === 'all' && <small>{workers.length}</small>}</button>)}
        </div>
        <div className="menu-actions">
          <button className="btn sm block" onClick={() => { setThemeOpen(true); setMenuOpen(false); }}><Icon n="palette" size={15} />Change Theme</button>
          {isConnected && <button onClick={() => { disconnect(); setMenuOpen(false); }} className="btn logout block"><Icon n="logout" size={15} />Disconnect Cloudflare</button>}
          {!isConnected && guest && <button onClick={() => { setGuest(false); setMenuOpen(false); }} className="btn logout block"><Icon n="back" size={15} />Login</button>}
        </div>
      </aside>
    </div>}

    <main className="stage">
      {showLogin ? <section className="card login-card">
        <BrandMark big />
        <h3 className="center-title">Connect Cloudflare</h3>
        <p className="muted center-copy">अपने Cloudflare account को सुरक्षित तरीके से connect करें।</p>
        <label className="field-label" htmlFor="cf-token">API Token</label>
        <input id="cf-token" className="input" type="password" placeholder="Cloudflare API Token" value={token} onChange={e => setToken(e.target.value)} autoComplete="off" />
        <label className="field-label" htmlFor="cf-account">Account ID</label>
        <input id="cf-account" className="input" type="text" placeholder="Cloudflare Account ID" value={accountId} onChange={e => setAccountId(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') handleConnect(); }} autoComplete="off" autoCapitalize="off" spellCheck={false} />
        <button onClick={handleConnect} disabled={loading} className="btn block"><Icon n="lock" size={16} />{loading ? 'Connecting...' : 'Connect & Save'}</button>
        <div className="divider"><span>या</span></div>
        <button onClick={() => { setGuest(true); setActiveTab('test'); }} className="btn sm block"><Icon n="flask" size={15} />Login के बिना API Tester खोलें</button>
      </section>
      : !isConnected && guest ? testerView
      : editingWorker ? <section className="card">
        <div className="editor-head">
          <h3><span className="ico"><Icon n="edit" size={16} /></span>{editingWorker}</h3>
          <div className="editor-tools">
            <button onClick={() => copyText(code, 'Code copy हो गया')} className="btn sm"><Icon n="copy" size={14} />Copy</button>
            <button onClick={() => setEditingWorker(null)} className="btn sm"><Icon n="x" size={14} />Close</button>
          </div>
        </div>
        <textarea className="code" value={code} onChange={e => setCode(e.target.value)} spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off" />
        <button onClick={handleDeploy} className="btn block"><Icon n="zap" size={16} />Save &amp; Deploy</button>
      </section>
      : activeTab === 'cloud' ? cloudView
      : activeTab === 'test' ? testerView
      : activeTab === 'create' ? <>
        <section className="card">
          <h3><span className="ico"><Icon n="plus" size={16} /></span>Create New Worker</h3>
          <div className="create-grid">
            <div><label className="field-label" htmlFor="worker-name">Worker Name</label><input id="worker-name" className="input" placeholder="my-api-worker" value={newWorkerName} onChange={e => setNewWorkerName(e.target.value.toLowerCase())} autoCapitalize="off" spellCheck={false} /></div>
            <div><label className="field-label" htmlFor="worker-category">Category</label><select id="worker-category" className="input" value={newCategory} onChange={e => setNewCategory(e.target.value)}><option value="api">API</option><option value="tools">Tools</option><option value="other">Other</option></select></div>
          </div>
          <button className="btn block" onClick={handleCreateWorker}><Icon n="plus" size={16} />Create Worker</button>
        </section>
        {subdomainCard}
      </> : <>
        {activeTab === 'all' && subdomainCard}
        <section className="card">
          <div className="workers-title"><h3><span className="ico"><Icon n="list" size={16} /></span>Workers &amp; APIs</h3><span className="count">{filteredWorkers.length} / {workers.length}</span></div>
          <div className="search-wrap"><Icon n="search" size={18} /><input aria-label="Search workers and API URLs" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by worker name or URL..." /><button aria-label="Clear search" onClick={() => setSearch('')}><Icon n="x" size={15} /></button></div>
          <div className="filter-summary">{activeTab === 'all' ? 'All categories' : `${activeTab === 'api' ? 'APIs' : activeTab === 'tools' ? 'Tools' : 'Other'} category`} · {filteredWorkers.length} results</div>
          {filteredWorkers.length === 0 ? <div className="empty">{workers.length ? 'इस category में कोई match नहीं मिला। Search बदलकर देखें।' : 'अभी कोई Worker नहीं है। नीचे Create से पहला Worker बनाएं।'}</div> : filteredWorkers.map(worker => <article key={worker.id} className="worker">
            <div className="worker-top"><div className="name"><Icon n="zap" size={16} />{worker.id}</div><select aria-label={`${worker.id} category`} className="category-chip" value={categories[worker.id] || 'other'} onChange={e => setWorkerCategory(worker.id, e.target.value)}><option value="api">API</option><option value="tools">Tools</option><option value="other">Other</option></select></div>
            {workerUrl(worker.id)
              ? <a href={workerUrl(worker.id)} target="_blank" rel="noreferrer"><Icon n="link" size={13} />{workerUrl(worker.id)}</a>
              : <span className="no-url"><Icon n="link" size={13} />Set workers.dev subdomain to show URL</span>}
            <div className="actions">
              <button onClick={() => openTester(worker.id)} className="btn sm test-worker"><Icon n="flask" size={14} />Test</button>
              <button onClick={() => handleEdit(worker.id)} className="btn sm"><Icon n="edit" size={14} />Edit</button>
              <button onClick={() => copyText(workerUrl(worker.id), 'API URL copy हो गया')} disabled={!workerUrl(worker.id)} className="btn sm"><Icon n="copy" size={14} />Copy</button>
              <button onClick={() => handleDownload(worker.id)} className="btn sm blue"><Icon n="download" size={14} />Save</button>
              <button onClick={() => handleDelete(worker.id)} className="btn sm red"><Icon n="trash" size={14} />Delete</button>
            </div>
          </article>)}
        </section>
      </>}
    </main>

    <footer className="app-footer"><span className="footer-brand">APIs Cloner</span><span>Designed &amp; managed by <b>Anand Singh</b></span><span className="footer-status"><i />Premium API Studio</span></footer>

    {themeOpen && <div className="sheet-back" onClick={() => setThemeOpen(false)}>
      <div className="sheet" role="dialog" aria-label="Choose theme" onClick={e => e.stopPropagation()}>
        <div className="sheet-head"><div><h3>Choose Theme</h3><p>5 premium themes — आपकी पसंद save रहेगी</p></div><button className="btn sm icon-only" aria-label="Close" onClick={() => setThemeOpen(false)}><Icon n="x" size={16} /></button></div>
        <div className="theme-grid">
          {THEMES.map(t => <button key={t.id} className={`theme-opt${theme === t.id ? ' selected' : ''}`} onClick={() => { setTheme(t.id); setStatus({ type: 'success', msg: `${t.name} theme लग गई` }); }}>
            <span className="theme-preview" style={{ background: t.sw[0] }}>
              <i style={{ background: t.sw[1] }} /><i style={{ background: t.sw[2] }} /><i className="bar" style={{ background: t.sw[1] }} />
            </span>
            <b>{t.name}</b><small>{t.tag}</small>
            {theme === t.id && <span className="theme-check"><Icon n="check" size={13} /></span>}
          </button>)}
        </div>
      </div>
    </div>}
  </div>;
}

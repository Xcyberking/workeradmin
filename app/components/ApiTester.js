'use client';

import { useEffect, useMemo, useState } from 'react';
import Icon from './Icons';
import { testApi } from '../actions';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'];
const DEFAULT_BASE = 'https://postalcodeapi.cyberkingapi.workers.dev/';
const SAMPLE_PINS = ['110001', '400001', '560001', '700001', '226001'];

const fmtSize = (n) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / (1024 * 1024)).toFixed(2)} MB`);
const prettyBody = (text) => { try { return JSON.stringify(JSON.parse(text), null, 2); } catch { return text; } };
const methodClass = (m) => `m-badge m-${String(m || 'GET').toLowerCase()}`;

const isCfNotHere = (text) => {
  const s = String(text || '');
  return s.includes('There is nothing here yet') && (s.includes('workers.cloudflare.com') || s.includes('<title>Page not found</title>'));
};

const normalizeInputUrl = (raw) => {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|\?|$)/i.test(s)) return `https://${s}`;
  return s;
};

export default function ApiTester({
  initialBase = '',
  initialKey = 0,
  workers = [],
  subdomain = '',
  onCopy,
  onNotify,
  onFixRoute,
  onDiagnose,
  onOpenCode,
}) {
  const [baseUrl, setBaseUrl] = useState(initialBase || DEFAULT_BASE);
  const [method, setMethod] = useState('GET');
  const [reqTab, setReqTab] = useState('params');
  const [resTab, setResTab] = useState('pretty');
  const [params, setParams] = useState([{ id: 1, key: '', value: '', enabled: true }]);
  const [headers, setHeaders] = useState([{ id: 1, key: '', value: '', enabled: true }]);
  const [body, setBody] = useState('');
  const [showBase, setShowBase] = useState(false);
  const [showFinalUrl, setShowFinalUrl] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [nextId, setNextId] = useState(2);

  useEffect(() => {
    if (initialBase) {
      setBaseUrl(initialBase);
      setParams([{ id: 1, key: '', value: '', enabled: true }]);
      setNextId(2);
      setResult(null);
    }
  }, [initialBase, initialKey]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('ac_test_history') || '[]');
      if (Array.isArray(saved)) setHistory(saved);
    } catch {}
  }, []);

  const builtUrl = useMemo(() => {
    const raw = normalizeInputUrl(baseUrl);
    if (!raw) return '';
    try {
      const u = new URL(raw);
      params.forEach(p => {
        const k = p.key.trim();
        if (!p.enabled || !k) return;
        // Never overwrite an existing query param from the pasted URL with an empty draft value
        if (p.value === '' && u.searchParams.has(k)) return;
        u.searchParams.set(k, p.value);
      });
      return u.toString();
    } catch {
      return '';
    }
  }, [baseUrl, params]);

  const activeHeaders = useMemo(() => {
    const map = {};
    headers.forEach(h => {
      if (h.enabled && h.key.trim()) map[h.key.trim()] = h.value;
    });
    return map;
  }, [headers]);

  const curlCommand = useMemo(() => {
    if (!builtUrl) return '';
    const parts = [`curl -X ${method} "${builtUrl}"`];
    Object.entries(activeHeaders).forEach(([k, v]) => {
      parts.push(`-H "${k}: ${v}"`);
    });
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && body.trim()) {
      const escaped = body.trim().replace(/'/g, "'\\''");
      parts.push(`-d '${escaped}'`);
    }
    return parts.join(' \\\n  ');
  }, [builtUrl, method, activeHeaders, body]);

  const saveHistory = (entry) => {
    setHistory(prev => {
      const filtered = prev.filter(h => !(h.base === entry.base && h.method === entry.method && h.query === entry.query));
      const next = [entry, ...filtered].slice(0, 10);
      try { localStorage.setItem('ac_test_history', JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const matchedWorker = useMemo(() => {
    try {
      const host = new URL(normalizeInputUrl(baseUrl)).hostname;
      if (subdomain && host.endsWith(`.${subdomain}.workers.dev`)) {
        return host.slice(0, -(subdomain.length + 13));
      }
    } catch {}
    return '';
  }, [baseUrl, subdomain]);

  const runTest = async (opts = {}) => {
    const forceProxy = Boolean(opts?.forceProxy);
    if (!builtUrl) {
      setResult({ error: 'Enter a valid HTTP or HTTPS base URL (for example https://example.workers.dev/).' });
      return;
    }
    let parsed;
    try { parsed = new URL(builtUrl); } catch {
      setResult({ error: 'The URL format is invalid.' });
      return;
    }
    if (!['https:', 'http:'].includes(parsed.protocol)) {
      setResult({ error: 'Only HTTP and HTTPS protocols are supported.' });
      return;
    }

    setLoading(true);
    setResult(null);
    const hasBody = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && Boolean(body.trim());
    const reqHeaders = { ...activeHeaders };
    if (hasBody && !Object.keys(reqHeaders).some(k => k.toLowerCase() === 'content-type')) {
      reqHeaders['Content-Type'] = 'application/json';
    }

    const started = performance.now();
    let nextResult;
    if (!forceProxy) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 20000);
        const response = await fetch(parsed.toString(), {
          method,
          headers: reqHeaders,
          body: hasBody ? body : undefined,
          signal: controller.signal,
        });
        clearTimeout(timer);
        const text = method === 'HEAD' ? '' : await response.text();
        const resHeaders = {};
        response.headers.forEach((v, k) => { resHeaders[k] = v; });
        nextResult = {
          status: response.status,
          statusText: response.statusText || '',
          ok: response.ok,
          time: Math.round(performance.now() - started),
          contentType: response.headers.get('content-type') || 'unknown',
          headers: resHeaders,
          size: new Blob([text]).size,
          via: 'Direct',
          isCfPlaceholder: isCfNotHere(text),
          body: text.length > 60000 ? text.slice(0, 60000) + '\n\n[Truncated at 60 KB]' : text,
        };
      } catch {
        nextResult = null;
      }
    }

    if (!nextResult) {
      const proxied = await testApi(parsed.toString(), method, body, reqHeaders);
      nextResult = proxied.success
        ? {
            status: proxied.status,
            statusText: proxied.statusText || '',
            ok: proxied.ok,
            time: proxied.time,
            contentType: proxied.contentType || 'unknown',
            headers: proxied.headers || {},
            size: proxied.size,
            via: 'Edge Proxy',
            isCfPlaceholder: Boolean(proxied.isCfPlaceholder || isCfNotHere(proxied.body)),
            body: proxied.body,
          }
        : { error: proxied.message || 'Request failed.' };
    }

    setResult(nextResult);
    setLoading(false);
    setResTab('pretty');

    const querySummary = parsed.search || '';
    saveHistory({
      base: baseUrl.trim(),
      method,
      query: querySummary,
      params: params.filter(p => p.enabled && p.key.trim()),
      status: nextResult.error ? 0 : nextResult.status,
      ok: !nextResult.error && nextResult.ok,
      time: nextResult.time || 0,
      at: Date.now(),
    });
  };

  const applySamplePin = (pin) => {
    setParams(prev => {
      const hasQ = prev.some(p => p.key.trim() === 'q');
      if (hasQ) return prev.map(p => (p.key.trim() === 'q' ? { ...p, value: pin, enabled: true } : p));
      return [{ id: nextId, key: 'q', value: pin, enabled: true }, ...prev];
    });
    setNextId(n => n + 1);
  };

  const resetAll = () => {
    setBaseUrl(DEFAULT_BASE);
    setMethod('GET');
    setParams([{ id: 1, key: 'q', value: '', enabled: true }]);
    setHeaders([{ id: 1, key: '', value: '', enabled: true }]);
    setBody('');
    setResult(null);
    setReqTab('params');
  };

  const downloadResponse = () => {
    if (!result || result.error) return;
    const isJson = (result.contentType || '').includes('json');
    const content = isJson ? prettyBody(result.body) : result.body;
    const blob = new Blob([content], { type: isJson ? 'application/json' : 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `api-response-${Date.now()}.${isJson ? 'json' : 'txt'}`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.('success', 'Response downloaded.');
  };

  const formatBodyJson = () => {
    try {
      setBody(JSON.stringify(JSON.parse(body), null, 2));
      onNotify?.('success', 'Request JSON formatted.');
    } catch {
      onNotify?.('error', 'Body is not valid JSON.');
    }
  };

  const responseHeadersList = Object.entries(result?.headers || {});
  const activeParamCount = params.filter(p => p.enabled && p.key.trim()).length;
  const activeHeaderCount = headers.filter(h => h.enabled && h.key.trim()).length;

  return (
    <section className="card tester-shell">
      <div className="section-head">
        <div className="section-title-group">
          <span className="ico-lg"><Icon n="flask" size={20} /></span>
          <div>
            <h2>API Endpoint Tester</h2>
            <p>Send live HTTP requests with custom params, headers, JSON body &amp; cURL export.</p>
          </div>
        </div>
        <button type="button" className="btn xs ghost" onClick={resetAll}>
          <Icon n="refresh" size={14} />Reset
        </button>
      </div>

      <div className="preset-row">
        <button
          type="button"
          className="chip"
          onClick={() => {
            setBaseUrl(DEFAULT_BASE);
            setMethod('GET');
            setParams([{ id: 1, key: 'q', value: '110001', enabled: true }]);
          }}
        >
          <Icon n="zap" size={13} />Postal Code API
        </button>
        {workers.length > 0 && subdomain && (
          <select
            className="chip-select"
            aria-label="Pick a Worker URL"
            value=""
            onChange={e => {
              if (!e.target.value) return;
              setBaseUrl(`https://${e.target.value}.${subdomain}.workers.dev/`);
              setParams([{ id: 1, key: '', value: '', enabled: true }]);
              setNextId(2);
              setResult(null);
            }}
          >
            <option value="">Load from Worker…</option>
            {workers.map(w => (
              <option key={w.id} value={w.id}>{w.id}</option>
            ))}
          </select>
        )}
        <div className="pin-group">
          {SAMPLE_PINS.map(pin => (
            <button
              key={pin}
              type="button"
              className={`chip subtle${params.some(p => p.key === 'q' && p.value === pin && p.enabled) ? ' on' : ''}`}
              onClick={() => applySamplePin(pin)}
            >
              {pin}
            </button>
          ))}
        </div>
      </div>

      <div className="request-bar">
        <select
          className={`method-select m-text-${method.toLowerCase()}`}
          value={method}
          onChange={e => setMethod(e.target.value)}
          aria-label="HTTP method"
        >
          {METHODS.map(m => <option key={m} value={m}>{m}</option>)}
        </select>

        <div className="url-input-wrap">
          <input
            className="url-input"
            type={showBase ? 'text' : 'password'}
            value={baseUrl}
            onChange={e => setBaseUrl(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') runTest(); }}
            placeholder="https://your-worker.workers.dev/"
            autoCapitalize="off"
            spellCheck={false}
          />
          <button
            type="button"
            className="inline-icon-btn"
            onClick={() => setShowBase(v => !v)}
            title={showBase ? 'Hide URL' : 'Show URL'}
          >
            <Icon n={showBase ? 'eyeOff' : 'eye'} size={15} />
          </button>
          <button
            type="button"
            className="inline-icon-btn"
            onClick={() => onCopy?.(baseUrl.trim(), 'Base URL copied!')}
            title="Copy base URL"
          >
            <Icon n="copy" size={15} />
          </button>
        </div>

        <button type="button" className="btn send-btn" onClick={() => runTest()} disabled={loading}>
          <Icon n={loading ? 'refresh' : 'send'} size={15} className={loading ? 'spin' : ''} />
          <span>{loading ? 'Sending…' : 'Send'}</span>
        </button>
      </div>

      <div className="url-preview">
        <div className="url-preview-head">
          <span>Resolved Request URL</span>
          <div className="url-preview-tools">
            <button type="button" className="mini-btn" onClick={() => setShowFinalUrl(v => !v)}>
              <Icon n={showFinalUrl ? 'eyeOff' : 'eye'} size={12} />{showFinalUrl ? 'Hide' : 'Show'}
            </button>
            <button type="button" className="mini-btn" onClick={() => onCopy?.(builtUrl, 'Full URL copied!')}>
              <Icon n="copy" size={12} />URL
            </button>
            <button type="button" className="mini-btn" onClick={() => onCopy?.(curlCommand, 'cURL command copied!')}>
              <Icon n="terminal" size={12} />cURL
            </button>
          </div>
        </div>
        <code>{showFinalUrl ? (builtUrl || 'Enter a valid base URL') : '••••••••••••••••••••••••••••••••••••••••'}</code>
      </div>

      <div className="seg-tabs">
        <button type="button" className={reqTab === 'params' ? 'active' : ''} onClick={() => setReqTab('params')}>
          Params {activeParamCount > 0 && <em>{activeParamCount}</em>}
        </button>
        <button type="button" className={reqTab === 'headers' ? 'active' : ''} onClick={() => setReqTab('headers')}>
          Headers {activeHeaderCount > 0 && <em>{activeHeaderCount}</em>}
        </button>
        <button type="button" className={reqTab === 'body' ? 'active' : ''} onClick={() => setReqTab('body')}>
          Body {body.trim() && <em>•</em>}
        </button>
      </div>

      {reqTab === 'params' && (
        <div className="kv-panel">
          {params.map(p => (
            <div className="kv-row" key={p.id}>
              <input
                type="checkbox"
                checked={p.enabled}
                onChange={e => setParams(prev => prev.map(r => r.id === p.id ? { ...r, enabled: e.target.checked } : r))}
                aria-label="Enable parameter"
              />
              <input
                className="input kv-in"
                placeholder="key (e.g. q)"
                value={p.key}
                onChange={e => setParams(prev => prev.map(r => r.id === p.id ? { ...r, key: e.target.value } : r))}
              />
              <input
                className="input kv-in"
                placeholder="value (e.g. 110001)"
                value={p.value}
                onChange={e => setParams(prev => prev.map(r => r.id === p.id ? { ...r, value: e.target.value } : r))}
                onKeyDown={e => { if (e.key === 'Enter') runTest(); }}
              />
              <button
                type="button"
                className="inline-icon-btn danger-ico"
                onClick={() => setParams(prev => prev.length > 1 ? prev.filter(r => r.id !== p.id) : [{ id: p.id, key: '', value: '', enabled: true }])}
                aria-label="Remove param"
              >
                <Icon n="trash" size={14} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn xs ghost"
            onClick={() => { setParams(prev => [...prev, { id: nextId, key: '', value: '', enabled: true }]); setNextId(n => n + 1); }}
          >
            <Icon n="plus" size={13} />Add Parameter
          </button>
        </div>
      )}

      {reqTab === 'headers' && (
        <div className="kv-panel">
          <div className="quick-headers">
            <button
              type="button"
              className="mini-btn"
              onClick={() => {
                setHeaders(prev => [...prev.filter(h => h.key.trim()), { id: nextId, key: 'Content-Type', value: 'application/json', enabled: true }]);
                setNextId(n => n + 1);
              }}
            >+ JSON Content-Type</button>
            <button
              type="button"
              className="mini-btn"
              onClick={() => {
                setHeaders(prev => [...prev.filter(h => h.key.trim()), { id: nextId, key: 'Authorization', value: 'Bearer ', enabled: true }]);
                setNextId(n => n + 1);
              }}
            >+ Bearer Auth</button>
          </div>
          {headers.map(h => (
            <div className="kv-row" key={h.id}>
              <input
                type="checkbox"
                checked={h.enabled}
                onChange={e => setHeaders(prev => prev.map(r => r.id === h.id ? { ...r, enabled: e.target.checked } : r))}
                aria-label="Enable header"
              />
              <input
                className="input kv-in"
                placeholder="Header name"
                value={h.key}
                onChange={e => setHeaders(prev => prev.map(r => r.id === h.id ? { ...r, key: e.target.value } : r))}
              />
              <input
                className="input kv-in"
                placeholder="Header value"
                value={h.value}
                onChange={e => setHeaders(prev => prev.map(r => r.id === h.id ? { ...r, value: e.target.value } : r))}
              />
              <button
                type="button"
                className="inline-icon-btn danger-ico"
                onClick={() => setHeaders(prev => prev.length > 1 ? prev.filter(r => r.id !== h.id) : [{ id: h.id, key: '', value: '', enabled: true }])}
                aria-label="Remove header"
              >
                <Icon n="trash" size={14} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn xs ghost"
            onClick={() => { setHeaders(prev => [...prev, { id: nextId, key: '', value: '', enabled: true }]); setNextId(n => n + 1); }}
          >
            <Icon n="plus" size={13} />Add Header
          </button>
        </div>
      )}

      {reqTab === 'body' && (
        <div className="body-panel">
          <div className="body-tools">
            <span className="muted-sm">
              {['GET', 'HEAD'].includes(method)
                ? `Note: ${method} requests typically do not send a body.`
                : 'JSON or raw text payload'}
            </span>
            <button type="button" className="mini-btn" onClick={formatBodyJson}>Format JSON</button>
          </div>
          <textarea
            className="code-area"
            value={body}
            onChange={e => setBody(e.target.value)}
            placeholder={'{\n  "key": "value"\n}'}
            spellCheck={false}
          />
        </div>
      )}

      {result && (
        <div className="response-box">
          {result.error ? (
            <div className="status-banner err">
              <span className="sb-ico"><Icon n="x" size={15} /></span>
              <div>
                <strong>Request Failed</strong>
                <span>{result.error}</span>
              </div>
            </div>
          ) : (
            <div className={`status-banner ${result.ok ? 'ok' : 'err'}`}>
              <span className="sb-ico"><Icon n={result.ok ? 'check' : 'warning'} size={15} /></span>
              <div>
                <strong>{result.ok ? 'Endpoint Healthy' : 'Error Response'} · HTTP {result.status} {result.statusText}</strong>
                <span>Completed in {result.time} ms via {result.via}</span>
              </div>
              <div className="res-pills">
                <span>{fmtSize(result.size)}</span>
                <span>{(result.contentType || '').split(';')[0] || 'text'}</span>
              </div>
            </div>
          )}

          {result.isCfPlaceholder && (
            <div className="inline-banner warning">
              <Icon n="warning" size={16} />
              <span>
                <b>Cloudflare &ldquo;There is nothing here yet&rdquo; detected!</b> Either this Worker&rsquo;s <code>workers.dev</code> route is disabled, the account subdomain isn&rsquo;t initialized, or the new route is still propagating (15–60s).
              </span>
              {onFixRoute && matchedWorker && (
                <button
                  type="button"
                  className="btn xs"
                  onClick={async () => {
                    const ok = await onFixRoute(matchedWorker);
                    if (ok) setTimeout(() => runTest(), 1200);
                  }}
                >
                  <Icon n="zap" size={12} />Enable Route &amp; Retry
                </button>
              )}
            </div>
          )}

          {!result.error && result.status === 404 && !result.isCfPlaceholder && (
            <div className="inline-banner warning">
              <Icon n="warning" size={16} />
              <span>
                <b>HTTP 404 Not Found:</b> The endpoint responded with 404. Double-check the URL path, trailing slash, or query parameters (tap <b>Show</b> on the URL above to inspect it).
              </span>
              <div className="row-btns">
                <button type="button" className="btn xs ghost" onClick={() => { setShowBase(true); setShowFinalUrl(true); }}>
                  <Icon n="eye" size={12} />Reveal URL
                </button>
                <button type="button" className="btn xs" onClick={() => runTest()}>
                  <Icon n="refresh" size={12} />Retry
                </button>
                {matchedWorker && onDiagnose && (
                  <button type="button" className="btn xs ghost" onClick={() => onDiagnose(matchedWorker)}>
                    <Icon n="shield" size={12} />Diagnose
                  </button>
                )}
              </div>
            </div>
          )}

          {!result.error && [500, 502, 503, 504].includes(result.status) && !result.isCfPlaceholder && (
            <div className="inline-banner warning">
              <Icon n="warning" size={16} />
              <span>
                <b>HTTP {result.status} {result.status === 502 ? 'Bad Gateway' : result.status === 504 ? 'Gateway Timeout' : 'Server Error'}:</b>{' '}
                Your Worker route is live, and the response below came from the target endpoint.
              </span>
              <div className="row-btns">
                <button type="button" className="btn xs" onClick={() => runTest()}>
                  <Icon n="refresh" size={12} />Retry
                </button>
                {result.via !== 'Edge Proxy' && (
                  <button type="button" className="btn xs ghost" onClick={() => runTest({ forceProxy: true })}>
                    <Icon n="globe" size={12} />Try Edge Proxy
                  </button>
                )}
                {matchedWorker && onDiagnose && (
                  <button type="button" className="btn xs ghost" onClick={() => onDiagnose(matchedWorker)}>
                    <Icon n="shield" size={12} />Diagnose
                  </button>
                )}
                {matchedWorker && onOpenCode && (
                  <button type="button" className="btn xs ghost" onClick={() => onOpenCode(matchedWorker)}>
                    <Icon n="code" size={12} />Edit Code
                  </button>
                )}
              </div>
            </div>
          )}

          {!result.error && (
            <>
              <div className="res-toolbar">
                <div className="seg-tabs mini">
                  <button type="button" className={resTab === 'pretty' ? 'active' : ''} onClick={() => setResTab('pretty')}>Pretty</button>
                  <button type="button" className={resTab === 'raw' ? 'active' : ''} onClick={() => setResTab('raw')}>Raw</button>
                  <button type="button" className={resTab === 'headers' ? 'active' : ''} onClick={() => setResTab('headers')}>
                    Headers <em>{responseHeadersList.length}</em>
                  </button>
                </div>
                <div className="res-actions">
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => onCopy?.(resTab === 'raw' ? result.body : prettyBody(result.body), 'Response copied!')}
                  >
                    <Icon n="copy" size={12} />Copy
                  </button>
                  <button type="button" className="mini-btn" onClick={downloadResponse}>
                    <Icon n="download" size={12} />Save
                  </button>
                  <button type="button" className="mini-btn" onClick={() => setResult(null)}>
                    <Icon n="x" size={12} />Clear
                  </button>
                </div>
              </div>

              {resTab === 'headers' ? (
                <div className="headers-table">
                  {responseHeadersList.length === 0 ? (
                    <div className="empty-sm">No response headers exposed.</div>
                  ) : responseHeadersList.map(([k, v]) => (
                    <div className="header-kv" key={k}>
                      <b>{k}</b>
                      <span>{v}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <pre className="response-pre">
                  {resTab === 'pretty'
                    ? (prettyBody(result.body) || '(Empty response body)')
                    : (result.body || '(Empty response body)')}
                </pre>
              )}
            </>
          )}
        </div>
      )}

      {history.length > 0 && (
        <div className="history-box">
          <div className="history-head">
            <b>Recent Requests</b>
            <button
              type="button"
              className="mini-btn"
              onClick={() => { setHistory([]); try { localStorage.removeItem('ac_test_history'); } catch {} }}
            >
              Clear history
            </button>
          </div>
          <div className="history-list">
            {history.map((h, i) => (
              <button
                key={`${h.at || i}-${i}`}
                type="button"
                className="history-item"
                onClick={() => {
                  setBaseUrl(h.base);
                  setMethod(h.method || 'GET');
                  if (Array.isArray(h.params) && h.params.length) {
                    setParams(h.params.map((p, idx) => ({ ...p, id: idx + 1, enabled: true })));
                    setNextId(h.params.length + 1);
                  } else {
                    setParams([{ id: 1, key: '', value: '', enabled: true }]);
                    setNextId(2);
                  }
                  setResult(null);
                }}
              >
                <span className={methodClass(h.method)}>{h.method || 'GET'}</span>
                <span className={`dot ${h.ok ? 'ok' : 'err'}`} />
                <span className="h-query">{h.query || '/'}</span>
                <small className="h-time">{h.time ? `${h.time}ms` : ''}</small>
                <em className={h.ok ? 'ok-txt' : 'err-txt'}>{h.status || 'ERR'}</em>
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="tester-note">
        Requests run directly from your browser first and automatically fall back to the SSRF-protected Edge Proxy when CORS blocks a response.
      </p>
    </section>
  );
}

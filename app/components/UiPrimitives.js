'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from './Icons';

export function BrandMark({ size = 'sm' }) {
  return (
    <div className={`brand-mark ${size}`} aria-hidden="true">
      <span className="bm-ring bm-r1" />
      <span className="bm-ring bm-r2" />
      <span className="bm-core">
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}

export function Toast({ status, onClose }) {
  if (!status?.msg) return null;
  const iconMap = { success: 'check', error: 'warning', warning: 'warning', info: 'info' };
  return (
    <div className={`toast ${status.type || 'info'}`} role="status" aria-live="polite">
      <span className="toast-ico">
        <Icon n={iconMap[status.type] || 'info'} size={15} />
      </span>
      <span className="toast-msg">{status.msg}</span>
      <button type="button" className="toast-x" onClick={onClose} aria-label="Dismiss notification">
        <Icon n="x" size={14} />
      </button>
    </div>
  );
}

export function DiagnoseModal({ data, workerName, busy = false, onClose, onEnableRoute, onRetest }) {
  if (!data && !busy) return null;
  const needsFix = Boolean(data && (!data.routeEnabled || data.isCfPlaceholder));
  return (
    <div className="modal-back" onClick={() => !busy && onClose?.()}>
      <div className="modal-card modal-wide" role="dialog" aria-modal="true" aria-label="Worker Diagnostics" onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <div className={`modal-icon ${needsFix ? 'warn' : ''}`}>
            <Icon n={busy ? 'refresh' : (needsFix ? 'warning' : 'check')} size={20} className={busy ? 'spin' : ''} />
          </div>
          <div>
            <h3>Worker Diagnostics</h3>
            <p className="modal-sub">Health check for <code>{workerName}</code></p>
          </div>
        </div>

        {busy && !data ? (
          <div className="empty-sm">Running Cloudflare route &amp; edge probe…</div>
        ) : (
          <div className="diag-list">
            {(data?.checks || []).map(c => (
              <div className={`diag-item ${c.ok ? 'ok' : 'fail'}`} key={c.id}>
                <span className="diag-ico"><Icon n={c.ok ? 'check' : 'x'} size={13} /></span>
                <div>
                  <b>{c.label}</b>
                  <small>{c.detail}</small>
                </div>
              </div>
            ))}
          </div>
        )}

        {data?.isCfPlaceholder && (
          <div className="info-note warn-note">
            <Icon n="warning" size={14} />
            <span>Cloudflare is serving the &ldquo;There is nothing here yet&rdquo; placeholder. Click <b>Enable Route</b> below and wait 15–60 seconds for edge propagation.</span>
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn ghost" disabled={busy} onClick={onClose}>Close</button>
          {onRetest && (
            <button type="button" className="btn ghost" disabled={busy} onClick={onRetest}>
              <Icon n="refresh" size={14} className={busy ? 'spin' : ''} />Re-check
            </button>
          )}
          {needsFix && onEnableRoute && (
            <button type="button" className="btn" disabled={busy} onClick={onEnableRoute}>
              <Icon n="zap" size={14} />Enable Route
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function ConfirmModal({ open, title, message, confirmLabel = 'Confirm', danger = false, busy = false, onCancel, onConfirm }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onCancel?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;
  return (
    <div className="modal-back" onClick={() => !busy && onCancel?.()}>
      <div className="modal-card" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
        <div className={`modal-icon ${danger ? 'danger' : ''}`}>
          <Icon n={danger ? 'warning' : 'info'} size={22} />
        </div>
        <h3>{title}</h3>
        <p>{message}</p>
        <div className="modal-actions">
          <button type="button" className="btn ghost" disabled={busy} onClick={onCancel}>Cancel</button>
          <button type="button" className={`btn ${danger ? 'danger-solid' : ''}`} disabled={busy} onClick={onConfirm}>
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function CloneModal({ sourceName, defaultCategory = 'api', busy = false, onCancel, onConfirm }) {
  const [targetName, setTargetName] = useState(sourceName ? `${sourceName}-copy` : '');
  const [category, setCategory] = useState(defaultCategory);
  const [copyEnv, setCopyEnv] = useState(true);

  useEffect(() => {
    if (sourceName) {
      setTargetName(`${sourceName}-clone`.slice(0, 63));
      setCategory(defaultCategory || 'api');
      setCopyEnv(true);
    }
  }, [sourceName, defaultCategory]);

  if (!sourceName) return null;

  const clean = targetName.trim().toLowerCase();
  const valid = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(clean) && clean !== sourceName;

  return (
    <div className="modal-back" onClick={() => !busy && onCancel?.()}>
      <div className="modal-card modal-wide" role="dialog" aria-modal="true" aria-label="Clone Worker" onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <div className="modal-icon accent">
            <Icon n="copy" size={20} />
          </div>
          <div>
            <h3>Clone Worker</h3>
            <p className="modal-sub">Duplicate all modules from <code>{sourceName}</code> into a brand-new Worker.</p>
          </div>
        </div>

        <label className="field-label" htmlFor="clone-target-name">New Worker Name</label>
        <input
          id="clone-target-name"
          className="input"
          value={targetName}
          onChange={e => setTargetName(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
          placeholder="my-cloned-api"
          autoCapitalize="off"
          spellCheck={false}
          maxLength={63}
          autoFocus
        />

        <label className="field-label" htmlFor="clone-category">Category</label>
        <select id="clone-category" className="input" value={category} onChange={e => setCategory(e.target.value)}>
          <option value="api">API</option>
          <option value="tools">Tools</option>
          <option value="other">Other</option>
        </select>

        <label className="check-row">
          <input type="checkbox" checked={copyEnv} onChange={e => setCopyEnv(e.target.checked)} />
          <span>Copy plain-text ENV variables from <code>{sourceName}</code></span>
        </label>

        <div className="info-note">
          <Icon n="info" size={14} />
          <span>The cloned Worker gets an enabled <code>workers.dev</code> route automatically. Encrypted secrets are never copied — re-add them in Hosting → ENV &amp; Secrets if needed.</span>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn ghost" disabled={busy} onClick={onCancel}>Cancel</button>
          <button
            type="button"
            className="btn"
            disabled={busy || !valid}
            onClick={() => onConfirm?.(clean, category, copyEnv)}
          >
            <Icon n={busy ? 'refresh' : 'copy'} size={15} />
            {busy ? 'Cloning…' : 'Clone & Deploy'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ThemeSheet({ open, themes, activeTheme, onSelect, onClose }) {
  if (!open) return null;
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Choose theme" onClick={e => e.stopPropagation()}>
        <div className="sheet-head">
          <div>
            <h3>Appearance</h3>
            <p>Pick a workspace theme — applied across every panel and saved automatically.</p>
          </div>
          <button type="button" className="btn icon-btn ghost" aria-label="Close theme picker" onClick={onClose}>
            <Icon n="x" size={17} />
          </button>
        </div>
        <div className="theme-grid">
          {themes.map(t => (
            <button
              key={t.id}
              type="button"
              className={`theme-opt${activeTheme === t.id ? ' selected' : ''}`}
              onClick={() => onSelect(t)}
            >
              <span className="theme-preview" style={{ background: t.sw[0] }}>
                <i style={{ background: t.sw[1] }} />
                <i style={{ background: t.sw[2] }} />
                <i className="bar" style={{ background: `linear-gradient(90deg, ${t.sw[1]}, ${t.sw[2]})` }} />
              </span>
              <span className="theme-meta">
                <b>{t.name}</b>
                <small>{t.tag}</small>
              </span>
              {activeTheme === t.id && (
                <span className="theme-check">
                  <Icon n="check" size={13} />
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function CodeEditor({
  fileName,
  workerName,
  value,
  initialValue,
  onChange,
  onSave,
  onClose,
  onCopy,
  onDownload,
  saving = false,
  compact = false,
}) {
  const [wrap, setWrap] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const gutterRef = useRef(null);
  const areaRef = useRef(null);

  const isDirty = initialValue !== undefined && value !== initialValue;

  const stats = useMemo(() => {
    const lines = value ? value.split('\n').length : 1;
    const bytes = new Blob([value || '']).size;
    const ext = (fileName || 'worker.js').split('.').pop().toLowerCase();
    const langMap = { js: 'JavaScript', mjs: 'ES Module', cjs: 'CommonJS', json: 'JSON', html: 'HTML', css: 'CSS', txt: 'Text' };
    return {
      lines,
      size: bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`,
      lang: langMap[ext] || ext.toUpperCase(),
    };
  }, [value, fileName]);

  const matchCount = useMemo(() => {
    if (!findQuery) return 0;
    try {
      const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return (value.match(new RegExp(escaped, 'gi')) || []).length;
    } catch {
      return 0;
    }
  }, [value, findQuery]);

  const lineNumbers = useMemo(() => {
    const count = Math.min(Math.max(stats.lines, 1), 5000);
    return Array.from({ length: count }, (_, i) => i + 1).join('\n');
  }, [stats.lines]);

  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (!saving && onSave) onSave();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      setFindOpen(v => !v);
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = value.substring(0, start) + '  ' + value.substring(end);
      onChange(next);
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + 2;
      });
    }
  };

  const handleFormatJson = () => {
    try {
      onChange(JSON.stringify(JSON.parse(value), null, 2));
    } catch {}
  };

  const jumpToMatch = () => {
    if (!findQuery || !areaRef.current) return;
    const el = areaRef.current;
    const lower = value.toLowerCase();
    const q = findQuery.toLowerCase();
    const from = el.selectionEnd || 0;
    let idx = lower.indexOf(q, from);
    if (idx === -1) idx = lower.indexOf(q, 0);
    if (idx !== -1) {
      el.focus();
      el.setSelectionRange(idx, idx + findQuery.length);
    }
  };

  return (
    <div className={`editor-shell${compact ? ' compact' : ''}`}>
      <div className="editor-topbar">
        <div className="editor-file">
          <span className="ico-pill"><Icon n="code" size={15} /></span>
          <div className="editor-title-wrap">
            <strong>
              {workerName ? `${workerName}` : (fileName || 'worker.js')}
              {isDirty && <span className="dirty-dot" title="Unsaved changes" />}
            </strong>
            <small>{fileName || 'worker.js'} · {stats.lang} · {stats.lines} lines · {stats.size}</small>
          </div>
        </div>
        <div className="editor-toolbar">
          {stats.lang === 'JSON' && (
            <button type="button" className="btn xs ghost" onClick={handleFormatJson} title="Format JSON">
              Format
            </button>
          )}
          <button
            type="button"
            className={`btn xs ghost${findOpen ? ' active-toggle' : ''}`}
            onClick={() => setFindOpen(v => !v)}
            title="Find (Ctrl+F)"
          >
            <Icon n="search" size={14} />
          </button>
          <button
            type="button"
            className={`btn xs ghost${wrap ? ' active-toggle' : ''}`}
            onClick={() => setWrap(v => !v)}
            title="Toggle word wrap"
          >
            <Icon n="wrap" size={14} />
          </button>
          {isDirty && initialValue !== undefined && (
            <button type="button" className="btn xs ghost" onClick={() => onChange(initialValue)} title="Revert changes">
              <Icon n="undo" size={14} />
            </button>
          )}
          {onCopy && (
            <button type="button" className="btn xs ghost" onClick={onCopy} title="Copy code">
              <Icon n="copy" size={14} />
            </button>
          )}
          {onDownload && (
            <button type="button" className="btn xs ghost" onClick={onDownload} title="Download file">
              <Icon n="download" size={14} />
            </button>
          )}
          {onClose && (
            <button type="button" className="btn xs ghost" onClick={onClose} title="Close editor">
              <Icon n="x" size={14} />
            </button>
          )}
        </div>
      </div>

      {findOpen && (
        <div className="editor-find">
          <Icon n="search" size={14} />
          <input
            value={findQuery}
            onChange={e => setFindQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') jumpToMatch(); }}
            placeholder="Find in code…"
            autoFocus
          />
          <span className="find-count">{findQuery ? `${matchCount} match${matchCount === 1 ? '' : 'es'}` : ''}</span>
          <button type="button" className="mini-btn" onClick={jumpToMatch} disabled={!matchCount}>Next</button>
          <button type="button" className="mini-btn" onClick={() => { setFindOpen(false); setFindQuery(''); }}>
            <Icon n="x" size={12} />
          </button>
        </div>
      )}

      <div className="editor-surface">
        {!wrap && (
          <pre ref={gutterRef} className="editor-gutter" aria-hidden="true">
            {lineNumbers}
          </pre>
        )}
        <textarea
          ref={areaRef}
          className={`editor-textarea${wrap ? ' wrap' : ''}`}
          value={value}
          onChange={e => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onScroll={e => {
            if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop;
          }}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap={wrap ? 'soft' : 'off'}
        />
      </div>

      <div className="editor-footer">
        <span className="editor-hint">
          {isDirty ? 'Unsaved changes · Press Ctrl/Cmd+S to deploy' : 'All changes synced · Tab inserts 2 spaces'}
        </span>
        {onSave && (
          <button type="button" className="btn sm" disabled={saving} onClick={onSave}>
            <Icon n={saving ? 'refresh' : 'zap'} size={15} />
            {saving ? 'Deploying…' : 'Save & Deploy'}
          </button>
        )}
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

/** 结构化二次确认：替代 window.confirm/prompt，能展示风险说明与可选/必填输入。 */
export type ConfirmConfig = {
  title: string;
  message: string;
  details?: string[];
  confirmText?: string;
  danger?: boolean;
  input?: { label: string; placeholder?: string; initial?: string; required?: boolean; maxLength?: number };
  onConfirm: (value: string) => void | Promise<void>;
};

export function ConfirmDialog({ config, onClose }: { config: ConfirmConfig; onClose: () => void }) {
  const [value, setValue] = useState(config.input?.initial || '');
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState('');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  async function confirm() {
    if (config.input?.required && !value.trim()) { setHint('请填写' + config.input.label); return; }
    setBusy(true);
    setHint('');
    try { await config.onConfirm(value.trim()); onClose(); }
    catch (e) { setHint(e instanceof Error ? e.message : String(e)); setBusy(false); }
  }

  return (
    <div className="modal-mask" onClick={() => { if (!busy) onClose(); }}>
      <div className="modal confirm-modal" role="dialog" aria-modal="true" aria-label={config.title} onClick={(e) => e.stopPropagation()}>
        <div className="modal-h"><h3>{config.title}</h3></div>
        <div className="modal-b">
          <p>{config.message}</p>
          {config.details?.length ? (
            <ul className="confirm-details">
              {config.details.map((d, i) => <li key={i}>{d}</li>)}
            </ul>
          ) : null}
          {config.input ? (
            <label className="fld">{config.input.label}
              <input type="text" value={value} maxLength={config.input.maxLength}
                placeholder={config.input.placeholder} autoFocus
                onChange={(e) => { setValue(e.target.value); setHint(''); }} />
            </label>
          ) : null}
          {hint ? <p className="error-box">{hint}</p> : null}
        </div>
        <div className="modal-f">
          <button type="button" disabled={busy} onClick={onClose}>取消</button>
          <button type="button" className={config.danger ? 'btn-danger' : 'btn-primary'} disabled={busy} onClick={() => void confirm()}>
            {busy ? '处理中…' : (config.confirmText || '确认')}
          </button>
        </div>
      </div>
    </div>
  );
}

/** 在页面里用 const { ask, dialog } = useConfirm()；ask() 发问，dialog 放到 JSX 末尾。 */
export function useConfirm() {
  const [config, setConfig] = useState<ConfirmConfig | null>(null);
  const ask = (next: ConfirmConfig) => setConfig(next);
  const dialog = config ? <ConfirmDialog config={config} onClose={() => setConfig(null)} /> : null;
  return { ask, dialog };
}

export function Kpi({ label, value, sub, accent }: { label: string; value: ReactNode; sub?: string; accent?: string }) {
  return (
    <div className="kpi">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value" style={accent ? { color: accent } : undefined}>{value}</div>
      {sub ? <div className="kpi-sub">{sub}</div> : null}
    </div>
  );
}

export function Panel({ title, extra, children }: { title: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="panel">
      <header className="panel-h">
        <h2>{title}</h2>
        {extra ? <div className="panel-extra">{extra}</div> : null}
      </header>
      <div className="panel-b">{children}</div>
    </section>
  );
}

export function ErrorMsg({ msg }: { msg: string }) {
  if (!msg) return null;
  return <div className="error-box">加载失败：{msg}</div>;
}

export function Empty({ text = '暂无数据' }: { text?: string }) {
  return <div className="empty">{text}</div>;
}

export function DaysTabs({ days, onChange, options = [7, 30, 90] }: { days: number; onChange: (d: number) => void; options?: number[] }) {
  return (
    <div className="tabs">
      {options.map((d) => (
        <button key={d} className={'tab' + (d === days ? ' active' : '')} onClick={() => onChange(d)}>
          近 {d} 天
        </button>
      ))}
    </div>
  );
}

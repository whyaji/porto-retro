"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { IconType } from "react-icons";
import { TbAlertTriangle, TbChevronRight, TbCircleCheck, TbInfoCircle, TbRestore, TbX } from "react-icons/tb";
import { editLength, parseLength } from "@/lib/floor-plan/model/units";
import { useStudio } from "@/lib/floor-plan/store";
import { useTr } from "./i18n";

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(" ");

/* ---------- Buttons ---------- */

interface IconButtonProps {
  icon: IconType;
  label: string;
  /** Shortcut shown in the tooltip. */
  keys?: string;
  active?: boolean;
  disabled?: boolean;
  /** Shows the label next to the icon. */
  text?: string;
  className?: string;
  onClick(): void;
}

export function IconButton({ icon: Icon, label, keys, active, disabled, text, className, onClick }: IconButtonProps) {
  return (
    <button
      type="button" className={cx("fp-btn", active && "is-on", className)} onClick={onClick} disabled={disabled}
      aria-label={label} aria-pressed={active} data-tip={label} data-keys={keys}
    >
      <Icon aria-hidden />
      {text && <span>{text}</span>}
    </button>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T | null; options: [NoInfer<T>, string][]; onChange(v: NoInfer<T>): void; label: string;
}) {
  return (
    <div className="fp-segment" role="group" aria-label={label}>
      {options.map(([id, name]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{name}</button>
      ))}
    </div>
  );
}

/* ---------- Popover ---------- */

/** A panel next to its button. Fixed positioning, so scrolling bars cannot clip it. */
export function Popover({ trigger, children, label, width = 240, className, triggerClass }: {
  trigger: ReactNode; children: ReactNode | ((close: () => void) => ReactNode); label: string;
  width?: number; className?: string; triggerClass?: string;
}) {
  const [at, setAt] = useState<{ left: number; top?: number; bottom?: number; max: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setAt(null), []);

  useEffect(() => {
    if (!at) return;
    const away = (e: Event) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !button.current?.contains(t)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
      button.current?.focus();
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", key, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", key, true);
      window.removeEventListener("resize", close);
    };
  }, [at, close]);

  const toggle = () => {
    if (at || !button.current) return close();
    const r = button.current.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    const below = r.top < window.innerHeight / 2;
    setAt(below
      ? { left, top: r.bottom + 6, max: window.innerHeight - r.bottom - 16 }
      : { left, bottom: window.innerHeight - r.top + 6, max: r.top - 16 });
  };

  return (
    <>
      <button ref={button} type="button" className={triggerClass ?? "fp-btn"} aria-expanded={Boolean(at)} aria-label={label} data-tip={label} onClick={toggle}>
        {trigger}
      </button>
      {at && createPortal(
        <div ref={panel} className={cx("fp-pop", className)} role="dialog" aria-label={label} style={{ left: at.left, top: at.top, bottom: at.bottom, width, maxHeight: at.max }}>
          {typeof children === "function" ? children(close) : children}
        </div>,
        document.getElementById("fp-root") ?? document.body,
      )}
    </>
  );
}

/* ---------- Tooltip ---------- */

/** One tooltip for the whole app. Any element with `data-tip` gets it. */
export function Tooltip() {
  const [tip, setTip] = useState<{ text: string; keys?: string; x: number; y: number; above: boolean } | null>(null);
  useEffect(() => {
    let timer = 0;
    const show = (e: Event) => {
      window.clearTimeout(timer);
      const el = (e.target as Element).closest?.<HTMLElement>("[data-tip]");
      if (!el || (e instanceof PointerEvent && e.pointerType === "touch")) return setTip(null);
      if (e.type === "focusin" && !el.matches(":focus-visible")) return;
      timer = window.setTimeout(() => {
        if (!el.isConnected || el.getAttribute("aria-expanded") === "true") return;
        const r = el.getBoundingClientRect();
        const above = r.top > window.innerHeight - 90;
        setTip({
          text: el.dataset.tip!, keys: el.dataset.keys, above,
          x: Math.max(70, Math.min(window.innerWidth - 70, r.left + r.width / 2)), y: above ? r.top - 8 : r.bottom + 8,
        });
      }, 350);
    };
    const hide = () => {
      window.clearTimeout(timer);
      setTip(null);
    };
    document.addEventListener("pointerover", show);
    document.addEventListener("focusin", show);
    document.addEventListener("pointerdown", hide, true);
    document.addEventListener("keydown", hide, true);
    return () => {
      hide();
      document.removeEventListener("pointerover", show);
      document.removeEventListener("focusin", show);
      document.removeEventListener("pointerdown", hide, true);
      document.removeEventListener("keydown", hide, true);
    };
  }, []);
  if (!tip) return null;
  return (
    <div className="fp-tip" aria-hidden style={{ left: tip.x, top: tip.y, transform: `translate(-50%, ${tip.above ? "-100%" : "0"})` }}>
      {tip.text}
      {tip.keys && <kbd>{tip.keys}</kbd>}
    </div>
  );
}

/* ---------- Form fields ---------- */

export function Section({ title, children, open = true, action }: { title: string; children: ReactNode; open?: boolean; action?: ReactNode }) {
  return (
    <details className="fp-section" open={open}>
      <summary>
        <TbChevronRight aria-hidden />
        <span>{title}</span>
        {action}
      </summary>
      <div className="fp-section-body">{children}</div>
    </details>
  );
}

export function Row({ label, children, htmlFor, stack }: { label: string; children: ReactNode; htmlFor?: string; stack?: boolean }) {
  return (
    <div className={cx("fp-row", stack && "is-stack")}>
      {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <span className="fp-label">{label}</span>}
      <div className="fp-control">{children}</div>
    </div>
  );
}

/** Text box that keeps a draft while typing and commits on Enter or blur. */
function ValueInput({ id, label, shown, suffix, onText, onNudge }: {
  id?: string; label: string; shown: string | null; suffix?: string;
  onText(text: string): boolean; onNudge?(dir: 1 | -1, big: boolean): void;
}) {
  const tr = useTr();
  const [draft, setDraft] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const commit = (last: boolean) => {
    if (draft === null || draft === shown) return setDraft(null);
    const ok = onText(draft);
    setBad(!ok && !last);
    if (ok || last) setDraft(null);
  };
  return (
    <span className={cx("fp-value", bad && "is-bad")}>
      <input
        id={id} aria-label={id ? undefined : label} aria-invalid={bad || undefined} inputMode="decimal" autoComplete="off" spellCheck={false}
        value={draft ?? shown ?? ""} placeholder={shown === null ? tr("Mixed") : undefined}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          setDraft(e.target.value);
          setBad(false);
        }}
        onBlur={() => commit(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit(false);
          else if (e.key === "Escape" && draft !== null) {
            e.stopPropagation();
            setDraft(null);
            setBad(false);
          } else if (onNudge && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
            e.preventDefault();
            setDraft(null);
            onNudge(e.key === "ArrowUp" ? 1 : -1, e.shiftKey);
          }
        }}
      />
      {suffix && <i aria-hidden>{suffix}</i>}
    </span>
  );
}

/** A length in the project's unit. Accepts other units, such as 3.5m or 11'6". */
export function LengthField({ label, value, onCommit, min = 0, max = 1e6, step = 10, bare }: {
  label: string; value: number | null; onCommit(mm: number): void; min?: number; max?: number; step?: number; bare?: boolean;
}) {
  const id = useId();
  const unit = useStudio((s) => s.project.settings.units);
  const put = (mm: number) => onCommit(Math.min(max, Math.max(min, mm)));
  const input = (
    <ValueInput
      id={bare ? undefined : id} label={label} shown={value === null ? null : editLength(value, unit)} suffix={unit}
      onText={(text) => {
        const mm = parseLength(text, unit);
        if (mm === null) return false;
        put(mm);
        return true;
      }}
      onNudge={value === null ? undefined : (dir, big) => put(Math.round((value + dir * step * (big ? 10 : 1)) * 1000) / 1000)}
    />
  );
  return bare ? input : <Row label={label} htmlFor={id}>{input}</Row>;
}

export function NumberField({ label, value, onCommit, min = -1e6, max = 1e6, step = 1, suffix, digits = 1, bare }: {
  label: string; value: number | null; onCommit(v: number): void; min?: number; max?: number; step?: number; suffix?: string; digits?: number; bare?: boolean;
}) {
  const id = useId();
  const put = (v: number) => onCommit(Math.min(max, Math.max(min, v)));
  const input = (
    <ValueInput
      id={bare ? undefined : id} label={label} shown={value === null ? null : String(Number(value.toFixed(digits)))} suffix={suffix}
      onText={(text) => {
        const v = Number(text.trim().replace(",", "."));
        if (!text.trim() || !Number.isFinite(v)) return false;
        put(digits === 0 ? Math.round(v) : v);
        return true;
      }}
      onNudge={value === null ? undefined : (dir, big) => put(Number((value + dir * step * (big ? 5 : 1)).toFixed(4)))}
    />
  );
  return bare ? input : <Row label={label} htmlFor={id}>{input}</Row>;
}

export function TextField({ label, value, onCommit, placeholder, area, id: given }: {
  label: string; value: string; onCommit(v: string): void; placeholder?: string; area?: boolean; id?: string;
}) {
  const own = useId();
  const id = given ?? own;
  const [draft, setDraft] = useState<string | null>(null);
  const done = () => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };
  const props = {
    id, value: draft ?? value, placeholder, spellCheck: false, className: "fp-text",
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value), onBlur: done,
  };
  return (
    <Row label={label} htmlFor={id} stack={area}>
      {area ? <textarea rows={3} {...props} /> : <input {...props} autoComplete="off" onKeyDown={(e) => { if (e.key === "Enter") done(); }} />}
    </Row>
  );
}

export function SelectField({ label, value, options, onChange, bare }: {
  label: string; value: string | null; onChange(v: string): void; bare?: boolean;
  options: ([string, string] | { group: string; options: [string, string][] })[];
}) {
  const tr = useTr();
  const id = useId();
  const one = ([v, name]: [string, string]) => <option key={v} value={v}>{name}</option>;
  const input = (
    <select id={bare ? undefined : id} aria-label={bare ? label : undefined} className="fp-select" value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
      {value === null && <option value="" disabled>{tr("Mixed")}</option>}
      {options.map((o) => (Array.isArray(o) ? one(o) : <optgroup key={o.group} label={o.group}>{o.options.map(one)}</optgroup>))}
    </select>
  );
  return bare ? input : <Row label={label} htmlFor={id}>{input}</Row>;
}

export function Toggle({ label, value, onChange, disabled }: { label: string; value: boolean | null; onChange(v: boolean): void; disabled?: boolean }) {
  return (
    <label className="fp-toggle">
      <span>{label}</span>
      <input
        type="checkbox" role="switch" checked={value ?? false} disabled={disabled}
        ref={(el) => { if (el) el.indeterminate = value === null; }} onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

/** Live value while dragging, one undo step at the end. */
export function SliderField({ label, value, min, max, step, show, onLive, onDone }: {
  label: string; value: number; min: number; max: number; step: number; show(v: number): string; onLive(v: number): void; onDone?(): void;
}) {
  const id = useId();
  return (
    <Row label={label} htmlFor={id}>
      <span className="fp-slider">
        <input
          id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={show(value)}
          style={{ ["--at" as string]: `${((value - min) / (max - min)) * 100}%` }}
          onChange={(e) => onLive(Number(e.target.value))} onPointerUp={onDone} onKeyUp={onDone} onBlur={onDone}
        />
        <output>{show(value)}</output>
      </span>
    </Row>
  );
}

export function ColorField({ label, value, fallback, onLive, onDone, onReset, resetLabel }: {
  label: string; value: string | null; fallback: string; onLive(v: string): void; onDone(): void; onReset?(): void; resetLabel?: string;
}) {
  const id = useId();
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  // React's onChange fires on every step. The native event marks the end.
  const attach = useCallback((el: HTMLInputElement | null) => {
    if (!el) return;
    const end = () => done.current();
    el.addEventListener("change", end);
    return () => el.removeEventListener("change", end);
  }, []);
  return (
    <Row label={label} htmlFor={id}>
      <span className="fp-color">
        <input id={id} ref={attach} type="color" value={value ?? fallback} onChange={(e) => onLive(e.target.value)} />
        <code>{(value ?? fallback).toUpperCase()}</code>
        {onReset && value !== null && (
          <button type="button" className="fp-btn is-small" onClick={onReset} aria-label={resetLabel} data-tip={resetLabel}><TbRestore aria-hidden /></button>
        )}
      </span>
    </Row>
  );
}

export function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cx("fp-stat", strong && "is-strong")}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/* ---------- Dialog ---------- */

export function Modal({ title, children, footer, onClose, wide }: { title: string; children: ReactNode; footer?: ReactNode; onClose(): void; wide?: boolean }) {
  const tr = useTr();
  const id = useId();
  const show = useCallback((el: HTMLDialogElement | null) => {
    if (!el || el.open) return;
    el.showModal();
    // Start at the title, not on the close button
    el.querySelector("h2")?.focus();
  }, []);
  const root = document.getElementById("fp-root");
  if (!root) return null;
  return createPortal(
    <dialog
      ref={show} className={cx("fp-dialog", wide && "is-wide")} aria-labelledby={id} onClose={onClose}
      onPointerDown={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
    >
      <div className="fp-dialog-in">
        <header>
          <h2 id={id} tabIndex={-1}>{title}</h2>
          <form method="dialog"><button className="fp-btn" aria-label={tr("Close")}><TbX aria-hidden /></button></form>
        </header>
        <div className="fp-dialog-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
      <Toasts />
    </dialog>,
    root,
  );
}

/* ---------- Messages ---------- */

const TONE = { info: TbInfoCircle, error: TbAlertTriangle, success: TbCircleCheck };

/** Lives inside the open dialog when there is one, since a dialog covers the page. */
export function Toasts() {
  const tr = useTr();
  const toasts = useStudio((s) => s.toasts);
  const dismiss = useStudio((s) => s.dismiss);
  return (
    <div className="fp-toasts" role="status" aria-live="polite">
      {toasts.map((t) => {
        const Icon = TONE[t.tone];
        return (
          <div key={t.id} className={`is-${t.tone}`}>
            <Icon aria-hidden /><span>{tr(t.text)}</span>
            <button type="button" onClick={() => dismiss(t.id)} aria-label={tr("Dismiss")}><TbX aria-hidden /></button>
          </div>
        );
      })}
    </div>
  );
}

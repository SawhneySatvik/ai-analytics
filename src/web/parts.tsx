// The small pieces everything else is made of.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefCallback } from "react";

import { MASCOT, MASCOT_H, MASCOT_W } from "../lib/cards/frame";

const ICONS = {
  find: "M7 12.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11ZM11 11l3.5 3.5",
  again: "M13.6 6.5A6 6 0 1 0 14 8M14 2.5v4h-4",
  more: "M2 4h12M2 8h12M2 12h12",
  close: "M3.5 3.5l9 9M12.5 3.5l-9 9",
  back: "M10 2.5 4.5 8l5.5 5.5",
  up: "M8 13V3M3.5 7.5 8 3l4.5 4.5",
  down: "M8 3v10M3.5 8.5 8 13l4.5-4.5",
  save: "M8 2v8.5M4 7l4 4 4-4M2.5 14h11",
  copy: "M5.5 5.5h8v8h-8zM10.5 5.5v-3h-8v8h3",
  link: "M6.5 9.5l3-3M7 4.5l1.6-1.6a3.2 3.2 0 0 1 4.5 4.5L11.5 9M9 11.5l-1.6 1.6a3.2 3.2 0 0 1-4.5-4.5L4.5 7",
  folder: "M1.5 13V3h4.8l1.6 2h6.6v8z",
  play: "M4 2.5v11l9-5.5z",
  tick: "M2.5 8.5 6 12l7.5-8",
} as const;
export type IconName = keyof typeof ICONS;
export const Icon = ({ name }: { name: IconName }) => (
  <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
    <path d={ICONS[name]} />
  </svg>
);

/** The same pixels as on the cards. Its eyes are holes. */
export const Mascot = ({ className }: { className?: string }) => (
  <svg className={className} viewBox={`0 0 ${MASCOT_W} ${MASCOT_H}`} shapeRendering="crispEdges" aria-hidden="true">
    {MASCOT.flatMap((row, y) => [...row].map((c, x) => (c === "#" || c === ":" ? <rect key={`${x} ${y}`} x={x} y={y} width="1" height="1" fill="currentColor" opacity={c === ":" ? 0.5 : undefined} /> : null)))}
  </svg>
);

/** A command or a path. A click copies it. */
export function CopyThis({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(t);
  }, [copied]);
  // If the browser refuses, the text is still there to select.
  const copy = () => void navigator.clipboard.writeText(text).then(() => setCopied(true), () => {});
  return (
    <button type="button" className="button code" onClick={copy} aria-label={`Copy ${text}`}>
      <Icon name={copied ? "tick" : "copy"} /> {text}
    </button>
  );
}

/** One of a few, all in sight. Real radio buttons, so the arrow keys work. */
export function Segmented<T extends string>({ name, value, options, onChange, className = "" }: { name: string; value: T | null; options: { id: T; label: string; short?: string }[]; onChange: (id: T) => void; className?: string }) {
  return (
    <fieldset className={`segmented ${className}`}>
      <legend className="off">{name}</legend>
      {options.map((o) => (
        <label key={o.id}>
          <input type="radio" name={name} checked={value === o.id} onChange={() => onChange(o.id)} />
          <span title={o.short && o.label} aria-label={o.short && o.label}>
            {o.short ?? o.label}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** One of several, behind the control the system has for that. */
export function Select<T extends string>({ name, value, options, onChange, className = "" }: { name: string; value: T; options: { id: T; label: string; group?: string }[]; onChange: (id: T) => void; className?: string }) {
  return (
    <select className={`select ${className}`} aria-label={name} value={value} onChange={(e) => onChange(e.target.value as T)}>
      {[...Map.groupBy(options, (o) => o.group)].map(([group, all]) => {
        const items = all.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ));
        return group ? (
          <optgroup key={group} label={group}>
            {items}
          </optgroup>
        ) : (
          items
        );
      })}
    </select>
  );
}

/** The two above as one: every choice in sight where there is room, and one field on a phone. */
export function Choice<T extends string>(p: { name: string; value: T | null; options: { id: T; label: string; short?: string }[]; onChange: (id: T) => void; none?: string }) {
  const options = p.value === null ? [{ id: "" as T, label: p.none ?? "" }, ...p.options] : p.options;
  return (
    <>
      <Segmented {...p} className="wide-only" />
      <Select {...p} className="narrow-only" value={p.value ?? ("" as T)} options={options} onChange={(id) => id && p.onChange(id)} />
    </>
  );
}

/** How wide something is, kept up to date. Zero until it is on the page. */
export function useWidth<T extends HTMLElement>(): [RefCallback<T>, number] {
  const [width, setWidth] = useState(0);
  const ref = useCallback((el: T | null) => {
    if (!el) return;
    const read = () => setWidth(el.clientWidth);
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [ref, width];
}

/** A page over the page: Esc, the close button and a click beside it all leave. */
export function Dialog({ title, onClose, children, className = "", bare = false }: { title: string; onClose: () => void; children: ReactNode; className?: string; bare?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    if (!el.open) el.showModal();
  }, []);
  return (
    <dialog ref={ref} className={`dialog ${className}`} aria-label={title} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current.close()}>
      <div className="dialog-in">
        {!bare && (
          <header>
            <h2>{title}</h2>
            <button type="button" className="icon-button" aria-label="Close" onClick={() => ref.current?.close()}>
              <Icon name="close" />
            </button>
          </header>
        )}
        {children}
      </div>
    </dialog>
  );
}

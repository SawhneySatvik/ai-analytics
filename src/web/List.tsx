// A list and what the chosen row is about. Side by side where there is room; on a
// phone the row opens as a page of its own, and Back returns to the list.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { finder, type Sort } from "../lib/explore";
import { fmtNum } from "../lib/format";
import { plural } from "../lib/tokenYear/words";
import type { Address } from "./address";
import { go, plainClick, To, useShown } from "./nav";
import { Icon } from "./parts";

export interface Column<T> {
  head: string;
  cell: (row: T) => ReactNode;
  /** The sort that a click on the heading asks for. */
  sort?: string;
  /** Figures line up on the right. */
  right?: boolean;
  /** Dropped as the window narrows: "wide" first, then "mid". */
  from?: "mid" | "wide";
  quiet?: boolean;
  /** Takes whatever width is left. */
  grow?: boolean;
}

export interface ListProps<T> {
  rows: T[];
  columns: Column<T>[];
  sorts: Sort<T>[];
  keyOf: (row: T) => string;
  /** What a row is called, on its link and at the top of its page. */
  nameOf: (row: T) => string;
  /** The text a search looks through. */
  fields: (row: T) => (string | null | undefined)[];
  detail: (row: T) => ReactNode;
  noun: [one: string, many: string];
  /** A row for whatever has no name: always last, and not one of those counted. */
  rest?: (row: T) => boolean;
  /** What the rows a search found come to. */
  sum?: (rows: T[]) => string;
  /** Next to the count, such as what the rows are. */
  tools?: ReactNode;
}

const PAGE = 50;
const isNarrow = () => matchMedia("(max-width: 1059px)").matches;

/** The rows a list shows, in order, and the chosen one. The chart above Spend's list needs it too. */
export function useRows<T>(address: Address, o: Pick<ListProps<T>, "rows" | "sorts" | "keyOf" | "fields" | "rest">) {
  const reverse = !!address.sort?.startsWith("-");
  const sort = o.sorts.find((s) => s.id === address.sort?.replace(/^-/, "")) ?? o.sorts.find((s) => s.id === address.measure) ?? o.sorts[0];
  const rows = useMemo(() => {
    const find = finder(address.find);
    const found = o.rows.filter((r) => find(...o.fields(r))).sort(sort.compare);
    if (reverse) found.reverse();
    return o.rest ? [...found.filter((r) => !o.rest!(r)), ...found.filter(o.rest)] : found;
    // `fields` is written in place each time, but always looks through the same text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.rows, address.find, sort, reverse]);
  return { rows, sort, reverse, chosen: rows.find((r) => o.keyOf(r) === address.open) ?? rows[0] };
}

export function List<T>(o: ListProps<T>) {
  const { address } = useShown();
  const { rows, sort, reverse, chosen } = useRows(address, o);
  const [more, setMore] = useState(PAGE);
  const table = useRef<HTMLTableElement>(null);
  const page = useRef<HTMLElement>(null);
  const opened = address.open != null && !!chosen && o.keyOf(chosen) === address.open;

  // A list that changed starts from the top again.
  const list = `${address.find} ${sort.id} ${reverse} ${o.noun[0]}`;
  const [was, setWas] = useState(list);
  if (was !== list) {
    setWas(list);
    setMore(PAGE);
  }

  // On a phone the list gives way to the page, so the reader has to be taken there, and back to the same row.
  const before = useRef(address.open);
  useEffect(() => {
    if (before.current === address.open) return;
    const from = before.current;
    before.current = address.open;
    if (!isNarrow()) return;
    if (opened) {
      page.current?.focus({ preventScroll: true });
      page.current?.scrollIntoView({ block: "start" });
    } else if (from) table.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(from)}"]`)?.focus();
  }, [address.open, opened]);

  /** Up and down walk along the rows, and what they are about follows. */
  const walk = (e: KeyboardEvent<HTMLAnchorElement>) => {
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    const links = [...table.current!.querySelectorAll<HTMLAnchorElement>("tbody a[data-key]")];
    const next = links[links.indexOf(e.currentTarget) + step];
    if (!next) return;
    e.preventDefault();
    next.focus();
    if (!isNarrow()) go({ open: next.dataset.key }, true);
  };

  const [one, many] = o.noun;
  const named = (list: T[]) => (o.rest ? list.filter((r) => !o.rest!(r)) : list).length;
  return (
    <div className="split" data-open={opened || undefined}>
      <section className="list" aria-label={many}>
        <div className="list-top">
          {o.tools}
          <div className="search">
            <Icon name="find" />
            <input type="search" id="search" value={address.find} placeholder={`Search ${many}`} aria-label={`Search ${many}`} aria-keyshortcuts="/" autoComplete="off" spellCheck={false} onChange={(e) => go({ find: e.target.value }, true)} onKeyDown={(e) => e.key === "Escape" && !address.find && e.currentTarget.blur()} />
          </div>
          <p role="status">{address.find && `${fmtNum(named(rows))} of ${plural(named(o.rows), one, many)}${o.sum && rows.length ? `, ${o.sum(rows)}` : ""}`}</p>
        </div>
        {rows.length ? (
          <table ref={table}>
            <thead>
              <tr>
                {o.columns.map((c, i) => {
                  const on = c.sort === sort.id;
                  const up = c.sort === "name" ? !reverse : reverse;
                  return (
                    <th key={i} scope="col" data-right={c.right || undefined} data-from={c.from} data-grow={c.grow || undefined} aria-sort={on ? (up ? "ascending" : "descending") : undefined}>
                      {c.sort ? (
                        <button type="button" onClick={() => go({ sort: on && !reverse ? `-${c.sort}` : c.sort! })}>
                          {c.head}
                          {on && <Icon name={up ? "up" : "down"} />}
                        </button>
                      ) : (
                        c.head
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, more).map((r) => {
                const key = o.keyOf(r);
                return (
                  <tr key={key} data-on={r === chosen || undefined} onClick={(e) => plainClick(e) && !(e.target as Element).closest("a") && !getSelection()?.toString() && go({ open: key })}>
                    {o.columns.map((c, i) => (
                      <td key={i} data-right={c.right || undefined} data-from={c.from} data-quiet={c.quiet || undefined}>
                        {i === 0 ? (
                          <To to={{ open: key }} data-key={key} aria-current={r === chosen || undefined} onKeyDown={walk}>
                            {c.cell(r)}
                          </To>
                        ) : (
                          c.cell(r)
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="empty">
            <p>Nothing here matches “{address.find}”.</p>
            <button type="button" className="button" onClick={() => go({ find: "" }, true)}>
              Clear the search
            </button>
          </div>
        )}
        {rows.length > more && (
          <button type="button" className="button show-more" onClick={() => setMore(more + PAGE * 2)}>
            Show {fmtNum(Math.min(PAGE * 2, rows.length - more))} more of {fmtNum(rows.length - more)}
          </button>
        )}
      </section>
      {chosen && (
        <article className="detail" ref={page} tabIndex={-1} aria-label={o.nameOf(chosen)}>
          <To className="back" to={{ open: null }} back>
            <Icon name="back" /> All {many}
          </To>
          {o.detail(chosen)}
        </article>
      )}
    </div>
  );
}

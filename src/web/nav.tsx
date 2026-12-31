// Moving around: the address is the state, and every place is a real link.

import { createContext, useContext, useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from "react";

import type { Snapshot } from "../lib/types";
import type { View } from "../lib/view";
import { formatAddress, moved, parseAddress, type Address } from "./address";

let address = parseAddress(location.pathname, location.hash);
const listeners = new Set<() => void>();
const changed = (to: Address) => {
  address = to;
  for (const tell of listeners) tell();
};
const subscribe = (tell: () => void) => (listeners.add(tell), () => void listeners.delete(tell));
export const currentAddress = () => address;
export const useAddress = () => useSyncExternalStore(subscribe, currentAddress);

// Typing changes the address with every key, and browsers only accept so many of those, so it is written down a moment later.
let later = 0;
const write = () => {
  window.clearTimeout(later);
  later = 0;
  history.replaceState(history.state, "", formatAddress(address));
};
addEventListener("popstate", () => {
  window.clearTimeout(later);
  later = 0;
  changed(parseAddress(location.pathname, location.hash));
});
addEventListener("pagehide", () => later && write());

const isIn = (a: Address) => !!(a.open || a.over);

/** Go somewhere. `quiet` changes the address without a step in the history, for typing and for moving along a list. */
export function go(change: Partial<Address>, quiet = false): void {
  const to = moved(address, change);
  if (formatAddress(to) === formatAddress(address)) return;
  const other = to.section !== address.section;
  if (quiet) {
    window.clearTimeout(later);
    later = window.setTimeout(write, 200);
  } else {
    if (later) write();
    // Remembered so that closing what this opens is the same as going back.
    history.pushState({ opened: isIn(to) && !isIn(address) }, "", formatAddress(to));
  }
  changed(to);
  if (other) scrollTo(0, 0);
}

/** Leave something that was opened. One step back when that is where it was opened from. */
export function leave(change: Partial<Address>): void {
  if (history.state?.opened) history.back();
  else go(change, true);
}

/** Leave the browser to it when the click asks for a new tab or window. */
export const plainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/** A link to a place in the dashboard. */
export function To({ to, back, ...rest }: { to: Partial<Address>; back?: boolean } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const here = useAddress();
  return (
    <a
      {...rest}
      href={formatAddress(moved(here, to))}
      onClick={(e) => {
        if (!plainClick(e)) return;
        e.preventDefault();
        if (back) leave(to);
        else go(to);
      }}
    />
  );
}

/** What every section is given. */
export interface Shown {
  address: Address;
  view: View;
  snap: Snapshot;
  /** The period in words, such as "Last 30 days". */
  period: string;
  /** First and last day of the charts. */
  span: [first: string, last: string] | null;
  /** Projects by folder, told apart where two share a name. */
  names: Map<string, string>;
}
export const ShownContext = createContext<Shown | null>(null);
export const useShown = () => useContext(ShownContext)!;

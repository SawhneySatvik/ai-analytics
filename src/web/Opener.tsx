// Getting a hidden folder open: one button, the keys to press in the window it opens, and
// two other ways for when the browser will not take it. Used by the page that asks for a
// folder and, once there are numbers, to add the other agent's.

import { useEffect, useRef, useState, type ReactNode } from "react";

import { handedOver } from "../lib/browser/collect";
import { CLOSED } from "../lib/browser/finding";
import { fmtBytes, fmtNum } from "../lib/format";
import { sourceLabel } from "../lib/models";
import { set, useData, type Reading } from "./data";
import { chooseFolder, readDropped, readFiles, stop, supportsPicker } from "./hosted";
import { CopyThis, Icon, Segmented } from "./parts";
import { DRAG, FOLDER, HIDDEN, STEPS, THEN, where } from "./places";
import type { ReadableSource } from "./reader";

export const COMMAND = "npx agentmon@latest web";
const AGENTS = (["claude", "codex"] as const).map((id) => ({ id, label: sourceLabel(id) }));

const Keys = ({ keys }: { keys: readonly string[] }) => (
  <span className="keys-of">
    {keys.map((k) => (
      <kbd key={k}>{k}</kbd>
    ))}
  </span>
);

/** What the last try came to. */
export function Found({ children }: { children?: ReactNode }) {
  const { finding } = useData();
  return (
    <div className="found" role="status" data-quiet={finding?.quiet} data-on={finding ? "" : undefined}>
      {finding && (
        <>
          <p>
            <b>{finding.said}</b> {finding.next}
          </p>
          {finding.show === "command" && <CopyThis text={COMMAND} />}
          {children}
        </>
      )}
    </div>
  );
}

export function Opener({ agents = AGENTS.map((a) => a.id) }: { agents?: ReadableSource[] }) {
  const { finding } = useData();
  const [agent, setAgent] = useState<ReadableSource>(agents[0]);
  const upload = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const [asked, setAsked] = useState(false);
  const picker = supportsPicker();
  const path = where(FOLDER[agent]);
  // The name of this one is missing from React's types, and so is what a file field says when it is closed.
  useEffect(() => {
    const [a, b] = [upload.current!, files.current!];
    a.setAttribute("webkitdirectory", "");
    const closed = () => set({ finding: CLOSED });
    a.addEventListener("cancel", closed);
    b.addEventListener("cancel", closed);
    return () => {
      a.removeEventListener("cancel", closed);
      b.removeEventListener("cancel", closed);
    };
  }, []);
  const open = async (withPicker: boolean) => {
    // The path has to be copied before the window opens, and a file field only opens straight from a click.
    const copied = navigator.clipboard?.writeText(path).catch(() => {});
    if (!withPicker) return upload.current?.click();
    await copied;
    await chooseFolder();
  };
  const other = asked || finding?.show === "other";
  return (
    <div className="opener">
      <div className="pick">
        {agents.length > 1 && <Segmented name="Which agent’s logs" value={agent} options={AGENTS} onChange={setAgent} />}
        <button type="button" className="button main large" onClick={() => void open(picker)}>
          <Icon name="folder" /> Open {FOLDER[agent]}
        </button>
      </div>
      <Found />
      <div className="how">
        <p>
          {HIDDEN && "The folder is hidden. "}In the window that opens, {STEPS.length ? "press:" : "go to:"}
        </p>
        {STEPS.length > 0 && (
          <ol className="steps">
            {STEPS.map((s, i) => (
              <li key={i}>
                <Keys keys={s.keys} />
                <span>{s.does}</span>
              </li>
            ))}
          </ol>
        )}
        <p className="quiet">
          {THEN && `${THEN} `}“Open {FOLDER[agent]}” copies this path for you: <CopyThis text={path} />
        </p>
      </div>
      <details className="other" open={other} onToggle={(e) => setAsked(e.currentTarget.open)}>
        <summary>If that does not open it</summary>
        <ul>
          {picker && (
            <li>
              <button type="button" className="button" onClick={() => void open(false)}>
                Open {FOLDER[agent]} another way
              </button>
              <p className="quiet">The same keys work. Your browser will ask whether to upload the files, because it has one word for this. They go to this page in your browser, and no further.</p>
            </li>
          )}
          <li>
            <p>
              <b>Drag {FOLDER[agent]} onto this page.</b> {DRAG.map((d, i) => (typeof d === "string" ? <span key={i}>{d} </span> : <Keys key={i} keys={d} />))}
            </p>
          </li>
          <li>
            <button type="button" className="text-button" onClick={() => files.current?.click()}>
              Choose single .jsonl logs
            </button>
          </li>
        </ul>
      </details>
      <input ref={upload} type="file" multiple hidden aria-label="Your .claude or .codex folder" onChange={(e) => (void readFiles([...e.target.files!]), (e.target.value = ""))} />
      <input ref={files} type="file" multiple hidden accept=".jsonl,.json,.zst" aria-label="Single logs" onChange={(e) => (void readFiles([...e.target.files!]), (e.target.value = ""))} />
    </div>
  );
}

/** How far it has got, in words that are only as exact as what is known. */
export function howFar(r: Reading): string {
  if (!r.total) return r.found ? `Looking through it, ${fmtNum(r.found)} files so far` : "Looking through it";
  if (r.files === r.of) return `Adding up ${fmtNum(r.of)} logs`;
  return `${fmtBytes(r.bytes)} of ${fmtBytes(r.total)}, ${fmtNum(r.files)} of ${fmtNum(r.of)} logs`;
}
export function HowFar({ reading }: { reading: Reading }) {
  return (
    <div className="reading">
      <progress value={reading.total ? reading.bytes / reading.total : undefined} max={1} aria-label={`Reading ${reading.name}`} />
      <p>
        {/* The number itself is drawn large below. This says what it is. */}
        {reading.days.size > 0 && <b>Your tokens so far. </b>}
        {howFar(reading)}
      </p>
      <button type="button" className="button" onClick={stop}>
        Stop
      </button>
      <Found />
    </div>
  );
}

/** A folder can be dropped anywhere, whatever the page is showing. */
export function DropAnywhere() {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const holdsFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
    const on = (e: DragEvent) => {
      if (!holdsFiles(e)) return;
      e.preventDefault();
      setOver(true);
    };
    const off = (e: DragEvent) => !e.relatedTarget && setOver(false);
    const drop = (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      if (e.dataTransfer) void readDropped(handedOver(e.dataTransfer));
    };
    addEventListener("dragover", on);
    addEventListener("dragleave", off);
    addEventListener("drop", drop);
    return () => {
      removeEventListener("dragover", on);
      removeEventListener("dragleave", off);
      removeEventListener("drop", drop);
    };
  }, []);
  return over ? <div className="dropping">Let go to count it</div> : null;
}

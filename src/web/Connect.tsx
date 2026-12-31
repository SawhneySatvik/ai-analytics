// The hosted site before it has anything to count. The folder picker is one click in
// Chrome and Edge; choosing files or dropping a folder works everywhere; the demo
// needs nothing.

import { useEffect, useRef, useState, type ChangeEvent } from "react";

import { sourceFilesFromDataTransfer } from "../lib/browser/dropzone";
import { supportsDirectoryPicker } from "../lib/browser/ingest";
import { useData } from "./data";
import { chooseFolder, openDemo, readDropped, readFiles } from "./hosted";
import { go } from "./nav";
import { Icon, Mascot } from "./parts";

const ua = navigator.userAgent;
const os = /Mac/i.test(ua) ? "mac" : /Win/i.test(ua) ? "windows" : /Linux|X11/i.test(ua) ? "linux" : "other";
const GO_TO = { mac: "⌘ Shift G", windows: "Alt D", linux: "Ctrl L", other: "the path field" }[os];
const SHOW_HIDDEN = { mac: "press ⌘ Shift .", windows: "turn on View, Show, Hidden items", linux: "press Ctrl H", other: "turn on hidden files in the dialog" }[os];
const home = os === "windows" ? "%USERPROFILE%\\" : "~/";
const COMMAND = "npx agentmon@latest web";
/** Coding agents do not run here, so there is no folder to choose. */
const HANDHELD = /Android|iPhone|iPad/i.test(ua) || matchMedia("(pointer: coarse) and (hover: none)").matches;

function CopyThis({ text }: { text: string }) {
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

export default function Connect() {
  const { error, busy, progress } = useData();
  const [dragging, setDragging] = useState(false);
  const folder = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const picker = supportsDirectoryPicker();
  // The name of this one is missing from React's types.
  useEffect(() => {
    folder.current?.setAttribute("webkitdirectory", "");
  }, []);
  const upload = (e: ChangeEvent<HTMLInputElement>) => e.target.files?.length && void readFiles(e.target.files);

  const mark = (
    <a className="mark" href="/">
      <Mascot /> agentmon
    </a>
  );
  const look = (main = false) => (
    <button
      type="button"
      className={main ? "button main" : "button"}
      onClick={() => {
        go({ demo: true }, true);
        void openDemo();
      }}
    >
      <Icon name="play" /> Look around with invented data
    </button>
  );
  const problem = error && (
    <p className="warning" role="alert">
      {error}
    </p>
  );
  if (HANDHELD)
    return (
      <main className="connect">
        {mark}
        <h1>Your logs are on your computer</h1>
        <p>Claude Code and Codex keep them where you code. Open this page there to count them in the browser. Nothing is uploaded.</p>
        <div className="actions">{look(true)}</div>
        {problem}
        <section>
          <h2>Or from a terminal there</h2>
          <p>This opens the same pages with nothing to choose, and counts OpenCode too:</p>
          <CopyThis text={COMMAND} />
        </section>
      </main>
    );

  return (
    <main
      className="connect"
      data-dragging={dragging || undefined}
      onDragOver={(e) => (e.preventDefault(), setDragging(true))}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void sourceFilesFromDataTransfer(e.dataTransfer).then((found) => (found.length ? readDropped(found) : undefined));
      }}
    >
      {mark}
      <h1>Count your own logs in this browser</h1>
      <p>Choose the folder where Claude Code or Codex keeps its logs. They are read and counted here, on your computer, and are not uploaded.</p>
      {busy ? (
        <div className="reading" role="status">
          <progress value={progress ? progress.done / progress.total : undefined} max={1} aria-label="Reading your logs" />
          <p className="quiet">Reading your logs{progress ? `, ${progress.done.toLocaleString()} of ${progress.total.toLocaleString()} files` : ""}</p>
        </div>
      ) : (
        <div className="actions">
          <button type="button" className="button main" onClick={() => (picker ? void chooseFolder() : folder.current?.click())}>
            <Icon name="folder" /> Choose the folder
          </button>
          <button type="button" className="button" onClick={() => files.current?.click()}>
            Choose .jsonl files
          </button>
          {look()}
        </div>
      )}
      {problem}
      <section>
        <h2>The folders are hidden. To reach them:</h2>
        <ol>
          <li>
            In the dialog, press <kbd>{GO_TO}</kbd> and paste one of these:
            <div className="actions">
              <CopyThis text={`${home}.claude`} />
              <CopyThis text={`${home}.codex`} />
            </div>
          </li>
          <li>
            Or {SHOW_HIDDEN} to see them.{picker && " You can also choose your home folder: only .claude and .codex inside it are opened."}
          </li>
          <li>Or drop a folder anywhere on this page.</li>
        </ol>
      </section>
      <section>
        <h2>Easier from a terminal</h2>
        <p>This opens the same pages with nothing to choose, and counts OpenCode too:</p>
        <CopyThis text={COMMAND} />
      </section>
      <input ref={folder} type="file" multiple hidden aria-label="Your .claude or .codex folder" onChange={upload} />
      <input ref={files} type="file" multiple hidden accept=".jsonl,.json,.zst" aria-label="Log files" onChange={upload} />
    </main>
  );
}

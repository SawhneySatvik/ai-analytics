"use client";

// Hosted build only: what a dashboard address shows until this browser has some logs to
// read. The folder picker is one click in Chrome and Edge; choosing files or dropping a
// folder works everywhere; the demo needs nothing.

import { useEffect, useRef, useState } from "react";
import { Check, Copy, FolderOpen, Play, Upload } from "lucide-react";

import { Logo } from "@/components/Logo";
import { ThemeMenu } from "@/components/ThemeMenu";
import { useSnapshot } from "@/components/snapshot-provider";
import { sourceFilesFromDataTransfer } from "@/lib/browser/dropzone";
import { cn } from "@/lib/utils";

const button =
  "flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";
const plain = "border border-border text-fg hover:bg-bg-elev";
const main = "bg-accent text-bg hover:opacity-90";

type OS = "mac" | "windows" | "linux" | "other";
const GO_TO: Record<OS, string> = { mac: "⌘ Shift G", windows: "Alt D", linux: "Ctrl L", other: "the path field" };
const SHOW_HIDDEN: Record<OS, string> = { mac: "press ⌘ Shift .", windows: "turn on View, Show, Hidden items", linux: "press Ctrl H", other: "turn on hidden files in the dialog" };

export function Connect() {
  const { error, canPickDirectory, connectFolder, uploadFiles, dropSourceFiles, loadDemo } = useSnapshot();
  const [dragging, setDragging] = useState(false);
  const [os, setOs] = useState<OS>("other");
  const [copied, setCopied] = useState<string | null>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // webkitdirectory is missing from the input's types.
    folderRef.current?.setAttribute("webkitdirectory", "");
    // After mount, so the prerendered page and the first client render agree.
    const ua = navigator.userAgent;
    setOs(/Mac/i.test(ua) ? "mac" : /Win/i.test(ua) ? "windows" : /Linux|X11/i.test(ua) ? "linux" : "other");
  }, []);

  const home = os === "windows" ? "%USERPROFILE%\\" : "~/";
  const paths = [`${home}.claude`, `${home}.codex`];

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      // The path is on screen to copy by hand.
    }
  }

  const upload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) void uploadFiles(e.target.files);
  };

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-4">
        {/* The front page is plain HTML, outside this app, so this is a real navigation. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="flex min-h-11 items-center gap-2.5 rounded-lg text-sm font-semibold text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <Logo size={18} className="text-accent" /> agentmon
        </a>
        <ThemeMenu />
      </header>

      <main className="mx-auto max-w-3xl px-4 pb-16 pt-6 sm:pt-12">
        <h1 className="text-balance text-3xl font-semibold tracking-tight text-fg sm:text-4xl">See your own logs in this browser</h1>
        <p className="mt-3 max-w-prose text-pretty text-base leading-relaxed text-fg-muted">
          Choose the folder where Claude Code or Codex keeps its logs. The files are read and counted here, on your computer, and are not uploaded.
        </p>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={async (e) => {
            e.preventDefault();
            setDragging(false);
            const files = await sourceFilesFromDataTransfer(e.dataTransfer);
            if (files.length) void dropSourceFiles(files);
          }}
          className={cn("mt-8 rounded-xl border p-4 transition-colors sm:p-6", dragging ? "border-accent bg-accent/10" : "border-border bg-bg-elev/50")}
        >
          <div className="flex flex-wrap gap-2.5">
            {canPickDirectory && (
              <button type="button" onClick={() => void connectFolder()} className={cn(button, main)}>
                <FolderOpen className="h-4 w-4" /> Choose folder
              </button>
            )}
            <button type="button" onClick={() => folderRef.current?.click()} className={cn(button, canPickDirectory ? plain : main)}>
              <Upload className="h-4 w-4" /> {canPickDirectory ? "Choose folder, just this once" : "Choose folder"}
            </button>
            <button type="button" onClick={() => filesRef.current?.click()} className={cn(button, plain)}>
              Choose .jsonl files
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-4 text-sm leading-relaxed text-amber-500">
              {error}
            </p>
          )}

          <h2 className="mt-6 text-sm font-medium text-fg">The folders are hidden. To reach them:</h2>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-fg-muted">
            <li>
              In the dialog, press <span className="text-fg">{GO_TO[os]}</span> and paste one of these:
              <span className="mt-1.5 flex flex-wrap gap-2">
                {paths.map((p) => (
                  <button key={p} type="button" onClick={() => void copy(p)} className={cn(button, plain, "min-h-9 px-2.5 py-1 font-mono text-[13px]")}>
                    {copied === p ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {p}
                  </button>
                ))}
              </span>
            </li>
            <li>
              Or {SHOW_HIDDEN[os]} to see them.{canPickDirectory && " Or choose your home folder: only .claude and .codex inside it are opened."}
            </li>
          </ol>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-fg-muted">
          <button type="button" onClick={() => void loadDemo()} className={cn(button, plain)}>
            <Play className="h-4 w-4" /> Look around with invented data
          </button>
          <span>
            Or in a terminal, OpenCode included: <code className="font-mono text-[13px] text-fg">npx agentmon@latest</code>
          </span>
        </div>
      </main>

      <input ref={folderRef} type="file" multiple aria-label="Your .claude or .codex folder" className="hidden" onChange={upload} />
      <input ref={filesRef} type="file" multiple accept=".jsonl,.json" aria-label="Log files" className="hidden" onChange={upload} />
    </div>
  );
}

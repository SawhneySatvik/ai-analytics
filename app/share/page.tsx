"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Download, Share2 } from "lucide-react";

import { useDashboardData } from "@/components/dashboard-context";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState, ErrorNote, PageSkeleton } from "@/components/ui";
import { cardPng, svgUrl } from "@/lib/browser/cardImage";
import { HANDLE, renderCard, SIZES, SIZE_IDS, TEMPLATES, type Size, type TemplateId } from "@/lib/cards";
import type { YearResponse } from "@/lib/responses";
import { coverageDates, coverageNotes, keepHistoryTip } from "@/lib/tokenYear/words";
import { cn } from "@/lib/utils";

// Versus needs somebody else's link, so it is made from one.
const CARDS = TEMPLATES.filter((t) => t.id !== "versus");

const button =
  "flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors active:scale-[0.98] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

export default function TokenYearPage() {
  const [period, setPeriod] = useState<string | null>(null);
  const { data, error } = useDashboardData<YearResponse>("/api/year", { applyFilters: false, extra: period ? { period } : undefined });
  const [picked, setId] = useState<TemplateId>("poster");
  const [size, setSize] = useState<Size>("wide");
  const [handle, setHandle] = useState("");
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [canShare, setCanShare] = useState(false);

  useEffect(() => {
    try {
      setCanShare(!!navigator.canShare?.({ files: [new File([""], "card.png", { type: "image/png" })] }));
    } catch {
      setCanShare(false);
    }
  }, []);

  const name = handle.trim().replace(/^@/, "");
  const badName = name !== "" && !HANDLE.test(name);
  const who = badName || !name ? null : name;
  const year = data?.year;
  const thumbs = useMemo(() => (year ? CARDS.map((t) => ({ ...t, svg: renderCard(t.id, year, { size: "wide", handle: who })?.svg })).filter((t) => t.svg) : []), [year, who]);
  // Some years cannot fill every card; another year may not offer the one picked.
  const id = thumbs.some((t) => t.id === picked) ? picked : "poster";
  const card = useMemo(() => (year ? renderCard(id, year, { size, handle: who }) : null), [year, id, size, who]);

  if (error && !data) return <ErrorNote message={`Your year could not be read: ${error}`} />;
  if (!data || !year) return <PageSkeleton kpis={4} />;

  const { w, h } = SIZES[size];
  const file = `token-year-${year.period.id}-${id}.png`;

  async function run(done: string, work: () => Promise<void>) {
    try {
      await work();
      setNote({ text: done });
    } catch (e) {
      // Closing the share sheet is not a failure.
      if ((e as DOMException)?.name !== "AbortError") setNote({ text: "That did not work in this browser. Try Save image.", bad: true });
    }
  }
  const save = () =>
    run(`Saved ${file}`, async () => {
      const url = URL.createObjectURL(await cardPng(card!.svg, w, h));
      const a = document.createElement("a");
      a.href = url;
      a.download = file;
      a.click();
      URL.revokeObjectURL(url);
    });
  const copyImage = () =>
    // Safari only allows this if the image is handed over as a promise.
    run("Image copied", () => navigator.clipboard.write([new ClipboardItem({ "image/png": cardPng(card!.svg, w, h) })]));
  const copyPost = () => run("Post copied", () => navigator.clipboard.writeText(card!.post));
  const share = () =>
    run("Shared", async () => navigator.share({ files: [new File([await cardPng(card!.svg, w, h)], file, { type: "image/png" })], text: card!.post }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Token Year"
        description={card ? `Counted from logs dated ${coverageDates(year)}. Cards are drawn on this device.` : "Your year with coding agents, as cards."}
        right={
          new Set([year.period.id, ...data.years]).size > 1 ? (
            <label className="flex items-center gap-2 text-sm text-fg-muted">
              Year
              <select
                value={year.period.id}
                onChange={(e) => setPeriod(e.target.value)}
                className="h-9 rounded-lg border border-border bg-bg-elev px-2 text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {[...new Set([year.period.id, ...data.years])].map((y) => (
                  <option key={y}>{y}</option>
                ))}
              </select>
            </label>
          ) : undefined
        }
      />

      {!card ? (
        <EmptyState title={`No activity in ${year.period.label}`} hint="Pick another year, or check that your logs are being read." />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element -- a data URL has nothing to optimise */}
            <img src={svgUrl(card.svg)} alt={card.alt} width={w} height={h} className="mx-auto h-auto max-h-[72vh] w-auto max-w-full rounded-lg" />
            <div role="group" aria-label="Card" className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-5">
              {thumbs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={id === t.id}
                  title={t.about}
                  onClick={() => setId(t.id)}
                  className={cn("rounded-lg p-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent", id === t.id ? "bg-accent/20" : "hover:bg-bg-elev")}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={svgUrl(t.svg ?? "")} alt="" width={1200} height={675} className="h-auto w-full rounded" />
                  <span className={cn("mt-1 block px-0.5 text-xs", id === t.id ? "font-medium text-fg" : "text-fg-muted")}>{t.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-6">
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-fg">Size</legend>
              <div className="space-y-1">
                {SIZE_IDS.map((s) => (
                  <label key={s} className={cn("flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent", size === s ? "bg-accent/15 text-fg" : "text-fg-muted hover:bg-bg-elev")}>
                    <input type="radio" name="size" className="sr-only" checked={size === s} onChange={() => setSize(s)} />
                    {SIZES[s].label}
                    <span className="tabular text-xs">
                      {SIZES[s].w} × {SIZES[s].h}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div>
              <label htmlFor="handle" className="mb-2 block text-sm font-medium text-fg">
                Handle, if you want one on it
              </label>
              <input
                id="handle"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="@you"
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={badName}
                aria-describedby="handle-note"
                className="h-10 w-full rounded-lg border border-border bg-bg-elev px-3 text-base text-fg placeholder:text-fg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:text-sm"
              />
              <p id="handle-note" className={cn("mt-1.5 text-xs", badName ? "text-red-500" : "text-fg-muted")}>
                {badName ? "Use up to 15 letters, digits or underscores." : "Up to 15 letters, digits or underscores."}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={canShare ? share : save} className={cn(button, "col-span-2 bg-accent text-bg hover:opacity-90")}>
                {canShare ? <Share2 className="h-4 w-4" /> : <Download className="h-4 w-4" />}
                {canShare ? "Share image" : "Save image"}
              </button>
              {canShare && (
                <button type="button" onClick={save} className={cn(button, "col-span-2 border border-border text-fg hover:bg-bg-elev")}>
                  <Download className="h-4 w-4" /> Save image
                </button>
              )}
              <button type="button" onClick={copyImage} className={cn(button, "border border-border text-fg hover:bg-bg-elev")}>
                <Copy className="h-4 w-4" /> Copy image
              </button>
              <button type="button" onClick={copyPost} className={cn(button, "border border-border text-fg hover:bg-bg-elev")}>
                <Copy className="h-4 w-4" /> Copy post
              </button>
              <p role="status" className={cn("col-span-2 flex min-h-5 items-center gap-1.5 text-xs", note?.bad ? "text-red-500" : "text-fg-muted")}>
                {note && !note.bad && <Check className="h-3.5 w-3.5" />}
                {note?.text}
              </p>
            </div>

            <div>
              <h2 className="mb-1.5 text-sm font-medium text-fg">To post with it</h2>
              <p className="whitespace-pre-line text-sm leading-relaxed text-fg-muted">{card.post}</p>
            </div>
          </div>
        </div>
      )}

      {coverageNotes(year).length > 0 && (
        <section className="max-w-prose space-y-1.5 text-sm text-fg-muted">
          <h2 className="font-medium text-fg">Before you trust the total</h2>
          {coverageNotes(year).map((n) => (
            <p key={n}>{n}</p>
          ))}
          <p>{keepHistoryTip(true)}</p>
        </section>
      )}
    </div>
  );
}

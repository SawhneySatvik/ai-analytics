import { Box, Text, useApp, useInput, usePaste, useWindowSize } from "ink";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";

import { renderCard } from "@core/cards";
import { checkup, type Checkup } from "@core/doctor";
import { rangeBefore } from "@core/explore";
import { relativeTime } from "@core/format";
import { setParseProgress, type ParseProgress } from "@core/sources/pool";
import { buildTokenYear } from "@core/tokenYear/build";
import { defaultPeriod, parsePeriod } from "@core/tokenYear/period";
import type { Story } from "@core/tokenYear/story";
import type { TokenYear } from "@core/tokenYear/types";
import type { Filters, Snapshot } from "@core/types";
import { homedir } from "node:os";
import { defaultFolder, makeCards, openPath } from "../cards.js";
import { copyText } from "../clipboard.js";
import { ledgerIsOn, ledgerNotice, loadSnapshot, look, type View } from "../data.js";
import { keptStory, linkFor } from "../draw.js";
import type { Pointer, TerminalInput } from "../terminal.js";
import { drawPicture, type Picture } from "../terminalCard.js";
import { contentHeight, contentWidth, frame, LEAST, loading, message, periodName, type Progress, type Toast } from "./frame.js";
import { clean, clickAt, line, span, wrap, type Line } from "./line.js";
import { withStage, type Props, type Screen } from "./screens/common.js";
import { habits } from "./screens/habits.js";
import { find, health, help, link, matching, places } from "./screens/overlays.js";
import { projects } from "./screens/projects.js";
import { sessions } from "./screens/sessions.js";
import { spend } from "./screens/spend.js";
import { ALONE, pictureSize, year as yearScreen } from "./screens/year.js";
import { EMPTY_STAGE, filtersOf, isTyping, keyMessage, startState, update, type Message, type State } from "./state.js";
import type { Theme } from "./theme.js";

const SCREENS = { spend, sessions, projects, habits };
const REVEAL_MS = 550;

export interface AppProps {
  filters: Filters;
  /** `--from` as typed. */
  from: string;
  theme: Theme;
  /** Bits of color, as Node counts them. */
  depth: number;
  input: Pick<TerminalInput, "pointer">;
  /** Let the picture arrive instead of being there. */
  motion: boolean;
  /** For text that has to outlive the dashboard. */
  printLater: (text: string) => void;
}

/** The current year, or the last one with anything in it. */
export function yearToShow(snap: Snapshot): TokenYear {
  const now = buildTokenYear(snap, defaultPeriod());
  if (now.totals.activeDays) return now;
  const last = snap.messages.reduce((t, m) => Math.max(t, m.ts), 0);
  const period = last ? parsePeriod(String(new Date(last).getFullYear())) : null;
  return period ? buildTokenYear(snap, period) : now;
}

const tilde = (path: string) => (path.startsWith(homedir()) ? `~${path.slice(homedir().length)}` : path);

export function App({ filters, from, theme, depth, input, motion, printLater }: AppProps) {
  const { columns, rows } = useWindowSize();
  const [width, height] = [Math.max(1, columns), Math.max(1, rows)];
  const { exit } = useApp();

  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [report, setReport] = useState<Checkup | null>(null);

  // Several keys can arrive at once, so each one has to see what the last one did.
  const now = useRef<State>(null as never);
  now.current ??= startState(filters, from);
  const stage = useRef(EMPTY_STAGE);
  const drawnRows = useRef<Line[]>([]);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const state = now.current;

  const read = useCallback(async (again: boolean) => {
    setBusy(true);
    const sizes = new Map<string, ParseProgress>();
    setParseProgress((p) => {
      sizes.set(p.source, p);
      const all = [...sizes.values()];
      setProgress({ bytes: all.reduce((n, x) => n + x.bytes, 0), total: all.reduce((n, x) => n + x.totalBytes, 0) });
    });
    try {
      setSnap(await loadSnapshot(again));
      setReport(null);
      setFailed(null);
      const notice = again ? "" : ledgerNotice();
      if (notice) setToast({ tone: "good", text: "Now keeping a record in ~/.agentmon. Press ! for more." });
    } catch (e) {
      setFailed(e instanceof Error ? e.message : String(e));
    } finally {
      setParseProgress(null);
      setBusy(false);
    }
  }, []);
  useEffect(() => void read(false), [read]);

  // What the numbers cover is only worked out for someone who asks.
  const wantsReport = state.overlay === "health" && !!snap && !report;
  useEffect(() => {
    if (wantsReport) void checkup().then(setReport, (e) => setToast({ tone: "bad", text: `The check did not finish: ${(e as Error).message}` }));
  }, [wantsReport]);

  const view: View | null = useMemo(
    () => snap && look(snap, filtersOf({ range: state.range, source: state.source, scope: state.scope, model: state.model, project: state.project } as State, filters.from), state.range && rangeBefore(state.range)),
    [snap, state.range, state.source, state.scope, state.model, state.project, filters.from],
  );
  const finding = state.overlay === "find";
  const everything = useMemo(() => (snap && finding ? places(look(snap, {}, null)) : null), [snap, finding]);

  // ── the year ───────────────────────────────────────────────────────────────
  const year = useMemo(() => snap && yearToShow(snap), [snap]);
  const [story, setStory] = useState<Story | null>(null);
  useEffect(() => {
    if (snap && year) void keptStory(year, undefined, snap).then(setStory);
  }, [snap, year]);
  const options = useMemo(() => ({ size: "wide" as const, words: story?.words }), [story]);
  const cards = useMemo(() => (year ? ALONE.filter((t) => renderCard(t.id, year, { size: "wide" })) : []), [year]);
  const card = cards[Math.min(state.card, cards.length - 1)];
  const drawn = useMemo(() => (year && card ? renderCard(card.id, year, options) : null), [year, card, options]);

  const box = { width: contentWidth(width), height: contentHeight(height) };
  const { columns: across, rows: most } = pictureSize(box.width, box.height);
  const tall = theme.mode === "none" || depth < 8 ? 0 : most;
  const [picture, setPicture] = useState<Picture | null>(null);
  useEffect(() => {
    let current = true;
    if (year && tall) void drawPicture(year, across, depth, tall).then((p) => current && setPicture(p));
    return () => {
      current = false;
    };
  }, [year, tall, across, depth]);
  const fits = picture && tall && picture.width === across && picture.cells.length === tall ? picture : null;

  const [arrived, setArrived] = useState(motion ? 0 : 1);
  const started = !!fits;
  useEffect(() => {
    if (!started || !motion) return;
    const t0 = Date.now();
    const timer = setInterval(() => {
      const t = Math.min(1, (Date.now() - t0) / REVEAL_MS);
      setArrived((a) => (a === 1 ? 1 : 1 - (1 - t) ** 3));
      if (t === 1) clearInterval(timer);
    }, 33);
    return () => clearInterval(timer);
  }, [started, motion]);

  // ── keys and clicks ────────────────────────────────────────────────────────
  const [saved, setSaved] = useState<string | null>(null);
  const url = useMemo(() => (year?.totals.activeDays ? linkFor(year, null) : null), [year]);
  const copy = async (text: string, what: string) => {
    if (await copyText(text)) return setToast({ tone: "good", text: `${what} copied.` });
    printLater(text);
    setToast({ tone: "good", text: "There is no clipboard here, so it is printed when you quit." });
  };

  const send = (m: Message): void => {
    setArrived(1);
    setToast(null);
    const asked = m.do === "pick" ? m.go : m;
    now.current = update(now.current, m, stage.current);
    redraw();
    switch (asked.do) {
      case "quit":
        return exit();
      case "refresh":
        return void (busy || read(true));
      case "save":
        if (!year || !card) return;
        setToast({ tone: "good", text: `Drawing the ${card.name} card...` });
        // Let the message show first: drawing holds everything else up.
        return void setTimeout(() => {
          makeCards(year, defaultFolder(year.period.id), { templates: [card.id], words: story?.words }).then(
            ([made]) => {
              setSaved(made.files.wide!);
              setToast({ tone: "good", text: `Saved in three sizes: ${tilde(made.files.wide!)}. Press o to open it.` });
            },
            (e: Error) => setToast({ tone: "bad", text: `It could not be saved: ${e.message}` }),
          );
        }, 40);
      case "show":
        if (!saved) return setToast({ tone: "bad", text: "Save the card first, with e." });
        return void openPath(saved).then((ok) => ok || setToast({ tone: "bad", text: `Nothing here can open it. It is at ${saved}` }));
      case "copyPost":
        return drawn ? void copy(drawn.post, "Words to post") : undefined;
      case "copyLink":
        if (!url) return;
        now.current = { ...now.current, overlay: null };
        return void copy(url, "Link");
    }
  };

  // What a key does depends on what is on screen, so the next one waits until the
  // last one shows. Keys come in bunches over a slow connection.
  const queue = useRef<(() => Message | null | undefined)[]>([]);
  const shown = useRef(false);
  const act = useRef(() => {});
  act.current = () => {
    while (shown.current && queue.current.length) {
      const m = queue.current.shift()!();
      if (m) {
        shown.current = false;
        send(m);
      } else setArrived(1);
    }
  };
  useEffect(() => {
    shown.current = true;
    act.current();
  });
  const take = useCallback((next: () => Message | null | undefined) => {
    queue.current.push(next);
    act.current();
  }, []);

  useInput((text, key) => {
    if (!snap) {
      if (text === "q" || key.escape) exit();
      return;
    }
    const several = !key.ctrl && !key.meta && text.length > 1 && !isTyping(now.current);
    for (const t of several ? text : [text]) take(() => keyMessage(now.current, t, key, stage.current));
  });
  usePaste((text) => take(() => (isTyping(now.current) ? { do: "type", text: clean(text) } : null)));

  useEffect(() => {
    const on = ({ kind, x, y }: Pointer) => take(() => (kind === "click" ? clickAt(drawnRows.current[y], x) : { do: "move", by: kind === "down" ? 1 : -1 }));
    input.pointer.on("pointer", on);
    return () => void input.pointer.off("pointer", on);
  }, [input, take]);

  // ── drawing ────────────────────────────────────────────────────────────────
  const draw = (): Line[] => {
    if (width < LEAST.width || height < LEAST.height) {
      return message(theme, wrap(line(`agentmon needs a window of ${LEAST.width} by ${LEAST.height}. This one is ${width} by ${height}.`), width - 2), width, height);
    }
    if (failed && !snap) return message(theme, [line(span("Your logs could not be read.", theme.bad)), ...wrap(line(clean(failed)), width - 2), line(span("Press q to quit.", theme.muted))], width, height);
    if (!snap || !view || !year) return loading(theme, progress, width, height);
    const page = { theme, ...box, scroll: state.scroll };
    const period = periodName(state, from);
    const props: Props = { state, view, snap, ...box, theme, period };
    const screen: Screen =
      state.overlay === "help" ? help(page)
      : state.overlay === "health" ? health(page, report)
      : state.overlay === "link" ? link(page, url)
      : state.overlay === "find" ? find(page, state.find.query, state.find.row, everything ? matching(everything, state.find.query) : [])
      : state.section === "year" ? yearScreen({ ...page, card: Math.min(state.card, cards.length - 1), year, cards, drawn, picture: fits, coming: tall && !fits ? tall : 0, shown: fits ? Math.round(arrived * across) : undefined, remembers: ledgerIsOn() })
      : SCREENS[state.section](props);
    stage.current = withStage(screen.stage);
    return frame(
      {
        theme, state, stage: stage.current, width, height, period,
        yearLabel: `Token Year ${year.period.label}`,
        warnings: snap.warnings.length,
        toast: toast ?? (failed ? { tone: "bad", text: `The logs could not be read again: ${clean(failed)}` } : null),
        status: busy ? "reading..." : `read ${relativeTime(snap.builtAt)}`,
      },
      screen.lines,
    );
  };
  const lines = draw();
  drawnRows.current = lines;
  return (
    <Box flexDirection="column" width={width} height={height}>
      {lines.map((l, y) => (
        <Text key={y} wrap="truncate-end">
          {l.map((s, x) => (
            <Text key={x} {...s.style}>
              {s.text}
            </Text>
          ))}
        </Text>
      ))}
    </Box>
  );
}

// Token Year: the cards, what to post with them, and what to know before trusting
// the total. Apart from the rest of the page because the lettering is large.

import { useDeferredValue, useEffect, useId, useMemo, useState, type ReactNode } from "react";

import { cardPng, svgUrl } from "../lib/browser/cardImage";
import { countedLine } from "../lib/cards/parts";
import { CARD_LOOKS, HANDLE, isTemplate, renderCard, SIZE_IDS, SIZES, TEMPLATES, toShared, type CardWords, type Size } from "../lib/cards";
import { LINK_PRIVACY, linkContents, NOT_IN_LINK } from "../lib/share/contents";
import { readLink, yearLink, yearPath } from "../lib/share/link";
import { buildTokenYear, periodsIn, yearToShow } from "../lib/tokenYear/build";
import { called, isMonth, parsePeriod } from "../lib/tokenYear/period";
import { PASTE_PROMPT } from "../lib/tokenYear/prompt";
import { caveats, highlights } from "../lib/tokenYear/report";
import type { Snapshot } from "../lib/types";
import { hasUse } from "../lib/view";
import { readWords, useData } from "./data";
import { go, leave, useAddress } from "./nav";
import { Dialog, Icon, Mascot, Segmented, Select, type IconName } from "./parts";
import { Nothing } from "./sections";

const NAME_KEY = "agentmon-name";
const SIZE_NAMES: Record<Size, string> = { wide: "Wide", tall: "Tall", story: "Story" };
const remembered = () => {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
};

type Said = { text: string; bad?: boolean } | null;
function useSaid(): [Said, (done: string, work: () => Promise<unknown>) => Promise<void>] {
  const [said, setSaid] = useState<Said>(null);
  const run = async (done: string, work: () => Promise<unknown>) => {
    try {
      await work();
      setSaid({ text: done });
    } catch (e) {
      // Closing the share sheet is not a failure.
      if ((e as DOMException)?.name !== "AbortError") setSaid({ text: "This browser did not allow that. Saving the image always works.", bad: true });
    }
  };
  return [said, run];
}
const Status = ({ said }: { said: Said }) => (
  <p role="status" className="said" data-bad={said?.bad || undefined}>
    {said && !said.bad && <Icon name="tick" />}
    {said?.text}
  </p>
);
const Do = ({ icon, main, onClick, children }: { icon: IconName; main?: boolean; onClick: () => void; children: ReactNode }) => (
  <button type="button" className={`button${main ? " main" : ""}`} onClick={onClick}>
    <Icon name={icon} /> {children}
  </button>
);

function canShareFiles(): boolean {
  try {
    return matchMedia("(pointer: coarse)").matches && !!navigator.canShare?.({ files: [new File([""], "card.png", { type: "image/png" })] });
  } catch {
    return false;
  }
}

/** What a link would hold, before it is copied. `words` go with the link to a match, which holds both years. */
function LinkPage({ url, words, span }: { url: string | null; words: string | null; span: string }) {
  const [said, run] = useSaid();
  return (
    <Dialog title={words ? "The link to send back" : `A link to your ${span}`} onClose={() => leave({ over: null })}>
      {url ? (
        <>
          <p>{words ? "It opens to the match, so it holds both of you. This is everything on your side:" : `Whoever opens it sees your ${span} and can put theirs next to it. This is everything it holds:`}</p>
          <dl className="facts">
            {linkContents(url).map((r) => (
              <div key={r.label}>
                <dt>{r.label}</dt>
                <dd>{r.text}</dd>
              </div>
            ))}
          </dl>
          <p>{NOT_IN_LINK}</p>
          <p className="quiet">{LINK_PRIVACY}</p>
          <div className="actions">
            <Do icon="link" main onClick={() => void run("Link copied", () => navigator.clipboard.writeText(url))}>
              Copy the link
            </Do>
            {words && (
              <Do icon="copy" onClick={() => void run("Link and words copied", () => navigator.clipboard.writeText(words))}>
                Copy it with words to post
              </Do>
            )}
            <a className="button" href={url} target="_blank" rel="noreferrer">
              Open it
            </a>
          </div>
          <Status said={said} />
        </>
      ) : (
        <p>This period has nothing to put in a link.</p>
      )}
    </Dialog>
  );
}

/** Versus needs somebody to face. */
function Friend({ vs, about }: { vs: string | null; about?: string }) {
  const [text, setText] = useState("");
  const id = useId();
  const bad = text.trim() !== "" && !readLink(text);
  return (
    <div className="friend">
      <label htmlFor={id}>A friend’s Token Year link</label>
      <input
        id={id}
        className="field-input"
        value={text}
        placeholder="Paste it here"
        autoComplete="off"
        spellCheck={false}
        aria-invalid={bad}
        aria-describedby={`${id}-note`}
        onChange={(e) => {
          setText(e.target.value);
          const shared = readLink(e.target.value);
          if (shared) go({ vs: yearPath(shared.mine) }, !!vs);
        }}
      />
      {about && <p>Their link is about {about}, so this card is too.</p>}
      <p id={`${id}-note`} className={bad ? "bad" : "quiet"}>
        {bad ? "That is not a complete Token Year link. Copy it again from the page it opens." : "It is read here, and nothing is fetched. No link yet? Send yours first."}
      </p>
    </div>
  );
}

function usePeriod(snap: Snapshot, asked: string | null) {
  return useMemo(() => {
    const period = asked ? parsePeriod(asked) : null;
    return period?.days ? buildTokenYear(snap, period) : yearToShow(snap);
  }, [snap, asked]);
}

export default function Year() {
  const { snap: read, remembers, from } = useData();
  const snap = read!;
  const address = useAddress();
  const year = usePeriod(snap, address.year);
  const periods = useMemo(() => {
    const all = [...new Set([...periodsIn(snap), year.period.id])];
    return all.map((id) => ({ id, label: parsePeriod(id)?.label ?? id, group: isMonth(id) ? "Months" : "Years" }));
  }, [snap, year]);

  // Words that this person's own agent wrote for these cards, if it did.
  const [words, setWords] = useState<{ period: string; words: CardWords | null }>();
  const period = year.period.id;
  useEffect(() => {
    if (from !== "computer") return;
    let here = true;
    void readWords(period).then((w) => here && setWords({ period, words: w }));
    return () => void (here = false);
  }, [period, from]);
  const mine = words?.period === period ? (words.words ?? undefined) : undefined;

  const [typed, setTyped] = useState(remembered);
  const name = typed.trim().replace(/^@/, "");
  const badName = name !== "" && !HANDLE.test(name);
  const handle = useDeferredValue(badName || !name ? null : name);

  const size: Size = SIZE_IDS.find((s) => s === address.size) ?? "wide";
  const rival = useMemo(() => (address.vs ? readLink(address.vs)?.mine : undefined), [address.vs]);
  // A match is over one stretch of time: the one that the friend's link is about.
  const duel = useMemo(() => (rival && rival.period !== year.period.id ? buildTokenYear(snap, parsePeriod(rival.period)!) : year), [snap, year, rival]);
  const thumbs = useMemo(() => TEMPLATES.map((t) => ({ ...t, svg: renderCard(t.id, t.id === "versus" ? duel : year, { size: "wide", handle, words: mine, rival })?.svg })), [year, duel, handle, mine, rival]);
  // Some years cannot fill every card: a Receipt needs a price.
  const offered = thumbs.filter((t) => t.svg || t.id === "versus");
  const picked = address.card && isTemplate(address.card) && offered.some((t) => t.id === address.card) ? address.card : "poster";
  const shared = toShared(year, handle);
  const look = picked in CARD_LOOKS ? CARD_LOOKS[picked as keyof typeof CARD_LOOKS] : undefined;
  const url = useMemo(() => (shared ? yearLink(shared, null, look) : null), [shared, look]);
  const match = useMemo(() => {
    const side = picked === "versus" && rival ? toShared(duel, handle) : null;
    return side && yearLink(side, rival);
  }, [picked, duel, handle, rival]);
  const shown = picked === "versus" ? duel : year;
  const card = useMemo(() => renderCard(picked, shown, { size, handle, words: mine, rival }), [picked, shown, size, handle, mine, rival]);
  const { span, title } = called(period);
  const [said, run] = useSaid();
  const h = highlights(year);

  const choose =
    periods.length > 1 ? (
      <label className="period">
        <span className="off">Year or month</span>
        <Select name="Year or month" value={period} options={periods} onChange={(y) => go({ year: y })} />
      </label>
    ) : null;
  if (!hasUse(snap)) return <Nothing />;
  if (!h)
    return (
      <div className="empty tall">
        <Mascot />
        <h1>No activity in {year.period.label}</h1>
        <p>Choose another year or month.</p>
        {choose}
      </div>
    );

  const { w, h: tall } = SIZES[size];
  const file = `token-year-${shown.period.id}-${picked}${size === "wide" ? "" : `-${size}`}.png`;
  const png = () => cardPng(card!.svg, w, tall);
  const save = () =>
    run(`Saved ${file}`, async () => {
      const href = URL.createObjectURL(await png());
      const a = Object.assign(document.createElement("a"), { href, download: file });
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 10_000);
    });
  const sharable = canShareFiles();
  const share = () => run("Shared", async () => navigator.share({ files: [new File([await png()], file, { type: "image/png" })], text: card!.post }));
  const notes = caveats(year, remembers);

  return (
    <>
      <div className="year-top">
        <h1>Your {isMonth(period) ? span : title}</h1>
        {choose}
      </div>
      <div className="studio">
        <div className="stage" data-size={size}>
          {card ? (
            <img src={svgUrl(card.svg)} alt={card.alt} width={w} height={tall} />
          ) : (
            <div className="unmade">
              <Mascot />
              <h2>{rival ? `Nothing of yours in ${duel.period.label}` : "You and a friend, side by side"}</h2>
              <p>{rival ? "That is what their link is about, so there is nothing to put next to it." : "Seven rounds and one verdict, from your days and theirs."}</p>
              <Friend vs={address.vs} />
            </div>
          )}
        </div>
        <div className="cards" role="group" aria-label="Cards">
          {offered.map((t) => (
            <button key={t.id} type="button" aria-pressed={t.id === picked} title={t.about} onClick={() => go({ card: t.id === "poster" ? null : t.id }, true)}>
              {t.svg ? (
                <img src={svgUrl(t.svg)} alt="" width={1200} height={675} />
              ) : (
                <span className="blank">
                  <Mascot />
                  <Mascot />
                </span>
              )}
              <span>{t.svg ? t.name : `${t.name} a friend`}</span>
            </button>
          ))}
        </div>
        <div className="make">
          <Segmented name="Size" value={size} options={SIZE_IDS.map((s) => ({ id: s, label: SIZE_NAMES[s] }))} onChange={(s) => go({ size: s === "wide" ? null : s }, true)} />
          <p className="quiet">
            {SIZES[size].label}, {w} × {tall}
          </p>
          <label className="named">
            Your handle on it, if you like
            <input
              className="field-input"
              value={typed}
              placeholder="@you"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={badName}
              onChange={(e) => {
                setTyped(e.target.value);
                try {
                  localStorage.setItem(NAME_KEY, e.target.value);
                } catch {
                  // Not remembered, then.
                }
              }}
            />
          </label>
          {badName && <p className="bad">Use up to 15 letters, digits or underscores.</p>}
          {card && (
            <div className="actions">
              {sharable && (
                <Do icon="up" main onClick={() => void share()}>
                  Share the image
                </Do>
              )}
              <Do icon="save" main={!sharable} onClick={() => void save()}>
                Save the image
              </Do>
              <Do icon="copy" onClick={() => void run("Image copied", () => navigator.clipboard.write([new ClipboardItem({ "image/png": png() })]))}>
                Copy the image
              </Do>
              <Do icon="link" onClick={() => go({ over: "link" })}>
                {match ? "Get the link to send back" : "Get a link to it"}
              </Do>
            </div>
          )}
          {card && !said && <p className="quiet">Nothing leaves this {from === "computer" ? "computer" : "browser"} on its own. You see all that a link holds before you copy it.</p>}
          <Status said={said} />
          {card && (
            <section className="post">
              <h2>Words to post with it</h2>
              <p>{card.post}</p>
              <Do icon="copy" onClick={() => void run("Words copied", () => navigator.clipboard.writeText(card.post))}>
                Copy the words
              </Do>
            </section>
          )}
          {picked === "versus" && card && <Friend vs={address.vs} about={duel === year ? undefined : duel.period.label} />}
          {picked === "roast" && !mine?.roast && (
            <section className="post">
              <h2>Let your agent write this one</h2>
              <p>Paste a line into the coding agent you use, and it writes the roast itself.</p>
              <Do icon="copy" onClick={() => void run("Line copied", () => navigator.clipboard.writeText(PASTE_PROMPT))}>
                Copy the line
              </Do>
            </section>
          )}
        </div>
      </div>
      <div className="pair">
        <section className="block">
          <h2>In words</h2>
          <p>
            {h.title}, {countedLine(shared!)}. {h.includes}
          </p>
          <dl className="facts">
            {h.rows.map((r) => (
              <div key={r.label}>
                <dt>{r.label}</dt>
                <dd>
                  {r.text} {r.detail && <span className="quiet">({r.detail.replace(/\.$/, "")})</span>}
                </dd>
              </div>
            ))}
          </dl>
        </section>
        {notes.length > 0 && (
          <section className="block">
            <h2>Before you trust the total</h2>
            <ul className="notes">
              {notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {address.over === "link" && <LinkPage url={match ?? url} span={called(shown.period.id).span} words={match && renderCard("versus", duel, { size, handle, words: mine, rival, link: match })!.post} />}
    </>
  );
}

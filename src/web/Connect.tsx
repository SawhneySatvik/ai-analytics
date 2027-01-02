// The hosted site before it has anything to count: an unmade Poster. One button opens the
// folder, with the keys for this kind of computer next to it; the command stands beside it
// as the easier way; the demo needs nothing.

import { useEffect } from "react";

import { GITHUB_REPO } from "../lib/links";
import { useData } from "./data";
import { openDemo } from "./hosted";
import { go } from "./nav";
import { COMMAND, DropAnywhere, Found, HowFar, Opener } from "./Opener";
import { CopyThis, Icon, Mascot } from "./parts";
import { Stage } from "./Stage";

/** Coding agents do not run here, so there is no folder to open. */
const HANDHELD = /Android|iPhone|iPad/i.test(navigator.userAgent) || matchMedia("(pointer: coarse) and (hover: none)").matches;

export default function Connect() {
  const { reading } = useData();
  // What comes next is ready by the time the logs are.
  useEffect(() => {
    if (reading) void import("./Year");
  }, [reading]);
  const demo = (main = false) => (
    <button
      type="button"
      className={main ? "button main" : "text-button"}
      onClick={() => {
        go({ demo: true }, true);
        void openDemo();
      }}
    >
      {main && <Icon name="play" />} Try it with invented data
    </button>
  );
  return (
    <main className="connect">
      <header>
        <a className="mark" href="/">
          <Mascot /> agentmon
        </a>
        {!HANDHELD && !reading && demo()}
      </header>
      {HANDHELD ? (
        <div className="ask">
          <h1>Your logs are on your computer</h1>
          <p>Claude Code and Codex keep them where you code. Open this page there to count them in the browser. Nothing is uploaded.</p>
          <div className="actions">{demo(true)}</div>
          <Found />
        </div>
      ) : reading ? (
        <div className="ask">
          <h1>Reading {reading.name}</h1>
          <HowFar reading={reading} />
        </div>
      ) : (
        <div className="ask">
          <h1>Count your own year</h1>
          <p>
            Claude Code and Codex keep a log of every session on this computer. This page reads them in your browser and shows your tokens, models, projects and habits. It never opens your settings or login, and nothing is uploaded: <a href={GITHUB_REPO} target="_blank" rel="noreferrer">read the source</a>.
          </p>
          <Opener />
        </div>
      )}
      {!reading && (
        <aside>
          <h2>{HANDHELD ? "From a terminal there" : "Easier, from a terminal"}</h2>
          <p>Finds the folders by itself, and counts OpenCode too. It opens these same pages.</p>
          <CopyThis text={COMMAND} />
        </aside>
      )}
      <Stage days={reading?.days} note={reading ? "Here they come." : "Your days will stand here."} tall={!!reading} />
      {!HANDHELD && <DropAnywhere />}
    </main>
  );
}

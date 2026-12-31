// On the site, once there are numbers: the other agent's folder as the next step, how far
// reading it has got, and what it came to.

import { useEffect, useRef, useState } from "react";

import { sourceLabel } from "../lib/models";
import { set, useData } from "./data";
import { missing } from "./hosted";
import { go, leave, To, useAddress } from "./nav";
import { DropAnywhere, Found, HowFar, Opener } from "./Opener";
import { Dialog, Icon } from "./parts";
import { FOLDER } from "./places";

const NOT_NOW = "agentmon-only-one";
const read = () => {
  try {
    return localStorage.getItem(NOT_NOW) !== null;
  } catch {
    return false;
  }
};

export default function More() {
  const { reading, finding, readAt } = useData();
  const { over } = useAddress();
  const [notNow, setNotNow] = useState(read);
  const next = missing();
  const agents = next.length ? next : undefined;

  // The page for adding one closes itself once there is something new to look at.
  const opened = useRef(readAt);
  useEffect(() => {
    if (over !== "add") opened.current = readAt;
    else if (readAt !== opened.current) leave({ over: null });
  }, [over, readAt]);

  const enough = () => {
    setNotNow(true);
    try {
      localStorage.setItem(NOT_NOW, "1");
    } catch {
      // Asked again after a reload, then.
    }
  };
  return (
    <>
      {over === "add" ? (
        <Dialog title={next.length ? `Add ${next.map(sourceLabel).join(" or ")}` : "Read another folder"} onClose={() => leave({ over: null })}>
          {reading ? <HowFar reading={reading} /> : <Opener agents={agents} />}
        </Dialog>
      ) : reading ? (
        <div className="strip">
          <HowFar reading={reading} />
        </div>
      ) : finding ? (
        <div className="strip">
          <Found>
            {finding.show === "other" && (
              <button type="button" className="button" onClick={() => go({ over: "add" })}>
                Show them
              </button>
            )}
          </Found>
          <button type="button" className="icon-button" aria-label="Close" onClick={() => set({ finding: null })}>
            <Icon name="close" />
          </button>
        </div>
      ) : (
        next.length === 1 &&
        !notNow && (
          <div className="strip">
            <p>
              Only {sourceLabel(next[0] === "codex" ? "claude" : "codex")} is counted so far. If you use {sourceLabel(next[0])} too, add its folder, {FOLDER[next[0]]}.
            </p>
            <To className="button" to={{ over: "add" }}>
              <Icon name="folder" /> Add {sourceLabel(next[0])}
            </To>
            <button type="button" className="icon-button" aria-label={`I do not use ${sourceLabel(next[0])}`} onClick={enough}>
              <Icon name="close" />
            </button>
          </div>
        )
      )}
      <DropAnywhere />
    </>
  );
}

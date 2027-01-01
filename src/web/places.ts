// Where coding agents keep their logs on this kind of computer, and the keys that get a
// folder window there.

const ua = navigator.userAgent;
export const system = /Mac/i.test(ua) ? "mac" : /Win/i.test(ua) ? "windows" : /Linux|X11|CrOS/i.test(ua) ? "linux" : "other";

/** `~/.claude`, or the way Windows writes it. */
export const where = (folder: string) => (system === "windows" ? `%USERPROFILE%\\${folder}` : `~/${folder}`);

export const FOLDER = { claude: ".claude", codex: ".codex" } as const;

export interface Step {
  keys: string[];
  does: string;
}
/** From the window that opens to the folder. The path is already copied by then. */
export const STEPS: Step[] = {
  mac: [
    { keys: ["⌘", "⇧", "G"], does: "asks where to go" },
    { keys: ["⌘", "V"], does: "pastes the path" },
    { keys: ["return"], does: "goes there" },
    { keys: ["return"], does: "opens it" },
  ],
  windows: [
    { keys: ["Alt", "D"], does: "moves to the address" },
    { keys: ["Ctrl", "V"], does: "pastes the path" },
    { keys: ["Enter"], does: "goes there" },
  ],
  linux: [
    { keys: ["Ctrl", "L"], does: "asks where to go" },
    { keys: ["Ctrl", "V"], does: "pastes the path" },
    { keys: ["Enter"], does: "opens it" },
  ],
  other: [],
}[system];
/** Windows shows folders whose name starts with a dot. */
export const HIDDEN = system !== "windows";
/** After the last key, where that is not enough. */
export const THEN = system === "windows" ? "Then press Select Folder." : "";

/** Getting a hidden folder to where it can be dragged from. */
export const DRAG: readonly (string | readonly string[])[] = {
  mac: ["In Finder, go to your home folder with", ["⌘", "⇧", "H"], "and show hidden folders with", ["⌘", "⇧", "."]],
  windows: ["In File Explorer it is in your user folder, %USERPROFILE%."],
  linux: ["In your file manager, show hidden folders with", ["Ctrl", "H"]],
  other: ["It is a hidden folder, so your file manager has to show those."],
}[system];

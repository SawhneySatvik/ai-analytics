// The type sets the inks. Someone who works at night gets a night-coloured card
// and someone who works by day a daylight one, so the colour is measured too.

import type { AgentTypeId } from "../tokenYear/types";

export interface Palette {
  paper: string;
  /** Digits and text. At least 7:1 on paper. */
  ink: string;
  /** A day spent mostly before 8pm. At least 3:1 on paper. */
  day: string;
  /** A day spent mostly after 8pm. At least 3:1 on paper, and not to be taken for ink. */
  night: string;
  /** A day whose logs are gone, so that nobody knows its hours: the ink, thinned. At least 3:1 on paper. */
  gone: string;
}

const PALETTES: Record<AgentTypeId, Palette> = {
  // hands on, by day
  editor: { paper: "#A9D3F5", ink: "#14235C", day: "#D2341A", night: "#7A25B8", gone: "#506999" },
  firefighter: { paper: "#F8C733", ink: "#46102B", day: "#D0300F", night: "#5A2BC2", gone: "#8D592E" },
  // hands off, by day
  dispatcher: { paper: "#9ADBB0", ink: "#0B3A31", day: "#C23E12", night: "#6B34C6", gone: "#447A64" },
  launch: { paper: "#FFBBCB", ink: "#35104F", day: "#D2203C", night: "#2A4BD0", gone: "#865481" },
  // hands on, by night
  lamplighter: { paper: "#2236B8", ink: "#F4F1FF", day: "#FF82A9", night: "#FFE04A", gone: "#A0A6E3" },
  crammer: { paper: "#7B1231", ink: "#FFECDD", day: "#FF8B3D", night: "#7FD4FF", gone: "#CA9598" },
  // hands off, by night
  lighthouse: { paper: "#0B4A50", ink: "#EAFBF0", day: "#FF8058", night: "#FFE96B", gone: "#91B4B0" },
  storm: { paper: "#3A1B78", ink: "#D7F7E8", day: "#FF6F61", night: "#FFD84A", gone: "#989FBB" },
};

/** Without logs there is no type, and the card is a plain daylight one. */
export const paletteOf = (type: AgentTypeId | null): Palette => PALETTES[type ?? "editor"];
export { PALETTES };

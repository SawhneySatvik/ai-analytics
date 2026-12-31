import { useCallback, useEffect, useMemo, useState } from "react";
import { Box, Text, useInput } from "ink";

import { renderCard, TEMPLATES } from "@core/cards";
import { fmtCompact, fmtNum } from "@core/format";
import { buildTokenYear } from "@core/tokenYear/build";
import { defaultPeriod } from "@core/tokenYear/period";
import { coverageDates, coverageNotes, TYPE_WORDS, twistWords } from "@core/tokenYear/words";
import { openPath, saveCard } from "../cards.js";
import { SectionTitle } from "../components/ui.js";
import type { ScreenProps } from "../data.js";
import { useMouse } from "../mouse.js";
import { palette } from "../theme.js";

// Versus needs somebody else's link, so it is only made by the command.
const ALONE = TEMPLATES.filter((t) => t.id !== "versus");
const LIST_W = 16;

export function Year({ snap, width, contentTop }: ScreenProps) {
  const [index, setIndex] = useState(0);
  const [saved, setSaved] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const { onClick, onWheel } = useMouse();
  const year = useMemo(() => buildTokenYear(snap, defaultPeriod()), [snap]);
  const cards = useMemo(
    () =>
      ALONE.flatMap((t) => {
        const card = renderCard(t.id, year, { size: "wide" });
        return card ? [{ ...t, card }] : [];
      }),
    [year],
  );
  const template = cards[index];
  const card = template?.card;

  const save = () => {
    if (!card) return;
    setFailed(false);
    saveCard(card, process.cwd(), `token-year-${year.period.id}-${template.id}`)
      .then(setSaved)
      .catch(() => setFailed(true));
  };
  const open = () => {
    if (saved) void openPath(saved);
  };
  const step = useCallback((by: number) => setIndex((i) => (cards.length ? (i + by + cards.length) % cards.length : 0)), [cards]);

  useInput((input) => {
    if (input === "g") step(1);
    else if (input === "e") save();
    else if (input === "o") open();
  });

  const listTop = contentTop + 5;
  useEffect(() => {
    const offClick = onClick((x, y) => {
      if (x <= LIST_W && cards[y - listTop]) setIndex(y - listTop);
    });
    const offWheel = onWheel((dir) => step(dir === "down" ? 1 : -1));
    return () => {
      offClick();
      offWheel();
    };
  }, [onClick, onWheel, listTop, cards, step]);

  if (!card || !year.type) return <Text color={palette.muted}>No activity in {year.period.label}.</Text>;
  const twist = twistWords(year.twists[0]);
  return (
    <Box flexDirection="column" width={width}>
      <Text bold color={palette.accent} wrap="truncate-end">
        {fmtCompact(year.totals.tokens)} tokens on {fmtNum(year.totals.activeDays)} days, {coverageDates(year)}
      </Text>
      <Text wrap="truncate-end">
        {TYPE_WORDS[year.type.id].name}. <Text color={palette.muted}>{TYPE_WORDS[year.type.id].line}</Text>
      </Text>
      <Text wrap="truncate-end">
        {twist.headline} <Text color={palette.muted}>{twist.detail}</Text>
      </Text>
      <Box marginTop={1}>
        <Box flexDirection="column" width={LIST_W}>
          <Text color={palette.dim}>Cards</Text>
          {cards.map((c, i) => (
            <Text key={c.id} bold={i === index} color={i === index ? palette.accent : palette.muted}>
              {i === index ? "› " : "  "}
              {c.name}
            </Text>
          ))}
        </Box>
        <Box flexDirection="column" width={Math.max(20, width - LIST_W)}>
          <Text color={palette.dim}>{template.about}</Text>
          <Text>{card.alt}</Text>
          <Box marginTop={1} flexDirection="column">
            <Text color={palette.dim}>To post with it</Text>
            <Text color={palette.muted}>{card.post}</Text>
          </Box>
        </Box>
      </Box>
      <Box marginTop={1}>
        {failed ? (
          <Text color={palette.danger}>Could not write the image to {process.cwd()}.</Text>
        ) : (
          <Text color={saved ? palette.success : palette.dim} wrap="truncate-middle">
            {saved ? `Saved ${saved}. Press o to open it.` : "g next card, e save as an image"}
          </Text>
        )}
      </Box>
      {coverageNotes(year).length ? (
        <Box marginTop={1} flexDirection="column">
          <SectionTitle>Before you trust the total</SectionTitle>
          {coverageNotes(year).map((n) => (
            <Text key={n} color={palette.muted}>
              {n}
            </Text>
          ))}
        </Box>
      ) : null}
    </Box>
  );
}

// The picture the site itself unfurls as: an invented year, asking for yours.

import { forLink } from "../cards/frame";
import { poster, posterAlt } from "../cards/poster";
import { toShared } from "../cards/shared";
import type { TokenYear } from "../tokenYear/types";

const shared = (y: TokenYear) => toShared(y, "example_ana")!;

export const landingImage = (y: TokenYear) => forLink(poster(shared(y), "wide", "What's yours?"));
export const landingImageAlt = (y: TokenYear) => `An invented example. ${posterAlt(shared(y))}`;

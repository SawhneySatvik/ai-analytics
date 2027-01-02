/** The looks the front page can unfurl as. A link with any other look in it shows the first. */
export const PREVIEWS = ["model", "dark", "city"] as const;
export type Preview = (typeof PREVIEWS)[number];

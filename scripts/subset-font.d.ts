declare module "subset-font" {
  const subset: (font: Buffer, text: string, options?: { targetFormat?: "truetype" | "woff2"; variationAxes?: Record<string, number> }) => Promise<Buffer>;
  export default subset;
}

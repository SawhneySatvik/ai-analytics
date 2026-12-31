// node:sqlite, typed only as far as we use it.

export interface Statement {
  all(...params: unknown[]): Record<string, unknown>[];
  run(...params: unknown[]): unknown;
}
export interface Database {
  prepare(sql: string): Statement;
  exec(sql: string): void;
  close(): void;
}
type Open = new (path: string, opts?: { readOnly?: boolean }) => Database;

export async function openDatabase(file: string, readOnly = false): Promise<Database> {
  // Built from parts, not a literal, so esbuild (which bundles the CLI) cannot strip
  // the `node:` prefix into a broken `import("sqlite")`. The webpackIgnore comment
  // keeps Next from bundling it. Both import the real builtin at run time.
  const spec = ["node", "sqlite"].join(":");
  const mod = (await import(/* webpackIgnore: true */ spec)) as unknown as { DatabaseSync: Open };
  return new mod.DatabaseSync(file, { readOnly });
}

export const hasTable = (db: Database, name: string): boolean =>
  db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").all(name).length > 0;

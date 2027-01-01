// `agentmon web`, started as a person would start it.

import { spawn, type ChildProcess } from "node:child_process";
import { request } from "node:http";
import { join } from "node:path";

export interface Reply {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}
/** Node's own client: fetch would not let us send a false Host or an unresolved path. */
export const ask = (port: number, path: string, headers: Record<string, string> = {}, method = "GET") =>
  new Promise<Reply>((done, fail) => {
    const req = request({ host: "127.0.0.1", port, path, method, headers }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (d) => parts.push(d));
      res.on("end", () => done({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(parts).toString("utf8") }));
    });
    req.on("error", fail);
    req.end();
  });

const running: ChildProcess[] = [];
export async function start(home: string, ...args: string[]) {
  const child = spawn(process.execPath, [join(import.meta.dirname, "../../dist/index.js"), "web", "--no-open", ...args], {
    cwd: home,
    env: { PATH: process.env.PATH, TZ: "America/Los_Angeles", HOME: home, USERPROFILE: home },
  });
  running.push(child);
  let out = "";
  const port = await new Promise<number>((done, fail) => {
    child.stdout.on("data", (d) => {
      out += d;
      const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)/);
      if (m) done(Number(m[1]));
    });
    child.once("exit", (code) => fail(new Error(`stopped with ${code}: ${out}`)));
  });
  return { child, port, said: () => out };
}

export const stopAll = () => {
  for (const c of running) if (c.exitCode === null) c.kill();
};

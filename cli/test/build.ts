// The end-to-end tests run the bundle people install, so build it first.
import { execFileSync } from "node:child_process";

export default function setup() {
  execFileSync("npx", ["tsup", "--silent"], { stdio: "inherit" });
}

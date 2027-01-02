// Loaded into agentmon itself: writes down every file it opens, so that a test can say
// which ones it never does.

import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";

const LIST = process.env.READS;
if (LIST && /index\.js$/.test(process.argv[1] ?? "")) {
  const append = fs.appendFileSync.bind(fs);
  const watch = (of, name) => {
    const real = of[name];
    of[name] = function (file, ...rest) {
      if (file !== LIST) append(LIST, `${String(file)}\n`);
      return real.call(this, file, ...rest);
    };
  };
  for (const name of ["readFileSync", "readFile", "openSync", "open", "createReadStream", "copyFileSync", "copyFile", "cpSync", "cp"]) watch(fs, name);
  for (const name of ["readFile", "open", "copyFile", "cp"]) watch(fs.promises, name);
  syncBuiltinESMExports();
}

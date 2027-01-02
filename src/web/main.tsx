import "./key"; // first, so that the key is out of the address before anything reads it
import { createRoot } from "react-dom/client";

import { App, Guard } from "./App";
import { readComputer } from "./data";
import { currentAddress } from "./nav";
import "./style.css";

createRoot(document.getElementById("root")!).render(
  <Guard at="">
    <App />
  </Guard>,
);
if (HOSTED) void import("./hosted").then((h) => h.start(currentAddress().demo));
else void readComputer();

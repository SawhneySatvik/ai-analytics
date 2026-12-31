// Loaded only for the interactive dashboard, so plain commands start fast.

import { render } from "ink";

import { App, type InitialOptions } from "./app.js";
import { MouseProvider } from "./mouse.js";

export async function startDashboard(initial: InitialOptions): Promise<void> {
  const app = render(
    <MouseProvider>
      <App initial={initial} />
    </MouseProvider>,
  );
  await app.waitUntilExit();
}

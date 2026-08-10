#!/usr/bin/env node

import process from "node:process";
import {
  formatWindowsBootstrapHelp,
  parseWindowsBootstrapArgs,
  runBrowserOSWindowsBootstrap,
} from "./lib/browseros-windows-bootstrap.mjs";

async function main() {
  const options = parseWindowsBootstrapArgs(process.argv.slice(2));
  if (options.help) {
    console.log(formatWindowsBootstrapHelp());
    return;
  }

  await runBrowserOSWindowsBootstrap(options);
}

main().catch((error) => {
  console.error(`[BrowserOS] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});

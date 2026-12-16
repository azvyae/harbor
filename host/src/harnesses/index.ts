/**
 * Local harnesses the side panel reaches through the native host because they
 * have no HTTP API of their own (CLIs and unix sockets). To add one, write an
 * object with the same methods and register it here and in
 * extension/providers/local.js.
 */
import { ampHarness } from "./amp";
import { claudeHarness } from "./claude";
import { herdrHarness } from "./herdr";
import { HarnessError } from "./util";

export const HARNESSES: Record<string, Record<string, (config: any, params?: any) => unknown>> = {
  herdr: herdrHarness,
  amp: ampHarness,
  claude: claudeHarness,
};

export async function callHarness(harness: string, method: string, config: any = {}, params: any = {}) {
  const h = HARNESSES[harness];
  if (!h) throw new HarnessError(`Unknown harness ${harness}`);
  const fn = h[method];
  if (typeof fn !== "function") throw new HarnessError(`${harness} can't ${method}`);
  return fn.call(h, config ?? {}, params ?? {});
}

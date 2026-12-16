import { ampProvider, claudeProvider, herdrProvider } from "./local.js";
import { opencodeProvider } from "./opencode.js";
import { t3Provider } from "./t3.js";

export { AccessLimit, AuthRequired, NO_PROJECT, ThreadGone, getUrl } from "./common.js";
export { getConfig } from "./local.js";

/** Harnesses the side panel can chat with. Add a provider here to support another one. */
export const PROVIDERS = [t3Provider, opencodeProvider, herdrProvider, ampProvider, claudeProvider];
export const providerById = (id) => PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0];

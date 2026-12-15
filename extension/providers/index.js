import { opencodeProvider } from "./opencode.js";
import { t3Provider } from "./t3.js";

export { AuthRequired, NO_PROJECT, getUrl } from "./common.js";

/** Harnesses the side panel can chat with. Add a provider here to support another one. */
export const PROVIDERS = [t3Provider, opencodeProvider];
export const providerById = (id) => PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0];

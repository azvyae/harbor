// The question window: may an agent use this site? Opened by background.js when the harness can't ask.
// Nothing is focused at first, so a stray Enter can't approve.
import { BROWSER, api } from "./shared.js";

const id = new URLSearchParams(location.search).get("id") ?? "";
const { asks = {} } = await api.storage.session.get("asks");
const ask = asks[id];

if (!ask) document.getElementById("expired").classList.remove("hidden");
else {
  document.getElementById("site").textContent = ask.site;
  document.getElementById("profile").textContent = ask.profile ? `${BROWSER} profile "${ask.profile}"` : BROWSER;
  document.title = `Harbor: allow ${ask.site}?`;
  document.getElementById("question").classList.remove("hidden");
  for (const button of document.querySelectorAll("[data-decision]"))
    button.addEventListener("click", async () => {
      const reply = await api.runtime.sendMessage({ type: "answer", id, decision: button.dataset.decision }).catch(() => null);
      if (reply?.error) {
        document.getElementById("question").classList.add("hidden");
        document.getElementById("expired").classList.remove("hidden");
        return;
      }
      window.close();
    });
}

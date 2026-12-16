// Extras only: the page is complete without this file.

const still = matchMedia("(prefers-reduced-motion: reduce)");

// The basin: press a tab to moor it in the "Agent" group or to cast it off.
const chart = document.querySelector(".chart");
if (chart) {
    const vessels = [...chart.querySelectorAll(".vessel")];
    const empty = chart.querySelector(".empty");
    const isMoored = (vessel) => vessel.getAttribute("aria-pressed") === "true";

    for (const vessel of vessels) {
        vessel.disabled = false;
        vessel.addEventListener("click", () => {
            vessel.setAttribute("aria-pressed", String(!isMoored(vessel)));
            empty.textContent = vessels.some(isMoored) ? "" : empty.dataset.text;
        });
    }
    document.querySelector(".hint").hidden = false;

    // Arrival: the moored tabs sail in once, then the ropes go tight.
    if (!still.matches) {
        const ease = "cubic-bezier(0.16, 1, 0.3, 1)";
        vessels.filter(isMoored).forEach((vessel, i) => {
            const timing = { duration: 1400, delay: 250 + i * 220, easing: ease, fill: "backwards" };
            const docked = getComputedStyle(vessel).transform;
            vessel.animate([{ transform: "none" }, { transform: docked }], timing);
            vessel.animate([{ scale: "0 1" }, { scale: "0 1", offset: 0.6 }, { scale: "1 1" }], {
                ...timing,
                pseudoElement: "::after",
            });
        });
    }
}

for (const button of document.querySelectorAll(".copy")) {
    if (!navigator.clipboard) break;
    const label = button.textContent;
    button.hidden = false;
    button.addEventListener("click", async () => {
        await navigator.clipboard.writeText(button.parentElement.querySelector("code").textContent);
        button.textContent = button.dataset.copied;
        setTimeout(() => {
            button.textContent = label;
        }, 2000);
    });
}

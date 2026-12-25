// The page in front of Harbor's window (see cover in background.js). The browser only draws the tabs behind it, and so
// only runs their animations and takes their screenshots, while something in the window changes. So this page changes
// a little, from the moment an agent does something until 30 s later.
import { api } from "./shared.js";

const beat = document.getElementById("beat");
let until = 0;
let running = false;

function frame() {
  beat.style.opacity = beat.style.opacity === "1" ? "0.99" : "1";
  running = Date.now() < until;
  if (running) requestAnimationFrame(frame);
}

function draw() {
  until = Date.now() + 30_000;
  if (!running) requestAnimationFrame(frame);
  running = true;
}

api.runtime.onMessage.addListener((msg) => void (msg.type === "draw" && draw()));
draw();

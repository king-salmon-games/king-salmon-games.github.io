import { createRoot } from "react-dom/client";
import TestPage from "./page";

const stage = document.getElementById("simulation")!;
const frame = document.getElementById("frame")!;
const hint = document.getElementById("hint")!;
const copy = document.getElementById("copy") as HTMLButtonElement;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const touch = matchMedia("(pointer: coarse)");
let launched = false;
let ready = false;
let failed = false;

function onReady() {
  if (ready || failed) return;
  ready = true;
  frame.classList.add("ready");
  hint.textContent = touch.matches ? "Tap to launch a photon" : "Click to launch a photon";
}

function onError() {
  if (failed) return;
  failed = true;
  frame.classList.remove("ready", "launched");
  hint.textContent = "WebGL 2 is required to interact.";
  root.unmount();
}

const root = createRoot(stage, { onUncaughtError: onError });
function render() {
  if (failed) return;
  const playing = !document.hidden && (!reduced.matches || launched);
  root.render(<TestPage playing={playing}
    onPlay={onPlay} onReady={onReady} onError={onError} />);
}

function onPlay() {
  if (launched) return;
  launched = true;
  frame.classList.add("launched");
  if (reduced.matches) render();
}

reduced.onchange = render;
document.addEventListener("visibilitychange", render);
render();

const shareLabel = copy.querySelector("span")!;
const url = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')!.href;
let reset: number;
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText(url);
    shareLabel.textContent = "Copied!";
    clearTimeout(reset);
    reset = window.setTimeout(() => { shareLabel.textContent = "Copy link"; }, 2200);
  } catch {
    window.prompt("Copy this link", url);
  }
};

import { createRoot } from "react-dom/client";
import TestPage from "./page";

const stage = document.getElementById("simulation")!;
const frame = document.getElementById("frame")!;
const hint = document.getElementById("hint")!;
const playback = document.getElementById("playback") as HTMLButtonElement;
const expand = document.getElementById("expand") as HTMLButtonElement;
const copy = document.getElementById("copy") as HTMLButtonElement;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let paused = reduced.matches;
let ready = false;
let failed = false;

function onReady() {
  if (ready || failed) return;
  ready = true;
  frame.classList.add("ready");
  playback.hidden = false;
  hint.textContent = "Tap or click beside the black hole to launch a photon.";
}

function onError() {
  if (failed) return;
  failed = true;
  frame.classList.remove("ready");
  playback.hidden = true;
  hint.textContent = "Showing a still image. Open in a browser with WebGL 2 to interact.";
  root.unmount();
}

const root = createRoot(stage, { onUncaughtError: onError });
function render() {
  if (failed) return;
  playback.setAttribute("aria-label", paused ? "Play simulation" : "Pause simulation");
  root.render(<TestPage playing={!paused && !document.hidden}
    onPlay={onPlay} onReady={onReady} onError={onError} />);
}

function onPlay() {
  if (paused) {
    paused = false;
    render();
  }
}

playback.onclick = () => { paused = !paused; render(); };
reduced.onchange = () => { paused = reduced.matches; render(); };
document.addEventListener("visibilitychange", render);
render();

function setExpanded(value: boolean) {
  frame.classList.toggle("expanded", value);
  expand.setAttribute("aria-label", value ? "Exit expanded view" : "Expand simulation");
  document.querySelector("header")!.inert = value;
  document.querySelector(".intro")!.inert = value;
  document.querySelector("footer")!.inert = value;
}
expand.onclick = () => setExpanded(!frame.classList.contains("expanded"));
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && frame.classList.contains("expanded")) {
    setExpanded(false);
    expand.focus();
  }
});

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

// Renders promo.html to MP4 with a Chromium-based browser and ffmpeg. No npm packages.
// Usage: node render.mjs [width] [height] [outfile] [--page sheep] [--stills t1,t2,...]
// --page picks the film: "sheep" (default, the story spot) or "promo" (the first cut).
import { spawn } from "node:child_process";
import { readFileSync, existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), si = args.indexOf("--stills");
const stills = si >= 0 ? args.splice(si, 2)[1].split(",").map(Number) : null;
const pi = args.indexOf("--page"), PAGE = pi >= 0 ? args.splice(pi, 2)[1] : "sheep";
const W = +args[0] || 1920, H = +args[1] || 1080, OUT = args[2] || join(HERE, `out/beds-beds-beds-${PAGE}-${W}x${H}.mp4`);
const FPS = 30, DUR = 30, PORT = 9400 + Math.floor(Math.random() * 500);
const BROWSER = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"].find(existsSync);
if (!BROWSER) throw new Error("No Chromium-based browser found");

const c = JSON.parse(readFileSync(join(HERE, "../site.config.json"), "utf8"));
const cfg = {
  name: c.name, tagline: c.tagline, street: c.address.street, city: `${c.address.city}, ${c.address.state}`, cityLine: `${c.address.city}, ${c.address.state} ${c.address.zip}`, phone: c.phoneDisplay, asOf: c.dealsAsOf,
  deals: c.deals.slice(0, 3).map((d) => ({ label: `${d.size} · ${d.kind === "set" ? "mattress set" : "mattress"}`, name: d.brand ? `${d.brand} ${d.model}` : d.name, price: +d.price, prefix: d.prefix })),
};

const url = `${pathToFileURL(join(HERE, PAGE + ".html"))}?w=${W}&h=${H}&capture=1`;
const browser = spawn(BROWSER, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "promo-"))}`, "--hide-scrollbars", "--no-first-run", "--disable-gpu", `--window-size=${W},${H}`, url], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let target;
  for (let i = 0; i < 60 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === "page" && t.url.includes(PAGE + ".html")); } catch {} }
  if (!target) throw new Error("Browser did not start");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pending = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
  const evaluate = (expression) => new Promise((res, rej) => { const n = ++id; pending.set(n, (d) => (d.error || d.result.exceptionDetails ? rej(new Error(JSON.stringify(d.error || d.result.exceptionDetails.exception?.description || d.result.exceptionDetails))) : res(d.result.result.value))); ws.send(JSON.stringify({ id: n, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } })); });
  for (let i = 0; i < 40; i++) { if (await evaluate("typeof window.ready").catch(() => "") === "object") break; await sleep(250); }
  console.log("fonts loaded:", await evaluate("window.ready"));
  await evaluate(`setConfig(${JSON.stringify(cfg)})`);

  if (stills) {
    for (const t of stills) { const f = join(HERE, `out/still-${PAGE}-${W}x${H}-${String(t).padStart(4, "0")}.jpg`); writeFileSync(f, Buffer.from(await evaluate(`grab(${t})`), "base64")); console.log(f); }
  } else {
    const wav = join(HERE, PAGE === "promo" ? "out/soundtrack.wav" : `out/soundtrack-${PAGE}.wav`);
    const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", ...(existsSync(wav) ? ["-i", wav] : []), "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", OUT], { stdio: ["pipe", "inherit", "inherit"] });
    const done = new Promise((r, j) => ff.on("close", (code) => (code ? j(new Error("ffmpeg failed")) : r())));
    for (let f = 0; f < FPS * DUR; f++) {
      const jpg = Buffer.from(await evaluate(`grab(${f / FPS})`), "base64");
      if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once("drain", r));
      if (f % 150 === 0) console.log(`frame ${f}/${FPS * DUR}`);
    }
    ff.stdin.end(); await done; console.log("wrote", OUT);
  }
  ws.close();
} finally { browser.kill(); }

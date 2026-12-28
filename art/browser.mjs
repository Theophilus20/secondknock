/** Opens one hidden browser page for the art scripts, and closes it when they are done. */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const PLACES = [process.env.BROWSER, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"];

/** Calls `use` with a folder to write pages in, and `send`, which speaks the browser's DevTools protocol. */
export async function withPage(use) {
  const browser = PLACES.find((b) => b && existsSync(b));
  if (!browser) throw new Error("Set BROWSER to a Chrome or Edge program");
  const work = mkdtempSync(path.join(tmpdir(), "sk-art-"));
  const run = spawn(browser, ["--headless=new", "--remote-debugging-port=0", "--ignore-gpu-blocklist", "--hide-scrollbars", "--no-first-run", "--disable-sync", "--allow-file-access-from-files", `--user-data-dir=${path.join(work, "profile")}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const ended = new Promise((r) => run.once("exit", r));
  let socket, send;
  try {
    const main = await Promise.race([
      new Promise((ok) => { let s = ""; run.stderr.on("data", (d) => { s += d; const m = /ws:\/\/\S+/.exec(s); if (m) ok(m[0]); }); }),
      sleep(30_000).then(() => { throw new Error("The browser did not start"); }),
    ]);
    const list = await (await fetch(main.replace("ws:", "http:").replace(/\/devtools.*/, "/json"))).json();
    socket = new WebSocket(list.find((t) => t.type === "page").webSocketDebuggerUrl);
    await new Promise((ok, no) => { socket.onopen = ok; socket.onerror = no; });
    let id = 0;
    const waiting = new Map();
    socket.onmessage = (e) => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m); waiting.delete(m.id); };
    send = (method, params = {}) => new Promise((ok, no) => {
      waiting.set(++id, (m) => (m.error ? no(new Error(m.error.message)) : ok(m.result)));
      socket.send(JSON.stringify({ id, method, params }));
    });
    return await use({ work, send });
  } finally {
    send?.("Browser.close").catch(() => {});
    await Promise.race([ended, sleep(4000)]);
    if (run.exitCode === null) run.kill("SIGKILL");
    socket?.close();
    // A helper process can keep this pipe open, and Node would wait for it.
    run.stderr.destroy();
    run.unref();
    // Windows holds the profile for a moment after the browser closes. Node's own retries wait on every file in it.
    for (const wait of [300, 1500]) {
      await sleep(wait);
      try { rmSync(work, { recursive: true, force: true }); break; } catch { /* the system clears its temporary folder */ }
    }
  }
}

/** Waits for a value the page sets once it has finished. */
export async function result(send, expression, limit = 120_000) {
  for (const end = Date.now() + limit; Date.now() < end; await sleep(150)) {
    const { result: r } = await send("Runtime.evaluate", { expression, returnByValue: true });
    if (r.value) return r.value;
  }
  throw new Error(`The page did not finish: ${expression}`);
}

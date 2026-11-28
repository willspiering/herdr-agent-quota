// npm run screenshots: native screenshots of the mod for the README, from made-up data only.
//
// Starts a second, throwaway Herdr window with its own home folder, its own herdr-core session and
// a throwaway HOME, so none of the person's spaces, terminals, layouts or sign-ins can show up.
// The mod installed there reads scripts/demo/providers.js (fixed Claude, Codex and Grok readings;
// nothing is fetched and no sign-in is opened), and the agents are scripts/demo/agent.sh: stand-ins
// that print a made-up transcript and report a status the way agents do. Everything is removed at
// the end (--keep leaves the window open to look around; quit it with Ctrl+Q).
//
// Shots land in docs/images/. Needs herdr-app and hc on PATH, and ImageMagick for the crops.
import { mkdtemp, mkdir, cp, rm, writeFile, readFile } from "node:fs/promises";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const out = join(root, "docs/images");
const keep = process.argv.includes("--keep");
const W = 1440, H = 900;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Short paths: herdr-core's and Herdr's sockets must fit in 107 bytes.
const base = await mkdtemp(join(process.platform === "darwin" ? "/tmp" : tmpdir(), "aqd-"));
const home = join(base, "h"), appHome = join(base, "c/herdr-app"), src = join(base, "src");
const env = { ...process.env, HOME: home, HERDR_APP_HOME: appHome, HC_SESSION: `aqd${process.pid}`,
  XDG_CONFIG_HOME: join(base, "c"), XDG_STATE_HOME: join(base, "s"), XDG_DATA_HOME: join(base, "d"),
  XDG_CACHE_HOME: join(base, "k"), DO_NOT_TRACK: "1", HERDR_TELEMETRY: "0" };
if (process.platform === "linux") {
  const runtime = process.env.XDG_RUNTIME_DIR;
  // The window still has to reach the real compositor once XDG_RUNTIME_DIR moves.
  if (runtime && process.env.WAYLAND_DISPLAY && !process.env.WAYLAND_DISPLAY.startsWith("/")) env.WAYLAND_DISPLAY = join(runtime, process.env.WAYLAND_DISPLAY);
  env.XDG_RUNTIME_DIR = join(base, "r");
}

const run = (cmd, args, { check = true, cwd = home } = {}) => {
  const r = spawnSync(cmd, args, { cwd, env, encoding: "utf8", timeout: 60000 });
  if (check && (r.error || r.status !== 0)) throw new Error(`${cmd} ${args.join(" ")} failed: ${r.error?.message ?? r.stderr}`);
  return r.stdout;
};
const herdr = (command, args = {}) => run("herdr-app", ["do", command, JSON.stringify(args)]);
const shot = async name => { const file = join(out, `${name}.png`); run("herdr-app", ["shot", file]); return file; };
const listSpaces = () => JSON.parse(run("herdr-app", ["ls"])).spaces;

async function until(what, test, ms = 30000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(500)) if (await test()) return;
  throw new Error(`Timed out waiting for ${what}.`);
}

let app = null;
try {
  for (const dir of ["r", "c", "s", "d", "k"]) await mkdir(join(base, dir), { recursive: true, mode: 0o700 });
  await mkdir(out, { recursive: true });

  // Made-up projects, each a git repo on a made-up branch (the sidebar shows the branch).
  const projects = { "acme-storefront": "feature/coupons", "orders-api": "perf/order-history", "field-notes": "main" };
  for (const [name, branch] of Object.entries(projects)) {
    const dir = join(home, "projects", name);
    await mkdir(dir, { recursive: true });
    run("git", ["init", "-q", "-b", "main"], { cwd: dir });
    run("git", ["-c", "user.name=Demo", "-c", "user.email=demo@example.com", "commit", "-q", "--allow-empty", "-m", "init"], { cwd: dir });
    if (branch !== "main") run("git", ["checkout", "-q", "-b", branch], { cwd: dir });
  }

  // A size Herdr restores on non-tiling desktops; Hyprland is resized below.
  await mkdir(appHome, { recursive: true });
  await writeFile(join(appHome, "window.json"), JSON.stringify({ state: "normal", bounds: [80, 80, W, H] }));
  // Skip Herdr's first-run welcome, which would otherwise sit over the shots.
  await writeFile(join(appHome, "shared.json"), JSON.stringify({ "frame.welcomed": true }));
  app = spawn("herdr-app", [], { cwd: home, env, stdio: "ignore", detached: true });
  app.unref(); // with --keep, the window outlives this script
  await until("the demo window", () => run("herdr-app", ["status"], { check: false }).includes('"layout"'));
  closeOverlays();
  if (spawnSync("hyprctl", ["version"]).status === 0) fitHyprland(app.pid);

  // The mod, with its providers swapped for the demo ones before Herdr ever loads it.
  await cp(join(root, "mods"), join(src, "mods"), { recursive: true });
  await cp(join(root, "scripts"), join(src, "scripts"), { recursive: true });
  await cp(join(root, "scripts/demo/providers.js"), join(src, "mods/agent-quota/providers/index.js"));
  await writeFile(join(src, "package.json"), await readFile(join(root, "package.json")));
  run("node", [join(src, "scripts/install.mjs")], { cwd: src });

  // Spaces and stand-in agents. The first space replaces the one Herdr opened at start.
  const [first] = listSpaces();
  const agent = (app, state, transcript) => [join(root, "scripts/demo/agent.sh"), app, state, join(root, "scripts/demo/transcripts", transcript)];
  const folder = name => join(home, "projects", name);
  herdr("space.new", { folder: folder("acme-storefront"), tab: "checkout", argv: agent("claude-code", "working", "claude-storefront.txt") });
  herdr("tab.new", { folder: folder("acme-storefront"), name: "review", focus: false, argv: agent("claude-code", "idle", "claude-review.txt") });
  herdr("space.new", { folder: folder("orders-api"), tab: "slow orders", focus: false, argv: agent("codex", "blocked", "codex-api.txt") });
  herdr("space.new", { folder: folder("field-notes"), tab: "changelog", focus: false, argv: agent("grok", "idle", "grok-notes.txt") });
  if (first) herdr("space.close", { id: first.id, confirmed: true });
  await until("the demo agents", () => listSpaces().flatMap(s => s.tabs.flatMap(t => t.terminals)).filter(t => t.status).length === 4);

  // Readings: the strip reads on start; ask again in case that read began before the agents.
  herdr("agent-quota.refresh");
  const data = async () => JSON.parse(await readFile(join(appHome, "shared.json"), "utf8"))["agent-quota.v1.data"];
  await until("the demo readings", async () => ((await data())?.providers ?? []).length === 3, 60000);
  await sleep(15000); // let the "needs you" notice fade

  // Crops in points; a negative x or y counts from the right or bottom edge of the shot.
  const crop = (file, name, [x, y, w, h]) => {
    const [width, height] = run("magick", ["identify", "-format", "%w %h", file]).trim().split(" ").map(Number);
    const scale = width / W, s = v => Math.round(v * scale);
    const left = x < 0 ? width + s(x) : s(x), top = y < 0 ? height + s(y) : s(y);
    run("magick", [file, "-crop", `${s(w)}x${s(h)}+${left}+${top}`, "+repage", join(out, `${name}.png`)]);
  };

  herdr("layout.show", { id: "agent-quota-panel" });
  await sleep(1500);
  closeOverlays();
  const overview = await shot("overview");
  crop(overview, "dashboard", [-468, 50, 460, 814]);
  crop(overview, "strip", [-560, -30, 560, 30]);

  herdr("agent-quota.settings");
  await sleep(1500);
  closeOverlays();
  const settings = await shot("settings-window");
  crop(settings, "settings", [-468, 50, 460, 814]);
  await rm(settings);

  // Pane headers: setup's --headers variant.
  herdr("layout.hide", { id: "agent-quota-panel" });
  run("node", [join(src, "scripts/install.mjs"), "--headers"], { cwd: src });
  await sleep(2500);
  closeOverlays();
  const headers = await shot("headers-window");
  crop(headers, "headers", [277, 50, W - 285, 32]);
  await rm(headers);

  console.log(`Screenshots in ${out}`);
  if (keep) {
    const vars = ["HOME", "HERDR_APP_HOME", "HC_SESSION", "XDG_CONFIG_HOME", "XDG_STATE_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_RUNTIME_DIR", "WAYLAND_DISPLAY"];
    await writeFile(join(base, "env.sh"), vars.filter(v => env[v]).map(v => `export ${v}=${JSON.stringify(env[v])}`).join("\n") + "\n");
    console.log(`Demo window left open. To drive it: . ${join(base, "env.sh")} (then herdr-app, hc); remove ${base} when done.`);
  }
} finally {
  if (!keep) {
    run("herdr-app", ["do", "app.quit", "{}"], { check: false });
    run("hc", ["server", "stop"], { check: false });
    await sleep(1000);
    await rm(base, { recursive: true, force: true });
  }
}

// Close anything Herdr opened over the window (a welcome, a toast's dialog).
function closeOverlays() {
  const { overlays = [] } = JSON.parse(run("herdr-app", ["status"]));
  for (const id of overlays) herdr("overlay.close", { id });
}

// Hyprland tiles new windows: float only the demo window and give it the shot size.
function fitHyprland(pid) {
  const clients = JSON.parse(spawnSync("hyprctl", ["clients", "-j"], { encoding: "utf8" }).stdout || "[]");
  const win = clients.find(c => c.pid === pid);
  if (!win) return;
  const target = `address:${win.address}`;
  // Lua-config Hyprland first, then the classic dispatchers.
  const lua = [`hl.dsp.window.float({ action = 'enable', window = '${target}' })`, `hl.dsp.window.resize({ x = ${W}, y = ${H}, window = '${target}' })`, `hl.dsp.window.center({ window = '${target}' })`];
  const classic = [["setfloating", target], ["resizewindowpixel", `exact ${W} ${H},${target}`], ["centerwindow"]];
  const ok = lua.every(d => spawnSync("hyprctl", ["dispatch", d], { encoding: "utf8" }).stdout.trim() === "ok");
  if (!ok) for (const args of classic) spawnSync("hyprctl", ["dispatch", ...args]);
}

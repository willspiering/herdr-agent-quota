// Demo providers for screenshots (npm run screenshots). The screenshot script copies this over
// providers/index.js in a throwaway Herdr home, so the mod draws fixed readings for Claude, Codex
// and Grok: no sign-in file is opened and nothing is fetched. Never installed for real use.
import { limit, lane } from "./common.js";
import * as claude from "./claude.js";
import * as codex from "./codex.js";
import * as grok from "./grok.js";

const HOUR = 3600000, DAY = 24 * HOUR, FIVE_HOURS = 18000, SEVEN_DAYS = 604800;
const at = (now, ms) => new Date(now + ms).toISOString();
const demo = (provider, read) => ({ ...provider, read: io => read(io.now) });

export const ADAPTERS = [
  demo(claude, now => lane("claude", "Claude", now, { plan: "max", windows: [
    limit(now, { id: "five_hour", label: "session", kind: "session", percentUsed: 46, resetsAt: at(now, 2 * HOUR + 14 * 60000), windowSeconds: FIVE_HOURS }),
    limit(now, { id: "seven_day", label: "week", kind: "weekly", percentUsed: 38, resetsAt: at(now, 4 * DAY + 3 * HOUR), windowSeconds: SEVEN_DAYS }),
    limit(now, { id: "model:opus", label: "Opus week", kind: "model", percentUsed: 21, resetsAt: at(now, 4 * DAY + 3 * HOUR), windowSeconds: SEVEN_DAYS }),
  ] })),
  demo(codex, now => lane("codex", "Codex", now, { account: "codex-home", plan: "pro", windows: [
    limit(now, { id: "five_hour", label: "session", kind: "session", percentUsed: 72, resetsAt: at(now, 1 * HOUR + 5 * 60000), windowSeconds: FIVE_HOURS }),
    limit(now, { id: "weekly", label: "week", kind: "weekly", percentUsed: 57, resetsAt: at(now, 2 * DAY + 9 * HOUR), windowSeconds: SEVEN_DAYS }),
  ] })),
  demo(grok, now => lane("grok", "Grok", now, { plan: "SuperGrok", windows: [
    limit(now, { id: "credits", label: "week", kind: "weekly", percentUsed: 18, resetsAt: at(now, 5 * DAY + 20 * HOUR), windowSeconds: SEVEN_DAYS }),
  ] })),
];
export const ALIASES = Object.fromEntries(ADAPTERS.flatMap(a => a.agents.map(name => [name, a.id])));
export const LABELS = Object.fromEntries(ADAPTERS.map(a => [a.id, a.label]));
export const ICONS = Object.fromEntries(ADAPTERS.map(a => [a.id, a.icon]));

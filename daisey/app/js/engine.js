// The Now engine, in three gates (DAISEY_SPEC "Now engine logic"):
//   Gate 1 — can it be done now?        filterOut
//   Gate 2 — what does leaving it cost? deadline, stakes, priority, area, neglect
//   Gate 3 — does it fit this gap?      window, momentum, batch, learned, skips
// then a why line from the factors that gave the most.
// PURE: no Firebase, no DOM. The clock is only read as a default, and all
// dates are local time, so the node tests in daisey/test/v1/ drive it with
// fixed moments. Every number lives in weights.js.
import * as W from "./weights.js";
import { localDate, logicalDate, durText, notYet, leftMinutes, progressOf, LABELS, isGuess, estText, INBOX, placeOf, needsLaptop } from "./model.js";
import { officeOpen, officeMinutesLeft } from "./holidays.js";
import { cleanRoutine, weekState } from "./routine.js";
import { focusFit, focusBand } from "./profile.js";

const MIN = 60000;
const DAY = 86400000;
// Every scoring factor, in why-line tie order (earlier wins a tie).
const FACTORS = ["deadline", "routine", "fit", "stakes", "office", "progress", "flow", "batch", "spot", "priority", "area", "window", "momentum", "neglect", "learned", "focus"];
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const key = (p) => String(p || "").trim().toLowerCase();
const pad = (n) => String(n).padStart(2, "0");
const hhmm = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

// ---------- Step 1: the moment ----------

export function timeBucket(now = Date.now()){
  const d = new Date(now), h = d.getHours();
  return {
    part: h < W.AFTERNOON_FROM ? "morning" : h < W.EVENING_FROM ? "afternoon" : "evening",
    weekend: W.WEEKEND_DAYS.includes(d.getDay()),
  };
}

// The free window from the calendar's busy events ({ title, start, end },
// ISO strings, sorted). In an event → 0 until it ends. Else minutes until
// the next one, less EVENT_BUFFER (readMoment caps it). restOfDay: nothing else today.
// `until` (ms): the end of the day hours — free time stops there too.
export function freeWindow(events, now = Date.now(), until = null){
  const ev = events.map((e) => ({ ...e, title: e.title, start: Date.parse(e.start), end: Date.parse(e.end) }));
  const current = ev.find((e) => e.start <= now && now < e.end) || null;
  if (current) return { window: 0, current, next: null, restOfDay: false };
  const next = ev.find((e) => e.start > now) || null;
  const restOfDay = !next || localDate(next.start) !== localDate(now);
  // EVENT_BUFFER: leave room before the next event (2026-10-06).
  let window = next ? Math.max(0, Math.floor((next.start - now) / MIN) - W.EVENT_BUFFER) : W.WINDOW_CAP;
  if (until != null) window = Math.max(0, Math.min(window, Math.floor((until - now) / MIN)));
  // end (ms): where the free time stops, a fixed time the clock doesn't move.
  const ends = [next && next.start - W.EVENT_BUFFER * MIN, until].filter((x) => x != null);
  return { window, current: null, next: restOfDay ? null : next, restOfDay, end: ends.length ? Math.max(now, Math.min(...ends)) : null };
}

// The project a calendar event is a block for: its title equals a project's
// name, or holds it as whole words ("Daisey work" → Daisey). Longest name
// wins, so "Monster Punk audio" beats a project called "Monster". Inbox
// never counts. Case-insensitive; Hebrew prefix letters aren't stripped.
export function matchProject(title, projects){
  const words = String(title || "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  let best = null;
  for (const p of new Set(projects)) {
    const name = String(p || "").trim();
    if (!name || name.toLowerCase() === "inbox") continue;
    const pw = name.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
    if (!pw.length) continue;
    const hit = words.some((_, i) => pw.every((w, j) => words[i + j] === w));
    if (hit && (!best || name.length > best.length)) best = name;
  }
  return best;
}

// Everything the engine knows about right now. All optional:
//   window          free minutes (no calendar → 60), capped at 180
//   realWindow      false = the window is a stand-in: it still filters what
//                   fits, but earns no window-fit points
//   nextEvent       title of the next calendar event ("…, before teaching")
//   windowEnd       ms the free time ends (next event, block, day end, what
//                   the user said): the reason's window stops there
//   anchors         { task id: ms } when each task on screen came up: its
//                   reason's window starts there, held, so "now · 20:35–20:50"
//                   stays still while the clock moves (default now)
//   place           home · out · anywhere · walk · ride · train · bus · car
//                   · spot (a saved place other than Home; `spot` names it)
//                   (where.js; default anywhere)
//   blockProject    a calendar block named after a project, or a block taken
//                   from the card: only its tasks
//   blockMode       "admin" | "deep" inside a block: only tasks of that kind (fitsMode)
//   lastProject     project last started or finished today
//   recentProjects  projects worked on in the last 2 days
//   flowProject     project just stopped or finished (W.FLOW.gapMinutes), or
//                   the plan's previous pick: stay in it if it fits
//   projectTiers    { project name: "focus" | "keep" | "background" }
//   projectCaps     { project name: max tasks a day }
//   projectDone     { project name: tasks done today (the plan adds its picks) }
//   areaDone        { area: tasks worked this week } — area balance
//   sessionSkips    ids hidden by Not now this session
//   skipsToday      { id: count } — the skip penalty
//   learnStats      { "type|bucket": { starts, skips } } — learned fit
//   booked          { id: slot start ms } — booked tasks wait for their slot
//   phoneOk         ids of Computer tasks the phone can do (phone.js)
//   projectDue      { project name: "YYYY-MM-DD" } — a project's own due date
export function readMoment(input = {}){
  const now = input.now ?? Date.now();
  const w = Number(input.window);
  return {
    now,
    today: logicalDate(now),
    window: clamp(Number.isFinite(w) && input.window !== "" && input.window != null ? Math.round(w) : W.NO_CALENDAR_WINDOW, 0, W.WINDOW_CAP),
    realWindow: input.realWindow !== false,
    nextEvent: input.nextEvent || null,
    windowEnd: Number.isFinite(input.windowEnd) ? input.windowEnd : null,
    anchors: Object.fromEntries(Object.entries(input.anchors || {}).filter(([, at]) => Number.isFinite(at) && at <= now)),
    bucket: timeBucket(now),
    place: W.PLACES.includes(input.place) ? input.place : "anywhere",
    officeOpen: officeOpen(now),
    officeLeft: officeMinutesLeft(now),
    blockProject: input.blockProject ? key(input.blockProject) : null,
    blockMode: input.blockProject && W.BLOCK_MODES.includes(input.blockMode) ? input.blockMode : null,
    spot: W.PLACES.includes(input.place) && input.place === "spot" && input.spot ? String(input.spot) : null,
    lastProject: input.lastProject || null,
    recentProjects: (input.recentProjects || []).map(key),
    flowProject: input.flowProject && key(input.flowProject) !== key(INBOX) ? key(input.flowProject) : null,
    projectTiers: Object.fromEntries(Object.entries(input.projectTiers || {}).map(([p, t]) => [key(p), t])),
    projectCaps: Object.fromEntries(Object.entries(input.projectCaps || {}).filter(([, n]) => Number.isInteger(n) && n > 0).map(([p, n]) => [key(p), n])),
    projectDone: Object.fromEntries(Object.entries(input.projectDone || {}).map(([p, n]) => [key(p), n])),
    projectDue: Object.fromEntries(Object.entries(input.projectDue || {}).filter(([, d]) => /^\d{4}-\d{2}-\d{2}$/.test(d || "")).map(([p, d]) => [key(p), d])),
    areaDone: input.areaDone || {},
    sessionSkips: new Set(input.sessionSkips || []),
    skipsToday: input.skipsToday || {},
    learnStats: input.learnStats || {},
    // The tracker profile (profile.js): focus hours, how much you hop between projects. null: none.
    profile: input.profile?.ok ? input.profile : null,
    booked: input.booked || {},
    // Routines' sessions already on the calendar (routine.routineCalendar).
    routineCal: input.routineCal || {},
    phoneOk: new Set(input.phoneOk || []),
  };
}

// ---------- Gate 1: can it be done now? ----------

// The minutes a task can have now: the window, cut short at 16:00 for a
// task that needs offices open.
const windowFor = (task, m) => (task.openHours === "office" ? Math.min(m.window, m.officeLeft) : m.window);

// Can the task be done at this place? Not where it was skipped as "Not
// here", and not where its own place is blocked (PLACE_BLOCKS) — except a
// call while driving. The plan asks the same of a ride (proposal.js).
// A laptop task is shut out where the laptop is, unless phoneOk (phone.js)
// says the phone can do it too.
export function fitsPlace(task, place, phoneOk = null){
  if ((task.notAt || []).includes(place)) return false;
  if (place === "car" && W.DRIVING_TYPES.includes(task.type)) return true;
  const blocks = W.PLACE_BLOCKS[place] || [];
  return !blocks.includes(placeOf(task)) && !(blocks.includes("laptop") && needsLaptop(task) && !phoneOk?.has(task.id));
}

// Why a task can't be offered right now, or null if it can.
export function filterOut(task, m){
  if (task.status === "done" || task.status === "dropped") return "done";
  const ends = cleanRoutine(task.routine)?.until;
  if (ends && ends < m.today) return "done"; // a routine past its last day (the show is over)
  if (task.status === "waiting") return "waiting";
  // Started, then waiting for a reply (2026-10-07): nothing to do on it until
  // the reply comes, so it isn't offered. The running card still shows it.
  if (task.onHold) return "waiting";
  if (task.status === "someday") return "someday";
  if ((task.skipsSinceStart || 0) >= W.STALE_SKIPS && !deadlineWithin(task, m.now, W.STALE_KEEP_DEADLINE_DAYS)) return "stale";
  if (notYet(task, m.now)) return "notyet";
  // A routine whose week is covered by what's done and what's on the
  // calendar, or with a session of its own later today: nothing to add.
  // Still short beyond its booked slots (one was skipped): offered in any
  // free time, its next slot notwithstanding.
  if (cleanRoutine(task.routine)) {
    if (m.routineCal[task.id]?.today || !weekState(task, m.today, m.routineCal[task.id]).need) return "routine";
  } else if (m.booked[task.id] > m.now) return "booked";
  if (m.sessionSkips.has(task.id)) return "skipped";
  // A project's daily cap (Mor, 2026-10-21): once that many of its tasks are
  // done today (in the plan: picked), the rest wait for tomorrow. A deadline
  // today still comes; a routine keeps its own weekly count.
  const p = key(task.project) || "inbox";
  const cap = m.projectCaps?.[p];
  if (!task.routine && cap && (m.projectDone?.[p] || 0) >= cap && !deadlineWithin(task, m.now, 0)) return "cap";
  if (m.blockProject && key(task.project) !== m.blockProject) return "block";
  if (m.blockMode && !fitsMode(task, m.blockMode)) return "mode";
  if (!fitsPlace(task, m.place, m.phoneOk)) return "place";
  if (task.openHours === "office" && !m.officeOpen) return "office";
  if (task.openHours === "evening" && new Date(m.now).getHours() < W.EVENING_FROM) return "evening";
  const w = windowFor(task, m);
  if (leftMinutes(task) > w && !(task.canSplit && w >= W.SPLIT_MIN_WINDOW)) return "size";
  return null;
}

// A block's mode (Mor, 2026-11-21: "admin / deep / Daisey"): Admin is the
// admin type; Deep is deep work or anything long. No mode: everything.
export function fitsMode(task, mode){
  if (mode === "admin") return task.type === "admin";
  if (mode === "deep") return task.type === "deep" || leftMinutes(task) >= W.BLOCK.deepMin;
  return true;
}

// ---------- Gate 2: what does leaving it cost? ----------

const dateParts = (s) => s.split("-").map(Number);

export function daysUntil(due, now){
  const [y, mo, d] = dateParts(due), [ty, tm, td] = dateParts(logicalDate(now));
  return Math.round((Date.UTC(y, mo - 1, d) - Date.UTC(ty, tm - 1, td)) / DAY);
}

// A real deadline this many days away or fewer (passed counts).
export const deadlineWithin = (task, now, days) =>
  task.dateKind === "deadline" && !!task.due && daysUntil(task.due, now) <= days;

export function dueAt(task){
  const [y, mo, d] = dateParts(task.due);
  const [hh, mm] = task.dueTime ? task.dueTime.split(":").map(Number) : [23, 59];
  return new Date(y, mo - 1, d, hh, mm).getTime();
}

// A real deadline: past or today 35, sloping through 25 at 2 days and 12 at
// 7 to 0 at 14 (W.DEADLINE_CURVE) — counted that many days earlier for big work still to do (DEADLINE_LEAD_PER_DAY).
// The lead counts the whole project's work due by then, not this task's
// alone (user test #15: six tasks, ~11 h, due in 5 days, each scored as
// "5 days out" and lost to the gym every morning). A task with no deadline
// of its own takes its project's due date (Projects' dates), if earlier.
export function deadlineOf(task, m){
  const own = task.due && task.dateKind === "deadline" ? task.due : null;
  const p = key(task.project), pd = p && p !== "inbox" ? m.projectDue?.[p] : null;
  if (pd && (!own || pd < own)) return { due: pd, project: task.project };
  return own ? { due: own } : null;
}
// Points at x on a line through [x, y] pairs, flat past both ends.
function slope(pts, x){
  if (x <= pts[0][0]) return pts[0][1];
  const i = pts.findIndex(([px]) => x <= px);
  if (i < 0) return pts.at(-1)[1];
  const [[x0, y0], [x1, y1]] = [pts[i - 1], pts[i]];
  return Math.round(y0 + (y1 - y0) * (x - x0) / (x1 - x0));
}
function deadline(task, m, ctx = {}){
  const dl = deadlineOf(task, m);
  if (!dl) return { points: 0, detail: null };
  const days = daysUntil(dl.due, m.now);
  const passed = days < 0 || (days === 0 && !dl.project && !!task.dueTime && m.now >= dueAt(task));
  const left = ctx.dueWork ? ctx.dueWork(task, dl.due) : leftMinutes(task), lead = Math.max(0, Math.ceil(left / W.DEADLINE_LEAD_PER_DAY) - 1);
  return { points: slope(W.DEADLINE_CURVE, days - lead), detail: { days, passed, lead, left, due: dl.due, project: dl.project || null } };
}
// Minutes still to do in a task's project that are due by `due` (the task
// itself counted once). The Inbox isn't a project: its tasks stand alone.
function dueWorkOf(tasks, m){
  const by = new Map();
  for (const t of tasks) {
    const p = key(t.project), dl = t.status === "ready" && p && p !== "inbox" && deadlineOf(t, m);
    if (dl) by.set(p, [...(by.get(p) || []), { id: t.id, due: dl.due, left: leftMinutes(t) }]);
  }
  return (task, due) => {
    const mine = leftMinutes(task), list = by.get(key(task.project)) || [];
    return mine + list.filter((x) => x.id !== task.id && x.due <= due).reduce((s, x) => s + x.left, 0);
  };
}


// A routine: how far behind its week is (W.ROUTINE).
function routine(task, m){
  if (!cleanRoutine(task.routine)) return { points: 0, detail: null };
  const s = weekState(task, m.today, m.routineCal[task.id]);
  if (!s.need) return { points: 0, detail: null };
  const R = W.ROUTINE;
  // Behind means behind an even pace: the days already over should have had
  // their share. A fresh week isn't behind, however many it asks for (Mor,
  // 2026-10-11, a Sunday: a 4×-a-week routine in Keep going came before a
  // Focus task, on the card and in the plan).
  const behind = s.need * 2 >= s.daysLeft && s.done + s.ahead < Math.floor(s.per * s.gone / s.len);
  // The week's count is the reason a routine is up, so it always leads the why.
  return { points: s.need >= s.daysLeft ? R.last : behind ? R.behind : R.due, why: R.why, detail: s };
}

// A Job Hunt task (jobs.js): the card's fit leans on the pick, and says so first.
function fit(task){
  const n = task.source?.app === "jobhunt" ? Number(task.source.fit) : 0;
  if (!(n >= 1 && n <= 10)) return { points: 0, detail: null };
  return { points: Math.max(0, n - 5) * W.FIT.per, why: W.FIT.why, detail: { fit: n, why: String(task.source.why || "").trim() } };
}

function stakes(task){
  return { points: W.STAKES[task.stakes] || 0, detail: { kind: task.stakes } };
}

// The area furthest behind gets up to 12: how little the area got this week
// compared with the busiest one. An even week gives nobody points.
export function areaBalance(task, m, areas){
  const a = task.area;
  if (!a || !areas.length) return { points: 0, detail: null };
  const done = (x) => m.areaDone[x] || 0;
  const counts = areas.map(done), max = Math.max(...counts), min = Math.min(...counts);
  if (max === min) return { points: 0, detail: null };
  return { points: Math.round(W.AREA_BALANCE_MAX * (max - done(a)) / (max - min)), detail: { area: a, done: done(a) } };
}

// The project's tier on the Projects page (Mor, 2026-10-08): Focus, Keep
// going, Background (weights TIER). No tier set → keep. The Inbox (or no
// project, which is the Inbox) ranks like any project: moved to Background,
// its tasks wait too (Mor, 2026-10-11).
export function tierOf(task, m){
  const t = m.projectTiers[key(task.project) || "inbox"];
  return W.TIERS.includes(t) ? t : "keep";
}
function priority(task, m){
  const tier = tierOf(task, m);
  return { points: W.TIER[tier], detail: { tier } };
}

// Days since real work (Start, time, Done: workedAt), else since it was
// added. Not touchedAt: a skip, Later or an edit moves that, so a task you
// kept dodging read as freshly looked after (2026-10-06).
function neglect(task, m){
  const since = task.workedAt ?? task.createdAt ?? task.touchedAt ?? m.now;
  const days = Math.max(0, Math.floor((m.now - since) / DAY));
  return { points: Math.min(W.NEGLECT_MAX, days * W.NEGLECT_PER_DAY), detail: { days } };
}

// ---------- Gate 3: does it fit this gap? ----------


function windowFit(task, m){
  if (!m.realWindow) return { points: 0, detail: null };
  const w = windowFor(task, m);
  const r = w > 0 ? leftMinutes(task) / w : Infinity;
  const fit = r > 1 ? "piece" : r >= 0.5 ? "full" : r >= 0.25 ? "half" : "small";
  // Where the stated window has to stop: the free time's end, else (office
  // hours, the 3 h cap, no end given) now plus the minutes there are, on a
  // round five.
  const r5 = (ms) => Math.round(ms / (5 * MIN)) * 5 * MIN;
  const end = m.windowEnd != null && m.windowEnd <= m.now + (w + 1) * MIN ? m.windowEnd : r5(m.now + w * MIN);
  return { points: W.WINDOW_FIT[fit], detail: { fit, window: w, nextEvent: m.nextEvent, need: leftMinutes(task), at: m.anchors[task.id] ?? m.now, end } };
}

// Flow (Mor, 2026-10-12): another task of the project just worked on, whole
// in the time there is, keeps you in it instead of switching. A routine
// isn't project work; a task too big for the window would break off mid-way.
function flowOn(task, m){
  return !!m.flowProject && key(task.project) === m.flowProject && !task.routine
    && (!m.realWindow || leftMinutes(task) <= windowFor(task, m));
}
function flow(task, m){
  // Someone who hops between projects a lot gains more from a run (profile.switchCost).
  return flowOn(task, m) ? { points: Math.round(W.FLOW.points * (1 + W.FLOW.switch * (m.profile?.switchCost || 0))), detail: { project: task.project } } : { points: 0, detail: null };
}

// Flow keeps you in a project, never ahead of a higher tier (Mor, 2026-10-21:
// one Job Hunt pick and its flow ran Job Hunt to the end of the plan, past a
// Focus task that outscored each of them alone). A task flow would lift over
// a higher-tier one loses the flow points.
function flowUnderTier(scored, m){
  const rankOf = (s) => W.TIERS.indexOf(tierOf(s.task, m));
  for (const s of scored) {
    if (!s.parts.flow) continue;
    const best = Math.max(-Infinity, ...scored.filter((o) => rankOf(o) < rankOf(s)).map((o) => o.score - o.parts.flow));
    if (s.score - s.parts.flow < best) { s.score -= s.parts.flow; s.parts.flow = 0; s.details.flow = null; s.whyPoints.flow = 0; }
  }
}

// Flow already says it, stronger: momentum stays quiet then.
function momentum(task, m){
  if (flowOn(task, m)) return { points: 0, detail: null };
  const p = key(task.project);
  if (m.lastProject && p === key(m.lastProject)) return { points: W.MOMENTUM.lastToday, detail: { kind: "today" } };
  if (m.recentProjects.includes(p)) return { points: W.MOMENTUM.recent, detail: { kind: "recent" } };
  return { points: 0, detail: null };
}

// Batches: for each batch type, the offerable tasks of it, smallest first,
// as many as fit the window together (max BATCH.max). Two or more → each
// gets the batch bonus. Returns Map(task id → { type, ids, minutes }).
export function findBatches(tasks, m){
  const out = new Map();
  for (const type of W.BATCH.types) {
    const pool = tasks.filter((t) => t.type === type).sort((a, b) => leftMinutes(a) - leftMinutes(b));
    const ids = [];
    let minutes = 0;
    for (const t of pool) {
      if (ids.length >= W.BATCH.max || minutes + leftMinutes(t) > windowFor(t, m)) break;
      ids.push(t.id); minutes += leftMinutes(t);
    }
    if (ids.length >= W.BATCH.min) for (const id of ids) out.set(id, { type, ids, minutes });
  }
  return out;
}

function batch(task, batches){
  const b = batches.get(task.id);
  return b ? { points: W.BATCH.bonus, detail: b } : { points: 0, detail: null };
}

// How often tasks of this type were started vs skipped at this time of day.
// At a saved place (Studio, Gym…): a task that names it, in its project or
// title, belongs there. Same idea as the old Daisey's place labels.
function spot(task, m){
  const s = key(m.spot);
  if (!s || !(key(task.project).includes(s) || key(task.title).includes(s))) return { points: 0, detail: null };
  return { points: W.SPOT_POINTS, detail: { name: m.spot } };
}

function learned(task, m){
  const s = m.learnStats[`${task.type}|${m.bucket.part}`];
  if (!s) return { points: 0, detail: null };
  // Old evidence fades (W.LEARNED_HALF_LIFE_DAYS from `at`, the last bump).
  const f = s.at ? 0.5 ** (Math.max(0, m.now - s.at) / (W.LEARNED_HALF_LIFE_DAYS * DAY)) : 1;
  const starts = (s.starts || 0) * f, skips = (s.skips || 0) * f;
  const v = W.LEARNED_MAX * (starts - skips) / (starts + skips + W.LEARNED_DAMP);
  return { points: clamp(Math.round(v), W.LEARNED_MIN, W.LEARNED_MAX), detail: { bucket: m.bucket.part, type: task.type } };
}

// Deep work in the hours the tracker shows you work, quick work in the thin
// ones (profile.focusFit). Nothing without a profile.
function focus(task, m){
  const points = focusFit(m.profile, task, m.now, leftMinutes(task));
  return points ? { points, detail: { band: focusBand(m.profile, m.now) } } : { points: 0, detail: null };
}

// Not a score: office-hours tasks get "offices close at 16:00" in the why
// line when closing is near.
function office(task, m){
  if (task.openHours !== "office" || !m.officeOpen || m.officeLeft > W.OFFICE_SOON_MINUTES) return { points: 0, detail: null };
  return { points: 0, why: W.WHY_OFFICE_POINTS, detail: { close: `${pad(W.OFFICE.close)}:00` } };
}

// Not a score: a task well under way says so in the why line.
function progress(task){
  const p = progressOf(task);
  if (p < W.PROGRESS_SAY_MIN) return { points: 0, detail: null };
  return { points: 0, why: W.WHY_PROGRESS_POINTS, detail: { pct: p } };
}

// Score parts, total and the details the why line needs. `ctx` carries what
// depends on the other tasks (batches, areas in play).
export function scoreTask(task, m, ctx = { batches: new Map(), areas: [] }){
  const f = {
    deadline: deadline(task, m, ctx), routine: routine(task, m), fit: fit(task), stakes: stakes(task), priority: priority(task, m), area: areaBalance(task, m, ctx.areas), neglect: neglect(task, m),
    window: windowFit(task, m), flow: flow(task, m), momentum: momentum(task, m), batch: batch(task, ctx.batches), learned: learned(task, m), focus: focus(task, m),
    office: office(task, m), spot: spot(task, m), progress: progress(task),
  };
  const parts = Object.fromEntries(FACTORS.map((k) => [k, f[k].points]));
  const details = Object.fromEntries(FACTORS.map((k) => [k, f[k].detail]));
  const whyPoints = Object.fromEntries(FACTORS.map((k) => [k, f[k].why ?? f[k].points]));
  parts.skips = -W.SKIP_PENALTY * (m.skipsToday[task.id] || 0);
  parts.ignored = -IGNORED_PENALTY * ignoredDays(task, m.now);
  // The nudges together never outvote a real reason (W.SOFT_MAX).
  parts.softCap = -Math.max(0, W.SOFT.reduce((a, k) => a + parts[k], 0) - W.SOFT_MAX);
  const score = Object.values(parts).reduce((a, b) => a + b, 0);
  return { task, score, parts, details, whyPoints };
}

// Higher score first; tie → real deadline first, then higher stakes, then
// the higher project, then smaller size, then older.
export function compare(a, b){
  return b.score - a.score || b.parts.deadline - a.parts.deadline || b.parts.stakes - a.parts.stakes || b.parts.priority - a.parts.priority
    || leftMinutes(a.task) - leftMinutes(b.task) || (a.task.createdAt || 0) - (b.task.createdAt || 0);
}

// ---------- why line ----------
// Phrases are lists of pieces: plain strings, and { name } for anything the
// user typed (a project, a person, an event), which the UI puts in its own
// <bdi> so Hebrew and English never reorder each other. whyText flattens them.

function dateWords(due, days){
  const [y, mo, d] = dateParts(due);
  return days === 0 ? "today" : days === 1 ? "tomorrow"
    : days < 7 ? DAY_NAMES[new Date(y, mo - 1, d).getDay()] : `${MONTHS[mo - 1]} ${d}`;
}

const sizeWords = (n) => (n === 60 ? "hour" : durText(n));
// A reason only restates what the user typed, a calendar fact or the plan
// (2026-10-11: "Dana is waiting on it" came from a name in the title). A
// guessed field still scores, unsaid; a guessed size is said as an estimate.

const PHRASES = {
  // Late says how late (user test 2026-10-11 #14: a 2-day-late invoice read
  // only "costs money").
  deadline: (s, d) => d.passed || d.days < 0 ? [d.project ? [{ name: d.project }, " was due"]
    : d.days < 0 ? `deadline passed ${-d.days === 1 ? "yesterday" : `${-d.days} days ago`}` : "deadline passed"].flat()
    : d.project ? [{ name: d.project }, ` due ${dateWords(d.due, d.days)}${d.lead > 0 ? `, ${estText(s.task, d.left)} still to do` : ""}`]
    : d.lead > 0 ? [`deadline ${dateWords(d.due, d.days)}, ${estText(s.task, d.left)} still to do`]
    : [`deadline ${dateWords(d.due, d.days)}`],
  // The card's dots (ui.weekDots) already show the count, so the words say
  // what the dots can't: "2 more this week, 2 days left" once every day counts.
  // A dated month says its day: "every month on the 12th".
  fit: (s, d) => [`Fit ${d.fit}/10${d.why ? ` · ${d.why.replace(/[\s.]+$/, "")}` : ""}`], // the sentence adds its own full stop
  routine: (s, d) => d.on ? [`every month on the ${((n) => n + (n > 10 && n < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"))(Number(d.on.slice(8)))}`]
    : d.need >= d.daysLeft && d.daysLeft <= 3
    ? [d.daysLeft === 1 ? `last day to make ${d.per} this ${d.word}` : `${d.need} more this ${d.word}, ${d.daysLeft} days left`]
    : [`keeps your ${d.per}× a ${d.word} going`],
  // Once the deadline has passed, "if late" is past tense: it's late now.
  stakes: (s, d, late = !!s.details.deadline?.passed) => isGuess(s.task, "stakes") ? null
    : d.kind === "money" ? [late ? "costing money now" : "costs money if late"]
    : d.kind === "penalty" ? [late ? "the penalty applies now" : "there's a penalty if late"]
    : d.kind === "someone" ? ["you marked it as affecting someone"]
    : null,
  priority: (s, d) => (d.tier === "focus" ? [{ name: s.task.project }, " is in Focus"] : null),
  office: (s, d) => (isGuess(s.task, "openHours") ? null : [`offices close at ${d.close}`]),
  progress: (s, d) => [d.pct >= 90 ? "almost done, finish it" : d.pct >= 45 && d.pct <= 55 ? "half done, finish it" : `${d.pct}% done, finish it`],
  // Only an area the user set is named (user test #8: a guessed "Job search"
  // on a Portfolio task); a guessed one still scores, unsaid.
  area: (s, d) => !(s.task.guessed || []).includes("area") && [{ name: LABELS.area[d.area] || d.area }, d.done ? " is behind this week" : " hasn't moved this week"],
  batch: (s, d) => [`${d.ids.length} ${{ call: "calls", admin: "admin bits", errand: "errands" }[d.type]}, done together`],
  // A quick win is a small task, not just a small share of a long window.
  // Otherwise the real window, from when the card came up (round 2,
  // 2026-10-11: "fits your 1 h 9 min" wobbled with the clock and said
  // nothing): "now · 20:35–20:50", to the task's end or the free time's.
  window: (s, d) => {
    if (d.fit === "small" && leftMinutes(s.task) <= W.QUICK_WIN_MAX)
      return [`${isGuess(s.task, "size") ? estText(s.task, leftMinutes(s.task)) : sizeWords(leftMinutes(s.task))}, quick win`];
    const to = Math.min(d.at + d.need * MIN, d.end);
    if (!(to > d.at)) return null;
    const span = `now · ${hhmm(d.at)}–${hhmm(to)}`;
    return d.fit === "piece" ? [`${span}, a piece of it`] : d.nextEvent ? [`${span}, before `, { name: d.nextEvent }] : [span];
  },
  // What you did, said as that (round 2: "keeps Inbox going" named no
  // project; the Inbox isn't one).
  momentum: (s, d) => (key(s.task.project || INBOX) === key(INBOX) ? null
    : ["you worked on ", { name: s.task.project }, d.kind === "today" ? " today" : " in the last 2 days"]),
  flow: (s, d) => ["keeps you in ", { name: d.project }, ", no switching"],
  neglect: (s, d) => [`untouched for ${d.days} days`],
  spot: (s, d) => ["you're at ", { name: d.name }],
  focus: (s, d) => (s.parts.focus > 0 ? [d.band === "peak" ? "your focus peak" : "a light hour, a light task"] : null),
  learned: (s, d) => s.parts.learned > 0 ? [`you usually do these in the ${d.bucket}`] : null,
};

// The factors worth a reason, strongest first.
export function whyFactors(s, skip = []){
  return FACTORS
    .filter((k) => !skip.includes(k) && s.whyPoints[k] >= W.WHY_MIN_POINTS && PHRASES[k](s, s.details[k]))
    .sort((a, b) => s.whyPoints[b] - s.whyPoints[a] || FACTORS.indexOf(a) - FACTORS.indexOf(b));
}

const phrasesOf = (s, factors) => factors.slice(0, W.WHY_PARTS).map((k) => PHRASES[k](s, s.details[k]));

// Pieces joined into one list: [phrase, ", ", phrase, …].
const joinPieces = (phrases) => phrases.flatMap((p, i) => (i ? [", ", ...p] : p));
export const whyText = (pieces) => pieces.map((p) => (typeof p === "string" ? p : p.name)).join("");

// The two or three strongest reasons, in order. `lead` moves a factor to
// the front (dedupe uses it); `skip` drops factors that make no sense.
export function whyPieces(s, { skip = [], order = null } = {}){
  const factors = order || whyFactors(s, skip);
  return joinPieces(phrasesOf(s, factors));
}

// Plain line, for the alternatives: "Deadline today, 5 min, quick win."
export function whyLine(s, opts){
  const t = whyText(whyPieces(s, opts));
  return t ? t[0].toUpperCase() + t.slice(1) + "." : "";
}

// The same reasons in Daisey's own voice, for the card it is proposing.
// Nothing to say → a plain opener, never an empty line under the title.
export function whySaid(s){
  const pieces = s.whyParts ?? whyPieces(s);
  return pieces.length ? ["I'd do this now: ", ...pieces, "."] : ["I'd do this one next."];
}

// The card and its alternatives never share a why line: if a task leads
// with a factor an earlier one already led with, it leads with its next
// one instead; if the whole line still matches, its order rotates until it
// doesn't. Sets s.whyParts (pieces) and s.why (plain) on each.
export function assignWhys(list){
  const leads = new Set(), lines = new Set();
  for (const s of list) {
    let order = whyFactors(s);
    if (order.length > 1 && leads.has(order[0])) {
      const fresh = order.findIndex((k) => !leads.has(k));
      if (fresh > 0) order = [order[fresh], ...order.filter((_, i) => i !== fresh)];
    }
    let text = whyText(whyPieces(s, { order }));
    for (let r = 1; text && lines.has(text) && r < order.length; r++) {
      const rot = [...order.slice(r), ...order.slice(0, r)];
      text = whyText(whyPieces(s, { order: rot }));
      if (!lines.has(text)) order = rot;
    }
    s.whyParts = whyPieces(s, { order });
    s.why = text ? whyLine(s, { order }) : "";
    if (order.length) leads.add(order[0]);
    if (text) lines.add(whyText(s.whyParts));
  }
}

// ---------- Something else ----------

// The next few by score, but no two from one area while another area scores
// within VARIETY_WITHIN of the next in line. The top pick's area counts as
// already shown.
export function somethingElse(ranked, count = W.ALTERNATIVES){
  if (!ranked.length) return [];
  const group = (s) => key(s.task.area || s.task.project);
  const used = new Set([group(ranked[0])]);
  const pool = ranked.slice(1), out = [];
  while (out.length < count && pool.length) {
    const next = pool[0];
    const choice = used.has(group(next))
      ? pool.find((s) => !used.has(group(s)) && s.score >= next.score - W.VARIETY_WITHIN) || next
      : next;
    out.push(choice);
    used.add(group(choice));
    pool.splice(pool.indexOf(choice), 1);
  }
  return out;
}

// ---------- the whole pass ----------

// pick: the card. alternatives: Something else. ranked: every offerable task
// in order. out: open tasks filtered out, with the reason. stale: tasks to
// ask "keep, shrink, or drop?" about. empty: "none" (no open tasks — invite
// a brain dump) or "nofit" (nothing fits — take the break), else null.
// pick.batch: the batch the pick belongs to, if it earned the bonus.
export function rank(tasks, input = {}){
  const m = readMoment(input);
  const offer = [], out = [];
  for (const t of tasks) {
    const reason = filterOut(t, m);
    if (reason === "done") continue;
    if (reason) out.push({ task: t, reason });
    else offer.push(t);
  }
  // Areas in play: every open task's, offerable now or not — a whole area
  // being out of reach right now doesn't make the others "even".
  const areas = [...new Set([...offer, ...out.map((o) => o.task)].map((t) => t.area).filter(Boolean))];
  const ctx = { batches: findBatches(offer, m), areas, dueWork: dueWorkOf([...offer, ...out.map((o) => o.task)], m) };
  // Background waits (Mor, 2026-10-08): behind every other offerable task,
  // unless a deadline gives it points.
  const waits = (s) => tierOf(s.task, m) === "background" && !s.parts.deadline;
  // Focus before everything else, whatever the points (Mor, 2026-11-03: a
  // Job Hunt Videos and a BOBBA pick, both Keep going, filled the plan and
  // Monster Punk and Reprise, in Focus, got nothing). Only a real deadline
  // today or passed joins Focus up front; there the points decide.
  const behind = (s) => { const dl = deadlineOf(s.task, m);
    return tierOf(s.task, m) !== "focus" && !(dl && daysUntil(dl.due, m.now) <= 0); };
  const scored = offer.map((t) => scoreTask(t, m, ctx));
  flowUnderTier(scored, m);
  const ranked = scored.sort((a, b) => waits(a) - waits(b) || behind(a) - behind(b) || compare(a, b));
  const pick = ranked[0] || null;
  const alternatives = somethingElse(ranked);
  assignWhys([...(pick ? [pick] : []), ...alternatives]);
  for (const s of ranked) if (s.why === undefined) { s.whyParts = whyPieces(s); s.why = whyLine(s); }
  if (pick) pick.batch = ctx.batches.get(pick.task.id) || null;
  return {
    moment: m,
    pick,
    alternatives,
    ranked,
    out,
    stale: out.filter((o) => o.reason === "stale").map((o) => o.task),
    empty: pick ? null : out.length ? "nofit" : "none",
  };
}

// A project block to offer instead of one task (Mor, 2026-11-21): the
// engine's own pick decides the project, so Focus and deadlines still lead.
// Only with real free time of BLOCK.minWindow+, a pick from a named project
// (not Inbox, not a routine) and BLOCK.tasks of its tasks offerable now.
// `quiet`: { project key: ms turned down }. → { project, tasks, minutes, until } | null
export function blockOffer(r, { quiet = {} } = {}){
  const m = r?.moment, t = r?.pick?.task;
  if (!m || !t || m.blockProject || !m.realWindow || m.window < W.BLOCK.minWindow) return null;
  const p = key(t.project);
  if (!p || p === key(INBOX) || t.routine) return null;
  if (Number.isFinite(quiet[p]) && m.now - quiet[p] < W.BLOCK.quietHours * 3600000) return null;
  const n = r.ranked.filter((s) => key(s.task.project) === p && !s.task.routine).length;
  if (n < W.BLOCK.tasks) return null;
  return { project: t.project, tasks: n, minutes: m.window, until: m.windowEnd ?? m.now + m.window * 60000 };
}

// Passed over (user test #15: the same Gym card three mornings running, and
// still at 13:30, nothing done): a task the engine kept on the card 2 h+
// with nothing done to it is marked for that day (task.ignoredOn, the last
// IGNORED_DAYS), and each such day costs it IGNORED_PENALTY, so something
// else gets a turn. A real deadline today still outscores it.
export const IGNORED_PENALTY = 10, IGNORED_DAYS = 3, IGNORED_AFTER_MS = 2 * 3600000;
export const ignoredDays = (task, now = Date.now()) =>
  (task.ignoredOn || []).filter((d) => { const n = daysUntil(d, now); return n <= 0 && n > -IGNORED_DAYS; }).length;
// seen: { id, at, day } — when this task came onto the card. The patch to
// write, or null: not long enough, worked on since, or already marked today.
export function passedOver(task, seen, { now = Date.now(), today = logicalDate(now) } = {}){
  if (!task || !seen || seen.id !== task.id || seen.day !== today || now - seen.at < IGNORED_AFTER_MS) return null;
  if (Math.max(task.touchedAt || 0, task.workedAt || 0) >= seen.at || (task.ignoredOn || []).includes(today)) return null;
  const recent = (task.ignoredOn || []).filter((d) => daysUntil(d, now) > -IGNORED_DAYS);
  return { ignoredOn: [...recent, today].slice(-IGNORED_DAYS) };
}

// The Now card keeps its task until you act on it (user test #6: a task run
// past its slot flipped the card to the next planned one, and Done then
// finished that). `kept`: { id, day, until } last on the card; `task`: that
// task now. Anything acting on it (Done, Later, Pending, Switch: chosen) or a
// new day, the proposal open, a meeting starting, or it no longer being
// offered lets go. Only one the plan put there (`until`, its slot's end)
// holds, even once the moment filters it (too big for the gap, booked
// later): it's being worked on. Past its slot it stays too, whatever the plan
// has next (Mor, 2026-11-12: finished it, came back after the time, the card
// had moved on silently): the card asks "Still on it?" instead (now.js stillAsk).
export function keepsCard(kept, task, { nextId = null, today, chosen = null, proposing = false, meeting = false, skipped = false, ranked = false, switchable = false, cantNow = false, now = Date.now() } = {}){
  if (!kept || !task || task.id !== kept.id || nextId === kept.id) return false;
  // Can't be done here or now: another place, the office shut, not evening
  // yet (Mor, 2026-10-12: set to Home on the train, the card held it until a
  // refresh).
  if (chosen || proposing || meeting || skipped || cantNow || kept.day !== today) return false;
  if (task.status !== "ready" || task.onHold || notYet(task, now)) return false;
  return !!kept.until && (ranked || switchable);
}

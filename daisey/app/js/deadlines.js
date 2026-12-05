// Close deadlines (Mor, 2026-12-05: "daisey isn't good at letting me know
// about close deadlines"). Before this, a near deadline only moved the Now
// card's ranking, and the morning brief named today's and tomorrow's: one
// three days out with a day's work in it said nothing until too late.
// PURE, shared by the Now screen (the strip over the card, now.js) and the
// server (notify.js "deadline"), so the two can't disagree.
//
// closeDeadlines: open tasks with a deadline of their own that is either
//   - SOON: today (its time not yet passed) through SOON_DAYS days out, or
//   - TIGHT: the work left needs DEADLINE_LEAD_PER_DAY minutes a day or more
//     to make it (the engine's own lead rate), however far off.
// LATE: passed (Mor, 2026-12-05: every state has to show). First on the list.
// Project dates aren't either: Projects shows its own pressure read.
import { daysUntil, dueAt } from "./engine.js";
import { leftMinutes, durText } from "./model.js";
import { DEADLINE_LEAD_PER_DAY } from "./weights.js";
import { freeMinutes } from "./brief.js";

export const SOON_DAYS = 3;

const open = (t) => t.status === "ready" || t.status === "waiting";

export function closeDeadlines(tasks = [], now = Date.now()){
  const out = [];
  for (const t of tasks) {
    if (!open(t) || t.dateKind !== "deadline" || !t.due) continue;
    const days = daysUntil(t.due, now);
    const late = days < 0 || (days === 0 && !!t.dueTime && now >= dueAt(t));
    const left = leftMinutes(t);
    const tight = !late && days >= 1 && left / days >= DEADLINE_LEAD_PER_DAY;
    if (late || days <= SOON_DAYS || tight) out.push({ task: t, days, late, left, tight, perDay: days >= 1 ? Math.ceil(left / days) : left });
  }
  return out.sort((a, b) => b.late - a.late || a.days - b.days || b.left - a.left);
}

// "today 17:00", "tomorrow", "Fri", "12 Dec".
export function whenWords(d, locale){
  const t = d.task;
  if (d.days === -1) return "yesterday";
  if (d.days === 0) return t.dueTime ? `today ${t.dueTime}` : "today";
  if (d.days === 1) return t.dueTime ? `tomorrow ${t.dueTime}` : "tomorrow";
  return new Date(`${t.due}T12:00`).toLocaleDateString(locale, d.days <= 6 && d.days > -7 ? { weekday: "short" } : { day: "numeric", month: "short" });
}

// One line for the heads-up notification: "Mix stems: due Fri, 6 h left (2 h a day)".
export const headsUpLine = (d, locale) =>
  `${d.task.title}: due ${whenWords(d, locale)}, ${durText(d.left)} left${d.days >= 1 ? ` (${durText(d.perDay)} a day)` : ""}`;

// Option D (Mor, 2026-12-05, design canvas "Daisey — close deadlines"): each
// deadline's work left against the real free time before it. free: calendar
// free minutes inside the day hours from now to the deadline (the agenda
// covers 8 days; past it, a whole day's hours count as free). need: this
// task's work plus every earlier deadline's on the list, since those eat the
// same hours first. ratio need/free: 1+ won't fit, .75+ tight. Also tight
// when it needs 2 h+ a day (d.tight): nobody works every free waking hour,
// and the push (notify.js) uses that rule, so the two agree.
export const TIGHT_RATIO = 0.75;
export function withRoom(list, events = [], hours = { start: 480, end: 1320 }, now = Date.now()){
  const midnight = (i) => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i); return d.getTime(); };
  const reach = midnight(8);
  let need = 0;
  return list.map((d) => {
    if (d.late) return { ...d, free: 0, need: d.left, ratio: Infinity, state: "late" };
    const until = dueAt(d.task);
    let free = 0;
    for (let i = 0; i <= d.days; i++) {
      const a = Math.max(now, midnight(i) + hours.start * 60000), b = Math.min(until, midnight(i) + hours.end * 60000);
      if (b > a) free += a >= reach ? Math.floor((b - a) / 60000) : freeMinutes(events, a, b);
    }
    need += d.left;
    const ratio = free > 0 ? need / free : Infinity;
    const state = ratio >= 1 ? "over" : ratio >= TIGHT_RATIO || d.tight ? "tight" : d.days === 0 ? "today" : "fine";
    return { ...d, free, need, ratio, state };
  });
}

export const roomWords = (r) =>
  r.state === "over" ? (r.free > 0 ? "won't fit, needs a decision" : "no free time left before it")
  : r.state === "tight" ? (r.days === 0 ? "tight, start now" : "tight, start today")
  : r.state === "today" ? "easy, just don't miss it" : "fine";

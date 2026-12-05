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
// Passed deadlines aren't here: the overdue sweep (triage.js) has them.
// Project dates aren't either: Projects shows its own pressure read.
import { daysUntil, dueAt } from "./engine.js";
import { leftMinutes, durText } from "./model.js";
import { DEADLINE_LEAD_PER_DAY } from "./weights.js";

export const SOON_DAYS = 3;

const open = (t) => t.status === "ready" || t.status === "waiting";

export function closeDeadlines(tasks = [], now = Date.now()){
  const out = [];
  for (const t of tasks) {
    if (!open(t) || t.dateKind !== "deadline" || !t.due) continue;
    const days = daysUntil(t.due, now);
    if (days < 0 || (days === 0 && t.dueTime && now >= dueAt(t))) continue;
    const left = leftMinutes(t);
    const tight = days >= 1 && left / days >= DEADLINE_LEAD_PER_DAY;
    if (days <= SOON_DAYS || tight) out.push({ task: t, days, left, tight, perDay: days >= 1 ? Math.ceil(left / days) : left });
  }
  return out.sort((a, b) => a.days - b.days || b.left - a.left);
}

// "today 17:00", "tomorrow", "Fri", "12 Dec".
export function whenWords(d, locale){
  const t = d.task;
  if (d.days === 0) return t.dueTime ? `today ${t.dueTime}` : "today";
  if (d.days === 1) return t.dueTime ? `tomorrow ${t.dueTime}` : "tomorrow";
  return new Date(`${t.due}T12:00`).toLocaleDateString(locale, d.days <= 6 ? { weekday: "short" } : { day: "numeric", month: "short" });
}

// One line for the heads-up notification: "Mix stems: due Fri, 6 h left (2 h a day)".
export const headsUpLine = (d, locale) =>
  `${d.task.title}: due ${whenWords(d, locale)}, ${durText(d.left)} left${d.days >= 1 ? ` (${durText(d.perDay)} a day)` : ""}`;

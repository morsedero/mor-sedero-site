// Close deadlines (2026-12-05): the Now strip's list and the "deadline"
// heads-up notification. Run: node --test "daisey/test/v1/*.test.mjs"
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
process.env.TZ = "Asia/Jerusalem";
const D = await import("../../app/js/deadlines.js");
const N = require("../../functions/_daisey-lib/notify.js");

const TZ = "Asia/Jerusalem";
const at = (h, m = 0, day = 6) => Date.UTC(2026, 9, day, h - 3, m); // Israel wall clock, Tue 6 Oct
const t = (o) => ({ id: String(Math.random()), title: "Task", status: "ready", dateKind: "deadline", size: 30, spentMinutes: 0, ...o });
const rec = (o = {}) => ({ tz: TZ, dayStart: 480, dayEnd: 1320, subs: [{}], tasks: [], notify: { miss: false }, ...o });

test("closeDeadlines: soon or tight, open only, nearest first", () => {
  const now = at(10);
  const list = D.closeDeadlines([
    t({ id: "fri", title: "Fri small", due: "2026-10-09" }), // 3 days: soon
    t({ id: "far", title: "Far small", due: "2026-10-20" }), // 14 days, 30 min: neither
    t({ id: "big", title: "Big far", due: "2026-10-12", size: 900 }), // 6 days, 15 h: 150 min/day, tight
    t({ id: "today", title: "Today", due: "2026-10-06" }),
    t({ id: "gone", title: "Passed", due: "2026-10-05" }), // late: first
    t({ id: "done", status: "done", due: "2026-10-07" }),
    t({ id: "nodl", due: "2026-10-07", dateKind: null }),
    t({ id: "timed", due: "2026-10-06", dueTime: "09:00" }), // its time passed today: late
    t({ id: "wait", status: "waiting", due: "2026-10-07" }),
  ], now);
  assert.deepEqual(list.map((d) => d.task.id), ["gone", "timed", "today", "wait", "fri", "big"]);
  assert.equal(list[0].late, true); assert.equal(list[1].late, true); assert.equal(list[2].late, false);
  assert.equal(D.whenWords(list[0]), "yesterday");
  const big = list.find((d) => d.task.id === "big");
  assert.equal(big.tight, true); assert.equal(big.days, 6); assert.equal(big.perDay, 150);
  assert.equal(list.find((d) => d.task.id === "fri").tight, false);
  assert.equal(D.whenWords(list[1]), "today 09:00");
  assert.equal(D.whenWords(list[2]), "today");
  assert.equal(D.whenWords(list[3]), "tomorrow");
  assert.equal(D.withRoom([list[0]], [], undefined, now)[0].state, "late");
});

test("decide: deadline heads-up after the brief, once a day, tight ones only", () => {
  const tasks = [t({ id: "mix", title: "Mix stems", due: "2026-10-09", size: 480 }), t({ title: "Easy", due: "2026-10-08" })];
  const brief = N.decide(rec({ tasks }), [], at(8, 5));
  assert.deepEqual(brief.out.map((m) => m.type), ["brief"]); // not in the same run
  const d = N.decide(rec({ tasks, sentOn: "2026-10-06" }), [], at(8, 10));
  assert.deepEqual(d.out.map((m) => m.type), ["deadline"]);
  assert.equal(d.out[0].title, "Deadline getting close");
  assert.match(d.out[0].body, /^Mix stems: due \w+, 8 h left \(2 h 40 min a day\)\.$/);
  assert.equal(d.out[0].taskId, "mix");
  assert.equal(d.patch.deadlineOn, "2026-10-06");
  assert.equal(N.decide(rec({ tasks, sentOn: "2026-10-06", deadlineOn: "2026-10-06" }), [], at(9)).out.length, 0); // once a day
  assert.equal(N.decide(rec({ tasks, sentOn: "2026-10-06", notify: { miss: false, deadline: false } }), [], at(9)).out.length, 0); // switched off
  // Nothing tight: no notification, but the day is marked so it isn't re-checked every run.
  const calm = N.decide(rec({ tasks: [tasks[1]], sentOn: "2026-10-06" }), [], at(8, 10));
  assert.equal(calm.out.length, 0); assert.equal(calm.patch.deadlineOn, "2026-10-06");
});

test("withRoom: work left against free calendar time, earlier deadlines first", () => {
  const now = at(10); // Tue 10:00, day 08:00–22:00
  const hours = { start: 480, end: 1320 };
  const list = D.closeDeadlines([
    t({ id: "inv", title: "Invoice", due: "2026-10-06", dueTime: "17:00", size: 15 }),
    t({ id: "mix", title: "Mix", due: "2026-10-07", size: 600 }),
  ], now);
  const busy = (d, h1, h2) => ({ start: new Date(Date.UTC(2026, 9, d, h1 - 3)).toISOString(), end: new Date(Date.UTC(2026, 9, d, h2 - 3)).toISOString(), busy: true });
  const r = D.withRoom(list, [busy(6, 12, 16), busy(7, 8, 18)], hours, now);
  assert.equal(r[0].free, 180); // 10–12 and 16–17
  assert.equal(r[0].state, "today");
  assert.equal(r[1].free, 480 + 240); // today 10–12 and 16–22, tomorrow 18–22
  assert.equal(r[1].need, 615); // the invoice's 15 min comes first
  assert.equal(r[1].state, "tight");
  assert.equal(D.roomWords(r[1]), "tight, start today");
  const over = D.withRoom(list, [busy(6, 10, 22), busy(7, 8, 22)], hours, now);
  assert.equal(over[1].state, "over");
});

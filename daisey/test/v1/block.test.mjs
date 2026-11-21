// Project blocks (Mor, 2026-11-21): free time offered to a project instead
// of one task, and inside a block only that project's tasks of its mode.
// Run: node --test "daisey/test/v1/*.test.mjs"
import test from "node:test";
import assert from "node:assert/strict";
import * as E from "../../app/js/engine.js";
import * as W from "../../app/js/weights.js";

const at = (d, h = 10, m = 0) => new Date(2026, 9, d, h, m).getTime(); // Oct 2026; the 5th is a Monday
const NOW = at(5);
let seq = 0;
const task = (o = {}) => ({
  id: `b${++seq}`, project: "Monster Punk", title: "Task", size: 30, area: "work", type: "deep", where: "anywhere",
  openHours: "anytime", stakes: "low", due: null, dueTime: null, dateKind: null, status: "ready", canSplit: false,
  createdAt: NOW, touchedAt: NOW, skipsSinceStart: 0, spentMinutes: 0, ...o,
});
const free = (min, extra = {}) => ({ now: NOW, window: min, windowEnd: NOW + min * 60000, ...extra });

test("fitsMode: admin is the admin type; deep is deep type or long; none takes all", () => {
  assert.equal(E.fitsMode(task({ type: "admin", size: 15 }), "admin"), true);
  assert.equal(E.fitsMode(task({ type: "deep", size: 15 }), "admin"), false);
  assert.equal(E.fitsMode(task({ type: "deep", size: 15 }), "deep"), true);
  assert.equal(E.fitsMode(task({ type: "call", size: W.BLOCK.deepMin }), "deep"), true);
  assert.equal(E.fitsMode(task({ type: "admin", size: 15 }), "deep"), false);
  assert.equal(E.fitsMode(task({ type: "errand" }), null), true);
});

test("offer: 45+ min free and 2+ fitting tasks in the pick's project", () => {
  const ts = [task(), task({ size: 15 }), task({ project: "Other" })];
  const o = E.blockOffer(E.rank(ts, free(90)));
  assert.ok(o);
  assert.equal(o.project, "Monster Punk");
  assert.equal(o.tasks, 2);
  assert.equal(o.minutes, 90);
  assert.equal(o.until, NOW + 90 * 60000);
});

test("no offer: short gap, one task, Inbox, stand-in window, or turned down lately", () => {
  const two = [task(), task({ size: 15 })];
  assert.equal(E.blockOffer(E.rank(two, free(W.BLOCK.minWindow - 5))), null);
  assert.equal(E.blockOffer(E.rank([task()], free(90))), null);
  assert.equal(E.blockOffer(E.rank(two.map((t) => ({ ...t, project: "Inbox" })), free(90))), null);
  assert.equal(E.blockOffer(E.rank(two, { now: NOW, window: 90, realWindow: false })), null);
  assert.equal(E.blockOffer(E.rank(two, free(90)), { quiet: { "monster punk": NOW - 3600000 } }), null);
  assert.ok(E.blockOffer(E.rank(two, free(90)), { quiet: { "monster punk": NOW - (W.BLOCK.quietHours + 1) * 3600000 } }));
});

test("no offer inside a block", () => {
  const two = [task(), task({ size: 15 })];
  assert.equal(E.blockOffer(E.rank(two, free(90, { blockProject: "Monster Punk" }))), null);
});

test("in a block: other projects are out (block), off-mode tasks are out (mode)", () => {
  const admin = task({ type: "admin", size: 15 }), deep = task({ type: "deep", size: 60 }), other = task({ project: "Other", type: "admin" });
  const r = E.rank([admin, deep, other], free(90, { blockProject: "Monster Punk", blockMode: "admin" }));
  assert.deepEqual(r.ranked.map((s) => s.task.id), [admin.id]);
  const why = Object.fromEntries(r.out.map((o) => [o.task.id, o.reason]));
  assert.equal(why[deep.id], "mode");
  assert.equal(why[other.id], "block");
});

test("Daisey picks (no mode): every task of the block's project", () => {
  const a = task({ type: "admin", size: 15 }), d = task({ size: 60 });
  const r = E.rank([a, d, task({ project: "Other" })], free(90, { blockProject: "Monster Punk", blockMode: null }));
  assert.equal(r.ranked.length, 2);
});

test("a mode without a block means nothing", () => {
  assert.equal(E.readMoment({ blockMode: "deep" }).blockMode, null);
  assert.equal(E.readMoment({ blockProject: "X", blockMode: "nope" }).blockMode, null);
});

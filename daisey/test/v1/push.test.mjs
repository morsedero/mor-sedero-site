// The morning brief (2026-10-06): Web Push encryption against RFC 8291's
// own example, the VAPID signature, and the brief's sums in the user's zone.
// Run: node --test "daisey/test/v1/*.test.mjs"
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const P = require("../../functions/_daisey-lib/webpush.js");
process.env.TZ = "Asia/Jerusalem"; // the engine reads local time, as on the server
const B = await import("../../app/js/brief.js");
const N = require("../../functions/_daisey-lib/notify.js");
// Every kind, even the ones Mor turned off for now (notify.js FORCED_OFF): their code stays, so it stays tested.
const decideAll = (rec, events, now) => N.decide(rec, events, now, { forcedOff: {} });

test("encrypt: RFC 8291 Appendix A, byte for byte", () => {
  const out = P.encrypt("When I grow up, I want to be a watermelon",
    { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" },
    { as: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", salt: Buffer.from("DGv6ra1nlYgDCS1FRnbzlw", "base64url") });
  assert.equal(out.toString("base64url"),
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});

test("vapidHeader: an ES256 JWT for the push service's origin that the public key verifies", () => {
  const ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys();
  const keys = { publicKey: ecdh.getPublicKey().toString("base64url"), privateKey: ecdh.getPrivateKey().toString("base64url") };
  const h = P.vapidHeader("https://fcm.googleapis.com/fcm/send/abc", keys, Date.UTC(2026, 9, 6));
  const [, jwt, k] = h.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(k, keys.publicKey);
  const [head, claims, sig] = jwt.split(".");
  const c = JSON.parse(Buffer.from(claims, "base64url"));
  assert.equal(c.aud, "https://fcm.googleapis.com");
  assert.equal(c.exp, Date.UTC(2026, 9, 6) / 1000 + 12 * 3600);
  const pub = Buffer.from(keys.publicKey, "base64url");
  const key = crypto.createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33).toString("base64url") } });
  assert.ok(crypto.verify("sha256", Buffer.from(`${head}.${claims}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url")));
});

// Tue 6 Oct 2026, 08:05 in Israel (UTC+3) = 05:05 UTC.
const TZ = "Asia/Jerusalem";
const NOW = Date.UTC(2026, 9, 6, 5, 5);
const il = (h, m = 0) => new Date(Date.UTC(2026, 9, 6, h - 3, m)).toISOString();
const t = (o) => ({ id: String(Math.random()), title: "Task", status: "ready", due: "2026-10-06", dateKind: "target", size: 30, spentMinutes: 0, ...o });

test("brief: the wall clock in the user's zone, not the server's", () => {
  assert.deepEqual(B.localParts(NOW, TZ), { date: "2026-10-06", minutes: 8 * 60 + 5 });
  assert.equal(B.zoned("2026-10-06", 8 * 60, TZ), Date.UTC(2026, 9, 6, 5, 0));
  // Winter time (UTC+2) after 25 Oct.
  assert.equal(B.zoned("2026-11-01", 8 * 60, TZ), Date.UTC(2026, 10, 1, 6, 0));
});

test("brief: free time, open and fit, deadlines, first event", () => {
  const events = [
    { title: "Teaching", start: il(10), end: il(14), busy: true },
    { title: "Holiday", start: "2026-10-06", end: "2026-10-07", allDay: true, busy: false },
  ];
  const tasks = [
    t({ title: "Pay arnona", dateKind: "deadline", size: 15 }),
    t({ title: "Grant report", dateKind: "deadline", due: "2026-10-04", size: 60 }),
    t({ title: "Mix review", size: 600 }), // too big to fit
    t({ title: "Lesson prep", due: "2026-10-09" }), // later: not open today
    t({ title: "Old wish", due: "2026-10-01", size: 15 }), // passed target rolls to today
    t({ title: "Not yet", notBefore: "2026-10-07" }),
    t({ title: "Pending", status: "waiting" }),
  ];
  const b = B.brief({ tasks, events, now: NOW, tz: TZ, dayStart: 480, dayEnd: 1320 });
  // 08:05–10:00 (115) + 14:00–22:00 (480) = 595 min.
  // No plan saved: Daisey's own proposal, as the card would show it.
  assert.equal(b.body, "9 h 55 min free today. 4 open today. Plan ready: 4 tasks, 2 h, starting with Grant report at 08:05. Open Daisey to approve it. Deadline passed: Grant report. Deadline today: Pay arnona. First event: Teaching at 10:00.");
  // Dismissed today: no plan to tell, so the old sum.
  const d = B.brief({ tasks, events, now: NOW, tz: TZ, dayStart: 480, dayEnd: 1320, dayplan: { date: "2026-10-06", status: "dismissed", items: [] } });
  assert.match(d.body, /4 open, about 3 fit\./);
  assert.doesNotMatch(d.body, /Plan/);
});

test("brief: reads the saved plan — proposed, approved, done", () => {
  const events = [{ title: "Teaching", start: il(10), end: il(14), busy: true }];
  const a = t({ id: "a", title: "Mix", size: 90 }), b2 = t({ id: "b", title: "Call Dana", size: 15 }), c = t({ id: "c", title: "Invoice", size: 30 });
  const items = [{ taskId: "b", minutes: 15 }, { taskId: "a", minutes: 90 }, { taskId: "c", minutes: 30 }];
  const run = (dayplan, tasks = [a, b2, c]) => B.brief({ tasks, events, now: NOW, tz: TZ, dayStart: 480, dayEnd: 1320, dayplan }).body;
  // Proposed (saved, not approved): its own items and order, not a fresh pick.
  assert.match(run({ date: "2026-10-06", status: "proposed", items }), /Plan ready: 3 tasks, 2 h 15 min, starting with Call Dana at 08:05\. Open Daisey to approve it\./);
  // Approved, one done: progress and the next one on the clock.
  const done = { ...b2, status: "done" };
  assert.match(run({ date: "2026-10-06", status: "approved", items }, [a, done, c]), /Plan: 1 of 3 done\. Next: Mix at 08:05\./);
  // A day too full for the plan says what no longer fits.
  const big = [{ taskId: "a", minutes: 500 }, { taskId: "c", minutes: 30 }];
  assert.match(run({ date: "2026-10-06", status: "approved", items: big }, [{ ...a, size: 500 }, b2, c]), /Next: Mix\. 1 no longer fits today\./);
  // All done.
  assert.match(run({ date: "2026-10-06", status: "approved", items }, [{ ...a, status: "done" }, done, { ...c, status: "done" }]), /Plan done: 3 of 3\./);
  // Yesterday's plan doesn't count.
  assert.doesNotMatch(run({ date: "2026-10-05", status: "approved", items }), /Plan: /);
});

test("brief: no calendar claims no free time; an empty day says so", () => {
  assert.equal(B.brief({ tasks: [t({})], events: null, now: NOW, tz: TZ }).body, "1 open today.");
  assert.equal(B.brief({ tasks: [], events: [], now: NOW, tz: TZ, dayStart: 480, dayEnd: 1320 }).body, "13 h 55 min free today. Nothing due today.");
});

test("brief: tomorrow's deadline not started, and Needs you's count", () => {
  const tasks = [t({ title: "Send stems", dateKind: "deadline", due: "2026-10-07" }),
    t({ title: "Begun", dateKind: "deadline", due: "2026-10-07", starts: 1 })];
  const b = B.brief({ tasks, events: null, now: NOW, tz: TZ, needs: 2 });
  assert.equal(b.body, "Nothing due today. Deadline tomorrow, not started: Send stems. 2 things need you.");
});

// ---------- notify.decide: what goes, when ----------
const at = (h, m = 0) => Date.UTC(2026, 9, 6, h - 3, m); // Israel wall clock, 6 Oct
const rec = (o = {}) => ({ tz: TZ, dayStart: 480, dayEnd: 1320, subs: [{}], tasks: [], notify: { miss: false }, ...o }); // miss.test.mjs covers "miss"
const types = (out) => out.map((m) => m.type);

test("decide: brief once, at day start, never inside an event or at night", () => {
  const teach = { id: "e1", title: "Teaching", start: il(8), end: il(10), busy: true };
  assert.deepEqual(types(decideAll(rec(), [], at(7, 55)).out), []); // before the day
  assert.deepEqual(types(decideAll(rec(), [teach], at(8, 5)).out), []); // in an event: wait
  const d = decideAll(rec(), [teach], at(10, 5));
  assert.ok(types(d.out).includes("brief"));
  assert.equal(d.patch.sentOn, "2026-10-06");
  assert.ok(!types(decideAll(rec({ sentOn: "2026-10-06" }), [], at(10, 10)).out).includes("brief"));
  assert.deepEqual(types(decideAll(rec({ notify: { brief: false } }), [], at(8, 5)).out), []); // switched off
});

test("decide: gap after an event names the Now card's pick, once", () => {
  const evs = [{ id: "e1", title: "Teaching", start: il(9), end: il(11), busy: true }, { id: "e2", title: "Rehearsal", start: il(12, 30), end: il(14), busy: true }];
  const r = rec({ sentOn: "2026-10-06", tasks: [t({ title: "Send invoice to Uri", size: 15, type: "admin", due: "2026-10-06", dateKind: "deadline" })] });
  const d = decideAll(r, evs, at(11, 5));
  assert.deepEqual(types(d.out), ["gap"]);
  assert.match(d.out[0].body, /^1 h 15 min free\. Next: Send invoice to Uri\./); // 85 min less the 10-minute buffer
  assert.equal(d.out[0].title, "After Teaching"); // the calendar says it ended, not you
  assert.equal(d.out[0].taskId, r.tasks[0].id); // "Start task" on the notification
  assert.equal(d.out[0].ttl, 30 * 60);
  assert.equal(decideAll({ ...r, gapFor: d.patch.gapFor }, evs, at(11, 10)).out.length, 0); // not twice
  assert.equal(decideAll(r, evs, at(11, 20)).out.length, 0); // ended too long ago
  assert.equal(decideAll(r, [evs[0], { ...evs[1], start: il(11, 20) }], at(11, 5)).out.length, 0); // under 30 min free
});

test("decide: booked slot starting, once; wrap in the day's last hour", () => {
  const task = t({ id: "mix", title: "Mix review", due: null });
  const slot = { id: "s1", title: "Mix review", start: il(14), end: il(15, 30), busy: true, taskId: "mix" };
  const r = rec({ sentOn: "2026-10-06", tasks: [task] });
  assert.equal(decideAll(r, [slot], at(13, 50)).out.length, 0); // too early
  const d = decideAll(r, [slot], at(14, 1));
  assert.deepEqual(types(d.out), ["booked"]);
  assert.equal(d.out[0].body, "Mix review, booked 14:00–15:30.");
  assert.equal(d.out[0].taskId, "mix");
  assert.equal(decideAll({ ...r, bookedSent: d.patch.bookedSent }, [slot], at(14, 5)).out.length, 0);

  const day = rec({ sentOn: "2026-10-06", tasks: [t({ title: "Pay arnona", dateKind: "deadline" }), t({ status: "done", doneAt: at(12) }), t({ status: "done", doneAt: at(9) })] });
  assert.equal(decideAll(day, [], at(20, 55)).out.length, 0);
  const w = decideAll(day, [], at(21, 5));
  assert.deepEqual(types(w.out), ["wrap"]);
  assert.equal(w.out[0].body, "Done today: 2. Still open for today: 1, deadline: Pay arnona. Tap to sort them.");
  assert.equal(w.out[0].url, "./?open=wrap");
  assert.equal(decideAll({ ...day, wrapOn: "2026-10-06" }, [], at(21, 10)).out.length, 0);
});

test("decide: meeting reminder at its lead, once, before the day too; never a task's own slot", () => {
  const r = rec({ sentOn: "2026-10-06" });
  const ev = { id: "m1", title: "Producer call", start: il(14), end: il(15), busy: true };
  assert.equal(decideAll(r, [ev], at(13, 45)).out.length, 0); // 15 min early, lead is 10
  const d = decideAll(r, [ev], at(13, 52));
  assert.deepEqual(types(d.out), ["meeting"]);
  assert.equal(d.out[0].title, "Producer call");
  assert.equal(d.out[0].body, "Starts at 14:00, in 8 min.");
  assert.equal(decideAll({ ...r, meetingSent: d.patch.meetingSent }, [ev], at(13, 57)).out.length, 0); // not twice
  assert.deepEqual(types(decideAll({ ...r, meetingLead: 30 }, [ev], at(13, 35)).out), ["meeting"]); // menu lead
  assert.equal(decideAll({ ...r, notify: { meeting: false } }, [ev], at(13, 52)).out.length, 0); // switched off
  // 08:00 meeting, day starts 08:00: the reminder still comes at 07:52 — and nothing else does.
  const early = { id: "m2", title: "Standup", start: il(8), end: il(8, 30), busy: true };
  assert.deepEqual(types(decideAll(rec(), [early], at(7, 52)).out), ["meeting"]);
  assert.equal(decideAll(rec(), [early], at(7, 40)).out.length, 0);
  // Free, all-day, and a task's own slot (booked handles those): no reminder.
  assert.equal(decideAll(r, [{ ...ev, busy: false }], at(13, 52)).out.length, 0);
  assert.equal(decideAll(r, [{ ...ev, allDay: true }], at(13, 52)).out.length, 0);
  const slot = { id: "s1", title: "Mix review", start: il(14), end: il(15), busy: true };
  assert.equal(decideAll(rec({ sentOn: "2026-10-06", tasks: [t({ id: "mix", title: "Mix review" })] }), [slot], at(13, 52)).out.length, 0);
  // A meeting is a commitment: its reminder comes.
  const run = rec({ sentOn: "2026-10-06", tasks: [t({ id: "w" })] });
  assert.ok(types(decideAll(run, [ev], at(13, 52)).out).includes("meeting"));
});

// ---------- waiting on people (2026-10-06) ----------
const Nu = await import("../../app/js/nudge.js");
test("nudge: the name, the language, the WhatsApp link", () => {
  assert.equal(Nu.personOf("Yuval sends the stems"), "Yuval");
  assert.equal(Nu.personOf("יובל שולח את הסטמס"), "יובל");
  assert.equal(Nu.personOf("the bank"), null);
  assert.ok(Nu.names("Coffee with Yuval", "Yuval") && Nu.names("פגישה עם יובל", "יובל") && Nu.names("שיחה ליובל", "יובל"));
  assert.ok(!Nu.names("Yuvalim party", "Yuval"));
  assert.equal(Nu.nudgeText({ title: "Pre-attack cue", waitingOn: "Yuval" }), 'Hi Yuval, just checking in about "Pre-attack cue". Any news?');
  assert.equal(Nu.nudgeText({ title: "הסטמס", waitingOn: "יובל" }), 'היי יובל, רציתי לבדוק לגבי "הסטמס". יש עדכון?');
  assert.equal(Nu.waLink("a b"), "https://wa.me/?text=a%20b");
});

test("decide: people — before a meeting with someone you wait on, once; gap leaves the buffer", () => {
  const r = rec({ sentOn: "2026-10-06", tasks: [t({ id: "c", title: "Pre-attack cue", status: "waiting", waitingOn: "Yuval sends it" })] });
  const ev = { id: "m1", title: "Coffee with Yuval", start: il(14), end: il(15), busy: true };
  assert.equal(decideAll(r, [ev], at(13, 0)).out.length, 0); // an hour early
  const d = decideAll(r, [ev], at(13, 30));
  assert.deepEqual(types(d.out), ["people"]);
  assert.equal(d.out[0].body, "You're waiting on Yuval for: Pre-attack cue.");
  assert.equal(decideAll({ ...r, peopleSent: d.patch.peopleSent }, [ev], at(13, 40)).out.length, 0);
  // Gap: 11:05 → 12:30 is 85 min, less the 10-minute buffer.
  const evs = [{ id: "e1", title: "Teaching", start: il(9), end: il(11), busy: true }, { id: "e2", title: "Rehearsal", start: il(12, 30), end: il(14), busy: true }];
  const g = decideAll(rec({ sentOn: "2026-10-06", tasks: [t({ title: "Send invoice", size: 15 })] }), evs, at(11, 5));
  assert.match(g.out[0].body, /^1 h 15 min free\./);
});

test("decide: the approved plan's next task, its time come with nothing started, is asked once", () => {
  const a = t({ id: "a", title: "Write intro", touchedAt: at(9, 2) });
  const r = (o = {}) => rec({ sentOn: "2026-10-06", tasks: [a, t({ id: "b" })], dayplan: { date: "2026-10-06", status: "approved", items: [{ taskId: "a", minutes: 30 }, { taskId: "b", minutes: 30 }] }, ...o });
  assert.deepEqual(types(decideAll(r(), [], at(9, 3)).out), []); // not yet: 09:05
  const d = decideAll(r(), [], at(9, 6));
  const m = d.out.find((x) => x.title === "Time for Write intro");
  assert.ok(m && m.taskId === "a" && /09:05/.test(m.body));
  assert.equal(decideAll(r({ planSent: d.patch.planSent }), [], at(9, 8)).out.filter((x) => x.taskId === "a").length, 0); // once
  assert.equal(decideAll(r({ notify: { miss: false, booked: false } }), [], at(9, 6)).out.length, 0); // "Task starts" off
});

test("decide: the kinds Mor turned off (2026-11-20) stay off, whatever the settings say", () => {
  assert.deepEqual(Object.keys(N.FORCED_OFF).sort(), ["gap", "miss", "people", "wrap"]);
  const evs = [{ id: "e1", title: "Teaching", start: il(9), end: il(11), busy: true }];
  const r = rec({ sentOn: "2026-10-06", notify: { gap: true, wrap: true, people: true, miss: true },
    tasks: [t({ title: "Send invoice to Uri", size: 15, type: "admin" })] });
  assert.deepEqual(N.decide(r, evs, at(11, 5)).out, []); // gap would go here
  assert.deepEqual(N.decide(r, [], at(21, 30)).out, []); // and the wrap here
});

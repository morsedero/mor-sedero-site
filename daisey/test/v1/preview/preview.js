#!/usr/bin/env node
/* Screenshots the v1 app (daisey/app/) with no Firebase: config.js,
   firebase.js and store.js are swapped for fakes, tasks come from a scenario
   below. Everything else is the real app code.

     node daisey/test/v1/preview/preview.js [scenario] [--wide] [--tasks] [--cal spec] [--tasks-dump] [--run "title:minutes"] [--out dir] [--click "sel" ...]

   Writes <out>/<scenario>[-tasks][-wide].png and prints the path. Needs
   playwright from daisey/test/ (npm install there once). */
const fs = require("fs");
const path = require("path");
const pw = require(path.join(__dirname, "..", "..", "node_modules", "playwright"));

const APP = process.env.DAISEY_APP || path.join(__dirname, "..", "..", "..", "app"); // DAISEY_APP: another checkout of daisey/app, to compare
const ORIGIN = "http://daisey.preview";
const day = (n) => { const d = new Date(Date.now() + n * 864e5); return d.toLocaleDateString("en-CA"); };
const ago = (days) => ({ touchedAt: Date.now() - days * 864e5 });

// Last touched this many minutes ago (miss.js counts from it). Run inside the day hours.
const missTasks = (ago) => [
  { title: "Mix review for Reprise", project: "Reprise", size: 60, due: day(0), over: { touchedAt: Date.now() - ago * 60000 } },
  { title: "Send invoice to Uri", project: "Admin", size: 15, due: day(0), over: { touchedAt: Date.now() - ago * 60000 } },
];
const SCENARIOS = {
  // Job Hunt (jobs-sync.js, spec "Daisey — Now Engine Spec v1"): a review job
  // with a Hebrew company and gaps (Build first), a ready one with an email
  // apply link and a Hebrew note, a pending one; a stage change Drive missed
  // (the retry badge). post: "fail" keeps it missed.
  jobs: { tasks: [], projects: ["Job Hunt"], dayplan: { date: day(0), status: "dismissed", items: [] }, jobs: { post: "fail", cards: [
    { id: "j1", stage: "ready", company: "Red Thread Games", title: "Technical Sound Designer", fit: 9, why: "UE5 MetaSounds + composing",
      cv: "https://docs.google.com/document/d/cv1/edit", cover_letter: "https://docs.google.com/document/d/cl1/edit", link: "https://redthread.example/sd",
      apply_link: "mailto:jobs@redthread.example", apply_note: "לשלוח קו״ח ותיק עבודות במייל, עד 10MB", effort_min: 30 },
    { id: "j2", stage: "review", company: "סאונד בע״מ", title: "מעצב סאונד", fit: 7, gaps: ["Wwise", "מיקס לטריילר"], cv: "https://docs.google.com/document/d/cv2/edit", effort_min: 20 },
    { id: "j3", stage: "pending", company: "Softgames", stage_at: "2026-10-10T09:00:00Z" },
  ], status: { queue: { j9: [{ event: "done", from: "review", at: "2026-10-24T08:00:00Z", failed: true }] }, dismissed: [] } } },
  // A full day to plan (--cal day --at 08:30 --click "#planChip"): the proposed schedule
  // with several projects, a deadline, quick admin and a long deep task.
  planday: { projects: ["Reprise", "Monster Punk", "Admin", "Teaching"], dayplan: null, tasks: [
    { title: "Mix review for Reprise", project: "Reprise", size: 90, type: "deep", due: day(2) },
    { title: "Master the EP", project: "Reprise", size: 60, type: "deep", due: day(5) },
    { title: "Fix the boss loop", project: "Monster Punk", size: 60, type: "deep", over: ago(6) },
    { title: "Pre-attack cue", project: "Monster Punk", size: 45, type: "deep" },
    { title: "Invoice for Uri", project: "Admin", size: 10, type: "admin", due: day(0), dateKind: "deadline" },
    { title: "Reply to Yuval", project: "Admin", size: 10, type: "admin" },
    { title: "Lesson prep", project: "Teaching", size: 30, type: "admin", due: day(1) },
    { title: "Call the accountant", project: "Admin", size: 15, type: "call" },
  ] },
  // A missed slot (--cal none): nothing done for 25 minutes.
  miss: { tasks: missTasks(25), dayplan: { date: day(0), status: "dismissed", items: [] } },
  // Two slots ignored (--cal none): nothing done for 75 minutes.
  silence: { tasks: missTasks(75), dayplan: { date: day(0), status: "dismissed", items: [] } },
  // A real deadline due today and still open, at night (--at 23:00): the night page's "Due today" card.
  duenight: { tasks: [
    { title: "Submit the grant form", project: "Admin", size: 30, due: day(0), dateKind: "deadline" },
    { title: "Mix review for Reprise", project: "Reprise", size: 90, due: day(2) },
    { title: "Lesson prep", project: "Teaching", size: 30, due: day(4) },
  ] },
  // Close deadlines (deadlines.js, option D, 2026-12-05): today's, a tight one, a fine one.
  deadlines: { dayplan: { date: day(0), status: "dismissed", items: [] }, tasks: [
    { title: "Reply to Noa about the venue", project: "Admin", size: 20, type: "admin" },
    { title: "Grant report", project: "Admin", size: 60, due: day(-1), dateKind: "deadline" },
    { title: "Book the studio", project: "Admin", size: 600, due: day(1), dateKind: "deadline" },
    { title: "Send invoice to Uri", project: "Admin", size: 15, due: day(0), dueTime: "17:00", dateKind: "deadline" },
    { title: "Mix stems", project: "Monster Punk", size: 480, type: "deep", due: day(2), dateKind: "deadline" },
    { title: "Portfolio update", project: "Admin", size: 60, due: day(3), dateKind: "deadline" },
  ] },
  // One task only: Done leaves no card, to see what Home falls back to.
  solo: { tasks: [{ title: "Mix review for Reprise", project: "Reprise", size: 30 }] },
  en: { tasks: [
    { title: "Mix review for Reprise", project: "Reprise", size: 90, due: day(2) },
    { title: "Send invoice to Uri", project: "Admin", size: 5, due: day(0) },
    { title: "Fix the boss loop", project: "Monster Punk", size: 60, over: ago(6) },
    { title: "Lesson prep", project: "Teaching", size: 30, due: day(4) },
  ] },
  // Up past midnight on a day stretched to 01:00 (Tell "until 1am", said
  // yesterday): run with --at 00:30 (day still on) or --at 01:30 (night).
  latenight: { tasks: [
    { title: "Mix review for Reprise", project: "Reprise", size: 20, due: day(2) },
    { title: "Send invoice to Uri", project: "Admin", size: 5, due: day(0) },
  ], settings: { deadlinesAsked: true, dayEndToday: { date: day(-1), end: "01:00" } } },
  // Passed dates: 4 deadlines (over the sweep's 3) and 2 targets.
  old: { tasks: [
    { title: "Submit grant report", project: "Admin", size: 60, due: day(-5), dateKind: "deadline" },
    { title: "Pay arnona", project: "Home", size: 15, due: day(-3), dateKind: "deadline" },
    { title: "להגיש טופס 106", project: "מסים", size: 30, due: day(-2), dateKind: "deadline" },
    { title: "Call the bank", project: "Admin", size: 15, due: day(-1), dateKind: "deadline" },
    { title: "Sketch boss theme", project: "Monster Punk", size: 90, due: day(-4) },
    { title: "Tidy sample library", project: "Studio", size: 30, due: day(-6) },
    { title: "Lesson prep", project: "Teaching", size: 30, due: day(2) },
    { title: "Learn Wwise", project: "Job search", size: 60, over: { status: "someday" } },
    { title: "Send CV to Ubisoft", project: "Job search", size: 30, over: { status: "done", doneAt: Date.now() } },
    { title: "Pay water bill", project: "Home", size: 15, over: { status: "done", doneAt: Date.now() } },
  ] },
  // Back after 3 days away with a late deadline: Needs you opens by itself
  // on load (needs.js awayCheck), the late invoice first.
  away: { tasks: [
    { title: "Pay invoice to Uri", project: "Admin", size: 15, due: day(-2), dateKind: "deadline", over: { stakes: "money", createdAt: Date.now() - 9 * 864e5, touchedAt: Date.now() - 3 * 864e5 } },
    { title: "Lesson prep", project: "Teaching", size: 30, due: day(2), over: { createdAt: Date.now() - 9 * 864e5, touchedAt: Date.now() - 3 * 864e5 } },
  ] },
  // Learning: one task skipped five times (asks keep/shrink/drop), one stopped twice (asks shrink).
  learn: { tasks: [
    { title: "Read the grant guidelines", project: "Admin", size: 90, over: { skipsSinceStart: 5 } },
    { title: "Mix the trailer", project: "Reprise", size: 60, over: { stopsUnfinished: 2, touchedAt: Date.now() } },
  ] },
  // Mixed directions inside one line: Hebrew task in an English project
  // and the reverse, with names (project, person) inside the why line.
  mixed: { tasks: [
    { title: "לשלוח את הסטמס ל-Yuval", project: "Reprise", size: 15, stakes: "someone", over: { starts: 1, touchedAt: Date.now() } },
    { title: "Send the playlist to Sofi", project: "חתונה", size: 15, due: day(0), dateKind: "deadline", over: { starts: 1, touchedAt: Date.now() - 864e5 } },
    { title: "Book the DJ", project: "חתונה", size: 15, type: "admin" },
    { title: "לבחור שירים לחופה", project: "חתונה", size: 30, type: "deep" },
  ] },
  // Three quick admin tasks that fit an hour together: the batch offer.
  batch: { tasks: [
    { title: "Send invoice to Uri", project: "Admin", size: 15, type: "admin", stakes: "money" },
    { title: "Reply to the venue", project: "Reprise", size: 5, type: "admin" },
    { title: "Renew the domain", project: "Admin", size: 15, type: "admin" },
    { title: "Fix the boss loop", project: "Monster Punk", size: 60 },
  ] },
  bidi: { tasks: [
    { title: "להזמין צלם", project: "Wedding", size: 5, due: day(0) },
    { title: "Book the DJ", project: "חתונה", size: 15, due: day(1) },
    { title: "Mix review", project: "חתונה", size: 90, over: ago(3) },
  ] },
  empty: { tasks: [] },
  // Everything open is done (design round 4, quiet "all done"): one task, finished today.
  alldone: { tasks: [{ title: "Send invoice to Uri", project: "Admin", size: 15, over: { status: "done", doneAt: new Date().setHours(15, 0, 0, 0) } }] }, // run with --at after 15:00
  // 2026-10-06 fixes: a deadline parked in Not now, a task put off five
  // times (both Needs you), a deadline due today (night mode names it).
  fixes: { tasks: [
    { title: "Pay arnona", project: "Home", size: 15, due: day(2), dateKind: "deadline", over: { status: "someday" } },
    { title: "Read the grant guidelines", project: "Admin", size: 90, over: { skipsSinceStart: 5 } },
    { title: "Submit the form", project: "Admin", size: 30, due: day(0), dateKind: "deadline" },
    { title: "Fix the boss loop", project: "Monster Punk", size: 60 },
  ] },
  // Layout round 2: steps and links on the card's task, a Pending task past
  // its check date and a Someday one (Needs you), a done one (progress).
  round2: { tasks: [
    { title: "Sfx deep work", project: "monster punk", size: 60, area: "work", due: day(4), dateKind: "deadline",
      steps: [{ text: "Bounce the stems", done: true }, { text: "Layer the impacts", done: false }, { text: "Send to Yuval", done: false }],
      links: [{ url: "https://drive.google.com/file/d/x/cue-sheet.pdf" }], over: { starts: 2, spentMinutes: 100 } },
    { title: "Pre-attack cue", project: "monster punk", size: 30, area: "work", over: { status: "waiting", waitingOn: "Yuval", checkOn: day(-1) } },
    { title: "Boss intro sting", project: "monster punk", size: 30, area: "work", over: { status: "done", doneAt: Date.now() - 864e5 } },
    { title: "ביטוח לחיות", project: "סידורים", size: 15, area: "admin", over: { status: "someday", stakes: "money" } },
  ] },
  // One project with every kind: ready, Pending, done, Not now (the
  // project screen's one list + its Done / Not now drawers).
  project: { tasks: [
    { title: "Boss smashes", project: "Monster Punk", size: 180, area: "work", due: day(3), dateKind: "deadline",
      steps: [{ text: "Bounce", done: true }, { text: "Layer", done: false }] },
    { title: "Combat SFX pass", project: "Monster Punk", size: 30, area: "work", due: day(6), dateKind: "deadline" },
    { title: "Send stems to QA", project: "Monster Punk", size: 15, area: "work", due: day(-1), dateKind: "deadline" },
    { title: "Boss intro sting", project: "Monster Punk", size: 30, area: "work", notBefore: day(2), due: day(4), dateKind: "deadline" },
    { title: "Credits list", project: "Monster Punk", size: 15, area: "work", due: day(20), dateKind: "deadline" },
    // Enough done and parked for two-digit counts: the toggles stay one row.
    ...Array.from({ length: 12 }, (_, i) => ({ title: `Old cue ${i + 1}`, project: "Monster Punk", size: 15, area: "work", over: { status: "done", doneAt: Date.now() - (i + 3) * 864e5 } })),
    ...Array.from({ length: 11 }, (_, i) => ({ title: `Idea ${i + 1}`, project: "Monster Punk", size: 15, area: "work", over: { status: "someday" } })),
    { title: "Pre-attack cue notes", project: "Monster Punk", size: 15, area: "work", over: { status: "waiting", waitingOn: "Yuval", checkOn: day(2) } },
    { title: "Unicycle enemy batch", project: "Monster Punk", size: 60, area: "work", over: { status: "done", doneAt: Date.now() - 864e5 } },
    { title: "Fix boost-bus leak", project: "Monster Punk", size: 30, area: "work", over: { status: "done", doneAt: Date.now() - 2 * 864e5 } },
    { title: "Alt menu music", project: "Monster Punk", size: 90, area: "work", over: { status: "someday" } },
  ], settings: { deadlinesAsked: true, somedayAsked: new Date().toLocaleDateString("en-CA") } },
  // All projects (projects.js paintAllView; --click "#projectsChip" ".pcard.pall"):
  // three projects, mixed due dates and stakes.
  allprojects: { tasks: [
    { title: "Boss smashes", project: "Monster Punk", size: 90, area: "work", due: day(3), stakes: "someone" },
    { title: "Send stems to QA", project: "Monster Punk", size: 15, area: "work", due: day(-1), stakes: "penalty" },
    { title: "Credits list", project: "Monster Punk", size: 15, area: "work", due: day(20), stakes: "low" },
    { title: "Pay arnona", project: "Admin", size: 15, area: "admin", due: day(1), stakes: "money" },
    { title: "Renew passport", project: "Admin", size: 30, area: "admin", stakes: "penalty" },
    { title: "Mix review", project: "Reprise", size: 60, area: "work", due: day(6), stakes: "someone" },
    { title: "Write liner notes", project: "Reprise", size: 45, area: "work", stakes: "low" },
    { title: "Pre-attack cue notes", project: "Monster Punk", size: 15, area: "work", over: { status: "waiting", waitingOn: "Yuval", checkOn: day(2) } },
  ], settings: { deadlinesAsked: true, somedayAsked: new Date().toLocaleDateString("en-CA") } },
  // Two active, three parked: the Someday pick shows under the card.
  someday: { tasks: [
    { title: "Send invoice to Uri", project: "Admin", size: 15 },
    { title: "Mix review", project: "Reprise", size: 60 },
    { title: "Learn Wwise", project: "Skills", size: 90, over: { status: "someday" } },
    { title: "Renew the domain", project: "Admin", size: 15, stakes: "money", over: { status: "someday" } },
    { title: "Send Sofi the photos", project: "Home", size: 15, stakes: "someone", over: { status: "someday" } },
  ] },
  // One task, nothing else active, Someday holds one: Switch offers it.
  lonely: { tasks: [
    { title: "Mix review", project: "Reprise", size: 60 },
    { title: "Learn Wwise", project: "Skills", size: 90, over: { status: "someday" } },
  ], settings: { deadlinesAsked: true, somedayAsked: new Date().toLocaleDateString("en-CA") } },
  // A task with a calendar slot later today (use with --cal "120:Mix review").
  booked: { tasks: [{ title: "Mix review", project: "Reprise", size: 60 },
    { title: "Call the bank", project: "Admin", size: 15, type: "call", openHours: "office" }] },
  one: { tasks: [{ title: "Send invoice to Uri", project: "Admin", size: 5, due: day(0) }] },
  // The Break card ("Nothing fits right now") at --at 19:30: only an office-hours task is open, so
  // "Show me anyway" offers it and "Put … on the card instead" must put it there.
  breakpick: { tasks: [{ title: "Call the bank", project: "Admin", size: 15, openHours: "office", guessed: [] }] },
  // A weekly job in Ashkelon, answered "train" (trips.js; use with --cal trip).
  // --at 22:00 for the night card, --at 06:30 for the ride, no answer: tripask.
  trip: { tasks: [{ title: "להתאמן להופעות", project: "BOBBA", size: 30 },
    { title: "Mix review for Reprise", project: "Reprise", size: 45, where: "computer" },
    { title: "Laundry", project: "Home", size: 20, where: "home" }],
  settings: { deadlinesAsked: true, somedayAsked: new Date().toLocaleDateString("en-CA"), laptop: true, trips: { "s:ash": { city: "Ashkelon", mode: "train", min: { train: 110, bus: 125, car: 80 } } } } },
  tripask: { tasks: [{ title: "Send invoice to Uri", project: "Admin", size: 5 }], settings: { deadlinesAsked: true, somedayAsked: new Date().toLocaleDateString("en-CA") } },
  long: { tasks: [
    { title: "Follow up with the production company about the revised cue sheet and the delivery deadline", project: "Reprise Productions International", size: 90 },
    { title: "x", project: "A", size: 5 },
  ] },
  many: { tasks: Array.from({ length: 9 }, (_, i) => ({ title: `Task ${i + 1}`, project: `Project ${i + 1}`, size: 30 })) },
  notyet: { tasks: [
    { title: "Master the EP", project: "Reprise", size: 60, notBefore: (() => { const d = new Date(); d.setDate(d.getDate() + 3); return d.toLocaleDateString("en-CA"); })(),
      notes: "Waiting on the final mixes from Yuval." },
    { title: "Send invoice to Uri", project: "Admin", size: 5 },
  ] },
  // The card's last 10 min (--at 10:22; --click ".upnext-ask" for the chips):
  // "Until 10:30 · next at 10:30" and More time? under the card (now.js upNextLine).
  upnext: { tasks: [
    { title: "Mix review for Reprise", project: "Reprise", size: 30, over: { touchedAt: new Date().setHours(10, 0, 0, 0) } },
    { title: "Lesson prep", project: "Teaching", size: 60, over: { touchedAt: new Date().setHours(9, 0, 0, 0) } },
  ], dayplan: { date: day(0), status: "approved", at: new Date().setHours(10, 0, 0, 0),
    items: [{ taskId: "t1", minutes: 30 }, { taskId: "t2", minutes: 60 }] } },
  // An approved plan an event added since squeezes (use with --cal squeeze --at 10:00):
  // Daisey cuts what matters least and says so under the card (proposal.refit).
  squeeze: { tasks: [
    { title: "למלא טופס לרואה חשבון", project: "סידורים", size: 15, due: day(0), dateKind: "deadline" },
    { title: "Mix review for Reprise", project: "Reprise", size: 90, due: day(3) },
    { title: "Lesson prep", project: "Teaching", size: 60, due: day(0) },
    { title: "Tidy sample library", project: "Studio", size: 120 },
    { title: "Fix the boss loop", project: "Monster Punk", size: 180 },
  ], dayplan: { date: day(0), status: "approved", at: (() => { const d = new Date(); d.setHours(8, 30, 0, 0); return d.getTime(); })(),
    items: [{ taskId: "t2", minutes: 90 }, { taskId: "t4", minutes: 120 }, { taskId: "t1", minutes: 15 }, { taskId: "t5", minutes: 180 }, { taskId: "t3", minutes: 60 }] } },
  // Same, still waiting for approval (--at 18:30, open #planChip): the card
  // names the first row that fits, never a No room one.
  get "squeeze-proposed"(){ const s = structuredClone(SCENARIOS.squeeze); s.dayplan.status = "proposed"; s.tasks[0].size = 400; s.dayplan.items = [{ taskId: "t1", minutes: 400 }, ...s.dayplan.items.filter((i) => i.taskId !== "t1")]; return s; },
  // Same, with the deadline too big to fit: the note asks about its date.
  get "squeeze-due"(){ const s = structuredClone(SCENARIOS.squeeze); s.tasks[0].size = 400; s.dayplan.items[2].minutes = 400; return s; },
  // An approved plan laid against a busier day (sig "was"), now an empty
  // calendar (--cal none --at 10:00 --clock-run 61000): a minute later Daisey
  // adds what fits on the end and says so (proposal.topUp).
  openup: { tasks: [
    { title: "Mix review for Reprise", project: "Reprise", size: 60, due: day(0) },
    { title: "Lesson prep", project: "Teaching", size: 45, due: day(0) },
    { title: "Send invoice to Uri", project: "Admin", size: 15, due: day(1) },
  ], dayplan: { date: day(0), status: "approved", sig: "was", items: [{ taskId: "t1", minutes: 60 }] } },
  // The day ends 11:30 with one task planned (--cal none --at 10:00); --eval
  // moves the end to 22:00 as Settings would, and the plan should grow at
  // once, no minute's wait (2026-10-09).
  get hours(){ const s = structuredClone(SCENARIOS.openup); delete s.dayplan.sig;
    s.settings = { deadlinesAsked: true, somedayAsked: day(0), dayStart: "08:00", dayEnd: "11:30" }; return s; },
  // A planned break running: the first task done 3 min ago, a 10 min break
  // next, then the second (--cal none, real clock): the card is the break.
  planbreak: { tasks: [
    { title: "Mix review for Reprise", project: "Reprise", size: 60, over: { status: "done", doneAt: Date.now() - 3 * 60000 } },
    { title: "Lesson prep", project: "Teaching", size: 45 },
  ], dayplan: { date: day(0), status: "approved", items: [{ taskId: "t1", minutes: 60 }, { brk: "short", minutes: 10 }, { taskId: "t2", minutes: 45 }] } },
  // The day ribbon (ribbon.js): three done today at their times, two still in
  // an approved plan. --click ".rb-bead" opens the first one's pop-over.
  ribbon: { tasks: [
    { title: "Laundry", project: "Home", size: 20, over: { status: "done", doneAt: (() => { const d = new Date(); d.setHours(9, 40, 0, 0); return d.getTime(); })() } },
    { title: "Export stems", project: "Reprise", size: 45, over: { status: "done", doneAt: (() => { const d = new Date(); d.setHours(11, 40, 0, 0); return d.getTime(); })() } },
    { title: "Send invoice to Uri", project: "Admin", size: 5, over: { status: "done", doneAt: Date.now() - 50 * 60000 } },
    { title: "Mix review for Reprise", project: "Reprise", size: 60 },
    { title: "Lesson prep", project: "Teaching", size: 30 },
  ], dayplan: { date: day(0), status: "approved", items: [{ taskId: "t4", minutes: 60 }, { taskId: "t5", minutes: 30 }] } },
  // An approved plan of three (--cal none): Switch to the third moves it
  // in front of the first in the plan, not just on the card (2026-10-10).
  switchplan: { tasks: [
    { title: "Mix review for Reprise", project: "Reprise", size: 60 },
    { title: "Send invoice to Uri", project: "Admin", size: 5 },
    { title: "Lesson prep", project: "Teaching", size: 30 },
  ], dayplan: { date: day(0), status: "approved", items: [{ taskId: "t1", minutes: 60 }, { taskId: "t2", minutes: 5 }, { taskId: "t3", minutes: 30 }] } },
  // The same, approved 40 min ago with nothing touched since, so the plan is
  // laid from then: a Switch must lay it from now, not drop the picked task
  // into the past slot as "didn't happen" (2026-10-10).
  get switchlate(){ const s = structuredClone(SCENARIOS.switchplan), ago = Date.now() - 40 * 60000;
    for (const t of s.tasks) t.over = { touchedAt: ago, createdAt: ago }; s.dayplan.approvedAt = ago; return s; },
  // An approved plan whose first task's whole time passed untouched (missed,
  // "?"): the card must show the task that's on Now, not the missed one
  // "until" a time already gone (2026-10-10).
  get missedhead(){ const s = structuredClone(SCENARIOS.switchlate);
    s.dayplan.items = [{ taskId: "t3", minutes: 30 }, { taskId: "t1", minutes: 60 }, { taskId: "t2", minutes: 5 }]; return s; },
  // Two planned tasks' time passed untouched (--cal none --at 12:00, --click "#needsChip"):
  // Needs you's "Your plan slipped" lists each with its own "?" (2026-10-20).
  get slipped(){ const s = structuredClone(SCENARIOS.switchplan), ago = new Date().setHours(10, 0, 0, 0);
    for (const t of s.tasks) t.over = { touchedAt: ago, createdAt: ago }; s.dayplan.approvedAt = ago;
    s.dayplan.items = [{ taskId: "t2", minutes: 5 }, { taskId: "t3", minutes: 30 }, { taskId: "t1", minutes: 60 }]; return s; },
  // Nothing active: only waiting and Someday (the calm empty state).
  rest: { tasks: [
    { title: "Waiting on Yuval", project: "Reprise", size: 30, over: { status: "waiting", waitingOn: "Yuval" } },
    { title: "ביטוח לחיות", project: "סידורים", size: 15, over: { status: "someday", stakes: "money", area: "admin" } },
    { title: "Send Sofi the photos", project: "Inbox", size: 15, over: { status: "someday", stakes: "someone" } },
    { title: "לתלות מסך", project: "Home", size: 30, over: { status: "someday", area: "home" } },
    { title: "Learn Wwise", project: "Inbox", size: 60, over: { status: "someday" } },
  ] },
  // Routines (routine.js): Exercise 3× a week with nothing done yet, and band
  // practice 2× a week until the show.
  routine: { tasks: [
    { title: "Exercise", project: "Health", size: 45, routine: { per: 3 } },
    { title: "Band practice", project: "Band", size: 60, routine: { per: 2, until: day(30), log: [{ day: day(-30), min: 60 }] } },
    { title: "Mix review", project: "Reprise", size: 60 },
  ] },
  // The routine nag (routine.js nagFor): a task on the card, Portuguese behind under it.
  nag: { tasks: [
    { title: "Mix review for Reprise", project: "Reprise", size: 60, due: day(0), stakes: "high" },
    { title: "Portuguese", project: "Learning", size: 15, routine: { per: 3, log: [{ day: day(-3) }] } },
  ], settings: { deadlinesAsked: true, somedayAsked: new Date().toLocaleDateString("en-CA") } },
  // The nag with a Hebrew title: the title in its own <bdi>, the English kept in order.
  naghe: { tasks: [
    { title: "Mix review for Reprise", project: "Reprise", size: 60, due: day(0), stakes: "high" },
    { title: "ללמוד פורטוגזית", project: "Learning", size: 15, routine: { per: 3, log: [{ day: day(-3) }] } },
    { title: "פורטוגזית!", size: 15, routine: { per: 3 } },
    { title: "דיבור תאמז", project: "Monitor", size: 24 },
  ], settings: { deadlinesAsked: true, somedayAsked: new Date().toLocaleDateString("en-CA") } },
  // Stats flower (projects.js paintGlance; --click "#weekChip"): two one-offs done, five routine sessions this week.
  statsweek: { tasks: [
    { title: "Send CV to Ubisoft", project: "Job search", size: 30, over: { status: "done", doneAt: Date.now() } },
    { title: "Pay water bill", project: "Home", size: 15, over: { status: "done", doneAt: Date.now() } },
    { title: "Exercise", project: "Health", size: 45, routine: { per: 3, log: [{ day: day(0) }, { day: day(-1) }] } },
    { title: "Portuguese", project: "Learning", size: 15, routine: { per: 3, log: [{ day: day(0) }, { day: day(0) }, { day: day(-1) }] } },
  ] },
  // The same flower closed (no one-offs yet, leaves only) and full (8 one-offs, 12 sessions).
  statsbud: { tasks: [{ title: "Exercise", project: "Health", size: 45, routine: { per: 3, log: [{ day: day(0) }, { day: day(-1) }] } }] },
  statsfull: { tasks: [
    ...Array.from({ length: 9 }, (_, i) => ({ title: `Cue ${i + 1}`, project: "Reprise", size: 15, over: { status: "done", doneAt: Date.now() - i * 60000 } })),
    ...Array.from({ length: 4 }, (_, i) => ({ title: `Routine ${i + 1}`, project: "Health", size: 15, routine: { per: 3, log: [{ day: day(0) }, { day: day(0) }, { day: day(-1) }] } })),
  ] },
  // Bloom (bloom.js): projects in all three tiers, two routines, a week of work.
  bloom: { tiers: { Band: "focus", Reprise: "focus", Admin: "background" }, bloomLog: true, tasks: [
    { title: "Mix chorus", project: "Band", size: 60 },
    { title: "Master the EP", project: "Reprise", size: 120 },
    { title: "Send invoice", project: "Admin", size: 15 },
    { title: "Fix the sink", project: "Home", size: 30 },
    { title: "Portfolio page", project: "Work", size: 60 },
    { title: "Exercise", project: "Health", size: 45, routine: { per: 3, log: [{ day: day(-14) }, { day: day(-13) }, { day: day(-12) }, { day: day(-7) }, { day: day(-6) }, { day: day(-5) }, { day: day(-1), min: 45 }] } },
    { title: "Band practice", project: "Band", size: 60, routine: { per: 2, days: [1, 4], at: "19:00", log: [{ day: day(-2), min: 60 }] } },
  ] },
  // Done on a 1 h task (use with --cal "70:Teaching"): the free time, the
  // plan's slots and the next card's reason are worked out again from the
  // clock, and no hour is credited for a Done tapped seconds in (round 2).
  freeafter: { tasks: [
    { title: "Mix review for Reprise", project: "Reprise", size: 60 },
    { title: "Send invoice to Uri", project: "Admin", size: 15 },
    { title: "Lesson prep", project: "Teaching", size: 30 },
  ] },
  waiting: { tasks: [
    { title: "Waiting on Yuval", project: "Reprise", size: 30, over: { status: "waiting", waitingOn: "Yuval" } },
    { title: "Big edit", project: "Reprise", size: 240 },
  ] },
};

const args = process.argv.slice(2);
const flag = (f) => { const i = args.indexOf(f); return i < 0 ? null : args.splice(i, 2)[1] ?? true; };
const outDir = flag("--out") || path.join(require("os").tmpdir(), "daisey-preview");
const clicks = [];
const widthFlag = flag("--width"); // phone width in CSS px (default 390)
const heightFlag = flag("--height"); // phone height in CSS px (default 844)
const engine = flag("--engine") || "chromium"; // "webkit" = Safari's engine (npx playwright install webkit once)
const auditOut = flag("--audit"); // write audit.js's findings (overlaps, overflow, clipping) to this JSON file
const query = flag("--query") || ""; // e.g. "?open=wrap": what a notification tap opens
const evalJs = flag("--eval"); // run this in the page at the end and print what it returns
const holdSel = flag("--hold");
const chatFlag = flag("--chat"); // "off": Tell Daisey answers as if no Gemini key were set // press and hold it for 1.5 s (Hold to finish)
const clockRun = flag("--clock-run"); // with --at: run the fake clock this many ms after load
const speedFlag = flag("--speed"); // fake GPS reporting this speed in m/s (where.js): 1.5 walk, 15 a ride
for (let c; (c = flag("--click"));) clicks.push(c);
const wide = args.includes("--wide"), tasksTab = args.includes("--tasks");
const name = args.find((a) => !a.startsWith("--")) || "en";
const scenario = SCENARIOS[name] || (() => { throw new Error("no scenario " + name); })();
// --cal: "none" (connected, empty), "reauth", or "<min>:<title>" — an hour-long
// event starting in <min> minutes (negative = already running). Omitted → not connected.
const running = flag("--run"); // "<task title>:<minutes elapsed>"
if (running) { const [task, m] = running.split(":"); scenario.run = { task, minutes: Number(m || 0) }; }
const cal = flag("--cal");
const calReply = !cal ? { status: 404, body: { error: "not_connected" } }
  : cal === "reauth" ? { status: 409, body: { error: "needs_reauth" } }
  : cal === "none" ? { status: 200, body: { events: [] } }
  : cal === "squeeze" ? { status: 200, body: { events: (() => {
      const at = (h, m = 0) => { const d = new Date(); d.setHours(h, m, 0, 0); return d.toISOString(); };
      return [{ id: "e0", calendarId: "primary", editable: true, title: "עבודה על Daisey", start: at(9), end: at(15), busy: true, updated: at(9, 45) },
        { id: "e1", calendarId: "primary", editable: true, title: "BOBBA", start: at(15), end: at(19), busy: true, updated: at(7) }];
    })() } }
  : cal === "trip" ? { status: 200, body: { events: [0, 1].map((n) => {
      const at = (h) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, 0, 0, 0); return d.toISOString(); };
      return { id: "ash" + n, series: "ash", recurring: true, calendarId: "primary", editable: true, title: "מחוננים אשקלון", start: at(8), end: at(13), busy: true };
    }) } }
  : cal === "day" ? { status: 200, body: { events: (() => {
      const at = (h, m = 0) => { const d = new Date(); d.setHours(h, m, 0, 0); return d.toISOString(); };
      const tm = (h) => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(h, 0, 0, 0); return d.toISOString(); };
      const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("en-CA"); };
      return [
        { title: "ILLUSTRATION WEEK", start: day(0), end: day(1), allDay: true, busy: false, color: "#7986cb" },
        { title: "Standup", start: at(9), end: at(9, 15), allDay: false, busy: true, color: "#33b679" },
        { title: "שיעור גיטרה", start: at(13), end: at(14, 30), allDay: false, busy: true, color: "#f6bf26" },
        { title: "Studio session", start: at(16), end: at(18), allDay: false, busy: true, color: "#e67c73" },
        { title: "Rehearsal", start: tm(10), end: tm(12), allDay: false, busy: true },
        { title: "Mix delivery", start: tm(15), end: tm(16), allDay: false, busy: true },
        ...[2, 3, 5].map((n) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(11, 0, 0, 0);
          return { title: `Day ${n} meeting`, start: d.toISOString(), end: new Date(d.getTime() + 36e5).toISOString(), allDay: false, busy: true }; }),
      ];
    })().map((e, i) => ({ id: "e" + i, calendarId: "primary", editable: !e.allDay, ...e })) } }
  : (() => { const [m, title = "Teaching"] = cal.split(":"); const start = Date.now() + Number(m) * 60000;
    return { status: 200, body: { events: [{ id: "e0", calendarId: "primary", editable: true, title, start: new Date(start).toISOString(), end: new Date(start + 3600000).toISOString() }] } }; })();

const FAKES = {
  "js/config.js": "export const configured = true;",
  "js/firebase.js": `const user = { uid: "u1", email: "mor@example.com", displayName: "Mor" };
    export const onUser = (cb) => setTimeout(() => cb(user)); export const currentUid = () => "u1";
    export const signIn = async () => {}; export const signOut = () => {}; export const idToken = async () => "fake";`,
  "js/store.js": fs.readFileSync(path.join(__dirname, "fake-store.js"), "utf8"),
};

(async () => {
  // PW_EXECUTABLE: a browser already on the machine, when its version isn't the one this playwright expects.
  const browser = await pw[engine].launch(process.env.PW_EXECUTABLE ? { executablePath: process.env.PW_EXECUTABLE } : {});
  // --mobile: a touch phone (isMobile, hasTouch, a phone UA for the engine), not a narrow desktop window.
  const mobile = args.includes("--mobile") ? { isMobile: true, hasTouch: true, userAgent: engine === "webkit"
    ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
    : "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36" } : {};
  const page = await browser.newPage({ ...mobile, viewport: wide ? { width: 1200, height: 900 } : { width: Number(widthFlag) || 390, height: Number(heightFlag) || 844 }, deviceScaleFactor: 2,
    colorScheme: args.includes("--dark") ? "dark" : "light", ...(args.includes("--still") ? { reducedMotion: "reduce" } : {}) }); // --still: no bobbing/animation, so two shots can be compared
  page.on("pageerror", (e) => console.error("pageerror:", e.stack || e.message));
  page.on("console", (m) => { if (m.type() === "error") console.error("console:", m.text()); });
  // --at HH:MM: the page's clock, today at that time (Playwright's fake clock).
  const atFlag = flag("--at");
  // --days N (with --at): that many days from today, for weekday states (the routine nag is midweek).
  if (atFlag) { const [hh, mm] = atFlag.split(":").map(Number); const d = new Date(); d.setDate(d.getDate() + (Number(flag("--days")) || 0)); d.setHours(hh, mm || 0, 0, 0); await page.clock.install({ time: d }); }
  // --ask-deadlines: settings as before the one-time deadline question.
  // --day-start HH:MM: My day start (Settings), for the day-hours checks.
  const dayStartFlag = flag("--day-start");
  if (dayStartFlag) scenario.settings = { ...(scenario.settings || { deadlinesAsked: true, somedayAsked: day(0) }), dayStart: dayStartFlag, dayEnd: "22:00" };
  // --lang he: Hebrew (localStorage "daisey.lang"); --theme dark|light: the account-menu choice (data-theme), beyond --dark's OS scheme.
  const langFlag = flag("--lang"), themeFlag = flag("--theme");
  if (langFlag || themeFlag) await page.addInitScript(([l, th]) => { try { if (l === "he") localStorage.setItem("daisey.lang", "he"); if (th) localStorage.setItem("daisey.theme", th); } catch {} }, [langFlag, themeFlag]);
  await page.addInitScript((s) => { window.__FAKE = s; }, args.includes("--ask-deadlines") ? { ...scenario, settings: {} } : scenario);
  if (speedFlag) await page.addInitScript((v) => {
    const fix = () => ({ coords: { latitude: 32.08, longitude: 34.78, accuracy: 10, speed: v }, timestamp: Date.now() });
    Object.defineProperty(navigator, "geolocation", { value: {
      watchPosition: (ok) => { setTimeout(() => ok(fix()), 10); setTimeout(() => ok(fix()), 30); setTimeout(() => ok(fix()), 50); return 1; },
      clearWatch: () => {}, getCurrentPosition: (ok) => ok(fix()),
    } });
  }, Number(speedFlag));
  await page.route(ORIGIN + "/**", (route) => {
    const rel = new URL(route.request().url()).pathname.replace(/^\//, "") || "index.html";
    if (rel === ".netlify/functions/daisey-now-trello") {
      const q = new URL(route.request().url()).searchParams;
      const body = q.has("boards")
        ? { boards: [{ id: "b1", name: "Monster Punk" }, { id: "b2", name: "חתונה" }] }
        : { board: { id: "b1", name: "Monster Punk" }, lists: [{ id: "l1", name: "Doing" }, { id: "l2", name: "Backlog" }],
            cards: [{ id: "c1", name: "Fix the boss loop", listId: "l1", listName: "Doing", due: null, url: "https://trello.com/c/c1" },
                    { id: "c2", name: "Pre-attack cue", listId: "l1", listName: "Doing", due: null, url: "https://trello.com/c/c2" },
                    { id: "c3", name: "Old idea", listId: "l2", listName: "Backlog", due: null, url: "https://trello.com/c/c3" }] };
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    }
    // Tell Daisey: a canned stand-in for Gemini. "wrecked" → a moment;
    // "waiting on X" → the first task waits on X; anything else → one new
    // task per comma. --chat off answers as if no key were set.
    if (rel === ".netlify/functions/daisey-now-chat") {
      if (chatFlag === "off") return route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"not_configured"}' });
      const { text = "", tasks = [] } = JSON.parse(route.request().postData() || "{}");
      const wait = /waiting on (\S+)/i.exec(text);
      // "skip" → Switch, "later today" / "on hold" → the card's Later (taskless, as the helper may answer).
      const actions = /skip/i.test(text) ? [{ kind: "switch" }]
        : /later today/i.test(text) ? [{ kind: "later", until: "today" }]
        : /on hold/i.test(text) ? [{ kind: "hold", taskId: tasks[0]?.id }]
        : /wreck|tired/i.test(text) ? [{ kind: "moment", place: "out" }]
        : wait && tasks[0] ? [{ kind: "waiting", taskId: tasks[0].id, waitingOn: wait[1] }]
        : text.split(",").map((s) => s.trim()).filter(Boolean).map((title) => ({ kind: "add", title, size: 30 }));
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ reply: "Got it.", actions }) });
    }
    // PC activity (activity.js): DAISEY_TRACKER=<a tracker summary .json> is today on two PCs
    // (the second shifted 9 h later); without it no PC is linked. ?tracker=x shows the Approve screen.
    if (rel === ".netlify/functions/daisey-now-tracker") {
      const b = JSON.parse(route.request().postData() || "{}"), src = process.env.DAISEY_TRACKER;
      const one = src ? JSON.parse(fs.readFileSync(src, "utf8")) : null;
      const days = {};
      for (const d of b.dates || []) days[d] = one && (process.env.DAISEY_TRACKER_ALL ? d !== new Date(Date.now() - 6 * 36e5).toLocaleDateString("en-CA") : d === new Date(Date.now() - 6 * 36e5).toLocaleDateString("en-CA")) ? [
        { ...one, date: d, device: "MOR-PC", updatedAt: Date.now() - 60000 },
        { ...one, date: d, device: "LAPTOP", updatedAt: Date.now() - 120000, timeline: [[700, 760, "Code.exe", "daisey"]], appMinutes: { "Code.exe": 60 }, activeMinutes: 60 }] : [];
      const body = b.action === "info" ? { device: "MOR-PC" } : b.action === "approve" ? { ok: true }
        : { days, icons: one?.icons || {}, devices: one ? [{ id: "a", name: "MOR-PC" }, { id: "b", name: "LAPTOP" }] : [] };
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    }
    if (rel === ".netlify/functions/daisey-now-calendar-write") return route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true,"id":"series1"}' });
    if (rel === ".netlify/functions/daisey-now-calendar" && route.request().method() === "POST") return route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
    if (rel === ".netlify/functions/daisey-now-calendar" && new URL(route.request().url()).searchParams.has("list")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ chosen: null, calendars: [
      { id: "me@x.com", name: "Mor", color: "#7986cb", primary: true, selected: true }, { id: "w", name: "Work", color: "#33b679", selected: true },
      { id: "f", name: "משפחה", color: "#e67c73", selected: false }, { id: "h", name: "Holidays in Israel", color: "#f6bf26", selected: false }] }) });
    if (rel === ".netlify/functions/daisey-now-calendar") return route.fulfill({ status: calReply.status, contentType: "application/json", body: JSON.stringify(calReply.body) });
    if (FAKES[rel]) return route.fulfill({ contentType: "text/javascript", body: FAKES[rel] });
    const file = path.join(APP, rel);
    if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: "" });
    // --no-has: the CSS as a browser without :has() reads it (Mor's phone, 2026-10-19).
    if ((args.includes("--no-has") || args.includes("--no-color-mix")) && file.endsWith(".css")) {
      const sh = require("./strip-has"); let css = fs.readFileSync(file, "utf8");
      if (args.includes("--no-has")) css = sh(css);
      if (args.includes("--no-color-mix")) css = sh.stripColorMix(css); // browsers without color-mix(): Mor's phone
      return route.fulfill({ contentType: "text/css", body: css });
    }
    route.fulfill({ path: file });
  });
  await page.goto(ORIGIN + "/" + query);
  if (args.includes("--still")) await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; }" });
  await page.waitForSelector(".now-card, .focus, .now-empty, .tk-empty");
  // The opening daisy stays at least 900 ms (main.js splashOff): wait it out.
  await page.waitForSelector("#splash", { state: "detached", timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(150);
  if (clockRun && atFlag) { await page.clock.runFor(Number(clockRun)); await page.waitForTimeout(300); }
  for (const sel of clicks) {
    // "sel=text" types into a field instead of clicking it; "sel=text⏎" then presses Enter.
    const eq = sel.indexOf("=");
    if (eq > 0 && !sel.startsWith("[")) {
      const val = sel.slice(eq + 1), enter = val.endsWith("⏎");
      await page.fill(sel.slice(0, eq), enter ? val.slice(0, -1) : val);
      if (enter) await page.press(sel.slice(0, eq), "Enter");
    } else await page.click(sel, { force: true }); // force: the hero breathes, so it is never "stable"
    await page.waitForTimeout(450); // past the sheet and card animations
  }
  // --hold "sel": press and hold it for 1.5 s (Hold to finish).
  if (holdSel) { const b = await page.locator(holdSel).boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    // --hold-ms N: hold that long; --hold-keep: screenshot still holding (Done's bloom).
    const ms = Number(args[args.indexOf("--hold-ms") + 1]) || 1500;
    await page.mouse.down(); await page.waitForTimeout(args.includes("--hold-ms") ? ms : 1500);
    if (!args.includes("--hold-keep")) { await page.mouse.up(); await page.waitForTimeout(700); } }
  // --drag "sel@dx,dy": a mouse drag of it by that many px, in 20 steps
  // (the Projects tiers); --drag-keep: screenshot before letting go.
  const dragArg = flag("--drag");
  if (dragArg) { const [sel, d] = dragArg.split("@"), [dx, dy] = d.split(",").map(Number), b = await page.locator(sel).first().boundingBox();
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await page.mouse.move(x, y); await page.mouse.down();
    for (let i = 1; i <= 20; i++) { await page.mouse.move(x + dx * i / 20, y + dy * i / 20); await page.waitForTimeout(25); }
    await page.waitForTimeout(400);
    if (!args.includes("--drag-keep")) { await page.mouse.up(); await page.waitForTimeout(700); } }
  // --then "sel": click it after the hold (the Done screen's Switch).
  for (let i = args.indexOf("--then"); i >= 0; i = args.indexOf("--then", i + 1)) { await page.click(args[i + 1], { force: true }); await page.waitForTimeout(300); }
  if (tasksTab) { await page.click("#tabTasks"); await page.waitForTimeout(150); }
  if (evalJs) console.log("eval:", JSON.stringify(await page.evaluate(evalJs)));
  if (args.includes("--text")) console.log(await page.innerText("body"));
  if (args.includes("--json-dump")) console.log(JSON.stringify(await page.evaluate(() => window.__store.tasks.map(({ title, area, type, where, openHours, size, stakes, due, dateKind, guessed, spentMinutes, stopsUnfinished }) => ({ title, area, type, where, openHours, size, stakes, energy, due, dateKind, guessed, spentMinutes, stopsUnfinished })))));
  if (args.includes("--tasks-dump")) console.log(await page.evaluate(() => window.__store.tasks.map((t) => t.title + ": " + t.status + (t.skipCount ? " skips " + t.skipCount : "") + (t.source ? " [" + t.source.app + ":" + t.source.cardId + "]" : "")).join(" | ")));
  if (auditOut) fs.writeFileSync(auditOut, JSON.stringify(await page.evaluate(fs.readFileSync(path.join(__dirname, "audit.js"), "utf8"))));
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, `${name}${tasksTab ? "-tasks" : ""}${cal ? "-cal" + cal.replace(/\W/g, "") : ""}${running ? "-run" + running.replace(/\W/g, "") : ""}${clicks.length ? "-" + clicks.join("").replace(/\W/g, "").slice(0, 24) : ""}${wide ? "-wide" : ""}${args.includes("--dark") ? "-dark" : ""}.png`);
  // A page wider than the phone scrolls sideways: say so.
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (over > 0) console.log(`OVERFLOW: page is ${over}px wider than the screen`);
  await page.screenshot({ path: file, fullPage: true });
  console.log(file);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });

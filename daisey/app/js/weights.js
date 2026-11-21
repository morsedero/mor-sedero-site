// Every tunable number in the Now engine, in one place. Values are the
// spec's starting values (DAISEY_SPEC.md, "Now engine logic": three gates)
// unless marked OURS — those fill a gap the spec leaves.

// ---------- Step 1 — read the moment ----------
export const WINDOW_CAP = 180; // minutes; a longer free stretch counts as 180
export const NO_CALENDAR_WINDOW = 60;
// Breathing room before the next calendar event (Mor, 2026-10-06: 10 min):
// a 60-minute gap offers 50 minutes of task, so nothing ends exactly as a
// meeting starts.
export const EVENT_BUFFER = 10;
export const AFTERNOON_FROM = 12; // hour; morning before, afternoon 12–17
export const EVENING_FROM = 17; // also when an "Evening" task opens up
export const WEEKEND_DAYS = [5, 6]; // Friday + Saturday (Israel), getDay() numbers

// Offices: open Sun–Thu 9:00–16:00, closed Fri, Sat and Israeli holidays.
export const OFFICE = { days: [0, 1, 2, 3, 4], open: 9, close: 16 };
// Holidays offices close for, as Hebrew-calendar dates ("<month> <day>", the
// way Intl names them). holidays.js finds them in any year. Independence Day
// (Iyar 5) is listed apart because it moves off Friday, Saturday and Monday.
export const HOLIDAYS = ["Tishri 1", "Tishri 2", "Tishri 10", "Tishri 15", "Tishri 22", "Nisan 15", "Nisan 21", "Sivan 6"];
export const INDEPENDENCE_DAY = "Iyar 5";

// Place: a correction holds this long, then the guess is back. (Energy was
// dropped 2026-10-07: nobody wants to rate their own energy.)
export const CORRECTION_HOURS = 3;
// A calendar event with one of these words is the thing itself, not time set
// aside for a project (now.js blockOf). It used to also lower energy.
export const DRAIN = { words: ["teaching", "lesson", "rehearsal", "class", "שיעור", "חזרה", "הוראה"] };
// An event with a location, running or ended this recently, means Out.
export const OUT_AFTER_MINUTES = 30;

// ---------- Gate 1 — can it be done now? ----------
export const SPLIT_MIN_WINDOW = 25; // a splittable task too big for the window still fits if the window is this long
export const STALE_SKIPS = 5; // skipped this many times without a start → stop suggesting, ask in chat
// …except a real deadline this close: a task you keep dodging still comes up
// as its date nears, and Needs you asks the keep/shrink/drop question.
export const STALE_KEEP_DEADLINE_DAYS = 7;
// A task parked in Not now (someday) with a real deadline this close, or
// passed, comes back as a Needs you question — Someday can't hide a deadline.
export const SOMEDAY_DEADLINE_DAYS = 3;
// Pushed to Tomorrow / This week (or moved on by the wrap or the sweep) this
// many times without a start → Needs you asks shrink, keep or let go (Mor,
// 2026-10-06: 2). A plan made twice and kept twice is a task in trouble.
export const PUSHES_ASK = 2;
// Which task places can't happen where you are. Anywhere (as the moment)
// filters nothing. (Mor approved, 2026-10-04.) The moving ones come from
// the phone's location (where.js, 2026-10-05): walking takes calls and
// errands; a train adds the laptop; a bus, or a ride not yet named, takes
// calls and anywhere-tasks only; driving takes hands-free calls only
// (DRIVING_TYPES, Mor 2026-10-05; texting stays out), else now.js shows the
// driving card.
export const DRIVING_TYPES = ["call"];
export const PLACES = ["home", "out", "anywhere", "walk", "ride", "train", "bus", "car", "spot"];
// A task's Where (home/out/anywhere), and "laptop" for one that needs it.
export const PLACE_BLOCKS = {
  out: ["home", "laptop"], home: [],
  spot: ["home"], // a saved place that isn't home: settled, so the laptop is fine
  walk: ["home", "laptop"],
  train: ["home", "out"],
  bus: ["home", "out", "laptop"], ride: ["home", "out", "laptop"],
  car: ["home", "out", "laptop", "anywhere"],
};

// ---------- Gate 2 — what does leaving it cost? ----------
export const DEADLINE = { today: 35, within2: 25, within7: 12 }; // past or today · 2 days · 7 days
// A slope through those, out to 0 at 14 days (2026-10-12): steps made a task
// jump 12 points overnight between 8 and 7 days out. [days, points].
export const DEADLINE_CURVE = [[0, DEADLINE.today], [2, DEADLINE.within2], [7, DEADLINE.within7], [14, 0]];
// OURS (2026-10-06): big work starts early. A deadline scores as if it were
// one day closer for every DEADLINE_LEAD_PER_DAY minutes still to do past
// the first day's worth — 6 h left reads a deadline 2 days early. Before
// this a 6-hour job due in 10 days scored nothing until 7 days out.
export const DEADLINE_LEAD_PER_DAY = 120;
// A routine (routine.js) by how its week stands. last: every day left this
// week is needed — miss today and the week can't be met (as strong as a
// deadline in 2 days). behind: half the days left or more are needed, and
// the days already gone fell short of an even pace (engine routine). due:
// still on pace, but this is one of them (a reason, just over WHY_MIN_POINTS).
// why: its rank among the reasons (not points) — the week's count leads.
// A Job Hunt card's fit (jobs.js), 1-10: 2 points a step above 5, so a 10 is
// worth 10 — under a deadline today (35), over a window fit (12). Its why
// line leads every job task's reason ("Fit 8/10 · <why>"), hence 40.
export const FIT = { per: 2, why: 40 };
export const ROUTINE = { last: 25, behind: 14, due: 6, why: 30 };
export const STAKES = { penalty: 15, money: 12, someone: 10, low: 0 };
// The project's tier on the Projects page (Mor, 2026-10-08). Focus is under
// a deadline today (35) and over a window fit (12), so the tiers really
// steer the card. Since 2026-11-03 Focus is also a band of its own: every
// Focus task ranks before every other one but a deadline today or passed
// (engine rank). Background scores nothing, and more: it waits behind every
// other offerable task unless a deadline pulls it up (engine
// rank). The Inbox isn't a tier anyone drags; its tasks score as "keep".
export const TIER = { focus: 15, keep: 6, background: 0 };
export const TIERS = ["focus", "keep", "background"];
export const FOCUS_MAX = 3; // projects in Focus at once: a cap makes it a choice
export const AREA_BALANCE_MAX = 12;
export const NEGLECT_PER_DAY = 1; // per whole day untouched
export const NEGLECT_MAX = 8;
// The nudges (area, window, batch, spot, momentum, neglect, learned) add up
// to at most this together (2026-10-12): stacked, they reached ~70 and beat
// a deadline today (35). Below it they still split a close call.
export const SOFT = ["area", "window", "batch", "spot", "momentum", "neglect", "learned", "focus"];
export const SOFT_MAX = 20;

// ---------- Gate 3 — does it fit this gap? ----------
export const WINDOW_FIT = {
  full: 12, // task fills 50–100% of the window
  half: 8, // 25–50%
  small: 5, // under 25%
  piece: 6, // too big, but a split piece fits
};
export const MOMENTUM = {
  lastToday: 8, // same project as the last one started or finished today
  recent: 4, // project worked on in the last RECENT_DAYS
  recentDays: 2,
};
// Flow (Mor, 2026-10-12): just finished something in a project, and another
// task of it fits the time left → do that next rather than switch projects.
// Not a nudge (not in SOFT, so the cap can't eat it): it beats area balance
// and a Focus tier on its own, but a deadline today (35) still comes first.
// gapMinutes: how long after the last stop/finish it still counts as flow.
// switch: how much more flow is worth for someone the tracker shows hopping
// between projects a lot (profile.switchCost 0..1): up to this share more.
export const FLOW = { points: 15, gapMinutes: 30, switch: 0.5 };

// Project blocks (Mor, 2026-11-21): with this much free time and a project
// holding at least `tasks` that fit, the card offers time for the project
// ("90 min free → Monster Punk") instead of one task. Deep takes deep-type
// tasks and anything this long or longer. Turned down, that project isn't
// offered again for `quietHours`.
export const BLOCK = { minWindow: 45, tasks: 2, deepMin: 45, quietHours: 2 };
export const BLOCK_MODES = ["admin", "deep"];
// Focus fit (2026-11-15, the tracker profile): deep work in the hours the
// tracker shows you really work, quick tasks in the thin hours at the edges.
// points: the most it moves a score (a soft nudge, inside SOFT_MAX). A task is
// "deep" from deepFrom minutes up, "quick" at quickTo or under, in between by
// the slope. peak/low: how the focus level (0..1, the hour's share of your
// busiest hour) is called in a why line.
export const FOCUS = { points: 8, quickTo: 15, deepFrom: 60, peak: 0.75, low: 0.35, deferMax: 0 };
// The why line calls a task a "quick win" only up to this many minutes.
export const QUICK_WIN_MAX = 15;
// A task naming the saved place you're at (engine spot()).
export const SPOT_POINTS = 10;
export const BATCH = { bonus: 10, types: ["call", "admin", "errand"], min: 2, max: 5 };
export const LEARNED_MIN = -10;
export const LEARNED_MAX = 10;
// OURS: learned fit = MAX × (starts − skips) / (starts + skips + DAMP), per
// task type and time of day. DAMP keeps a single start from saying much.
export const LEARNED_DAMP = 3;
// Counts halve every this many days since the last start or skip
// (2026-10-12): a type skipped into −10 got offered less, so it never earned
// its way back; now it drifts back to 0 on its own.
export const LEARNED_HALF_LIFE_DAYS = 7;
export const SKIP_PENALTY = 8; // per skip of this task today

// Missed slots and the silence check (miss.js; Mor, 2026-10-08), minutes.
// after: into a free slot with nothing started, it counts as missed. every: a
// long free stretch holds a new slot this often. min: a stretch shorter than
// this before an event isn't a slot. share: ignoring this much of the day's
// free time goes to the silence check even after one slot (Mor, 2026-10-08:
// dynamic, not a fixed hour — a meeting-heavy day has little to lose). seen:
// an app heartbeat this recent means the banner showed, so no notification.
export const MISS = { after: 10, every: 60, min: 20, share: 1 / 3, seen: 3 };
// "Lighter plan": a few small tasks (a deadline due today still comes).
export const LIGHTER = { each: 30 };

// Later: how long a skipped task stays off the card. Long enough that
// "not now" means something, short enough that it comes back the same day.
export const LATER_MINUTES = 120;

// Something else
export const ALTERNATIVES = 3;
export const VARIETY_WITHIN = 15; // points; prefer another area if it scores this close

// Why line
export const WHY_PARTS = 2; // at most (Mor, 2026-10-08: max 2 reasons)
export const WHY_MIN_POINTS = 5; // a factor worth less than this isn't a reason
// OURS: "offices close at 16:00" isn't a score, but it's worth saying when an
// office-hours task is up and closing is this close. It ranks in the why
// line as if it scored WHY_OFFICE_POINTS.
export const OFFICE_SOON_MINUTES = 180;
export const WHY_OFFICE_POINTS = 9;
// OURS: a task already this far along is worth saying so ("half done, finish
// it"). Not a score; it ranks in the why line as if it scored WHY_PROGRESS_POINTS.
export const PROGRESS_SAY_MIN = 25;
export const WHY_PROGRESS_POINTS = 7;

// Overdue triage (DAISEY_SPEC "Overdue triage"). The sweep is offered when
// MORE than this many deadlines have passed — once a day.
export const SWEEP = { deadlines: 3 };
// "This week" in the sweep: the day with the most room, counted over the
// day hours, from tomorrow to the end of the week (Saturday, getDay 6).
export const WEEK_END_DAY = 6;
// Day hours, minutes after midnight (DAISEY_SPEC "Day hours"): free time
// counts only inside them, and outside them the card is in night mode. The
// user can change them in the account menu (state/settings dayStart/dayEnd).
export const DAY_HOURS = { start: 8 * 60, end: 22 * 60 };
// Breaks in the proposed plan (Mor, 2026-10-08). Work counts tasks and
// events; a gap of idle RESET minutes or more starts the count over. All
// minutes except lunch's window, which is minutes after midnight.
export const BREAKS = {
  after: 90, short: 10, // a short break after this much work
  longEvery: 180, long: 30, // a long break after this much work with no long one
  reset: 15, // idle this long counts as a break
  // The three meals and their defaults (day.js mealPrefs): one time each,
  // and the plan puts the meal somewhere in the hour from it (mealSlack).
  // Only Lunch is on unless Settings says otherwise; Settings changes time,
  // length and on (Mor, 2026-10-08: one time, not a from–to window).
  meals: [
    { name: "Breakfast", on: false, at: 8 * 60, minutes: 30 },
    { name: "Lunch", on: true, at: 13 * 60, minutes: 45 },
    { name: "Dinner", on: false, at: 19 * 60, minutes: 45 },
  ],
  mealSlack: 60,
  lunchAfter: 30, // a meal waits until this much work, unless its window is closing
};

// ---------- The tracker profile (profile.js, 2026-11-15) ----------
// What Daisey learns from the PC tracker's last two weeks. All of it degrades
// to nothing: with less data than minDays/minActive, the planner behaves as it
// did before the tracker existed.
export const PROFILE = {
  days: 14, // days of tracker summaries read
  minDays: 3, // days with real work before the profile says anything
  minActive: 45, // minutes of real work for a day to count as a work day
  smooth: [0.25, 0.5, 0.25], // the hour curve blends with its neighbours
  dowMinDays: 3, // same-weekday days needed before the weekday's own curve/capacity is used
  // Capacity: the median work day, stretched a little (a plan is a reach, not a
  // forecast), never under floor, and always at least left minutes of room.
  stretch: 1.15, floor: 120, left: 45,
  // Size correction: real minutes / the size you gave, per project. Needs
  // sizeSamples finished tasks (or sizeTrackerMin minutes seen by the tracker
  // against that many finished tasks), shrinks toward 1 with few, and clamps.
  sizeSamples: 3, sizeTrackerMin: 60, sizeClamp: [0.7, 1.6], sizeNoise: 0.1, sizeDays: 30,
  // Project hops per work hour that count as "switches a lot" (switchCost 1).
  switchPerHour: 6, switchMinHours: 3,
};

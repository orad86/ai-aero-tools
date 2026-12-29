// Reads the simple forms of a NOTAM's D) schedule (hours in UTC, optionally by weekday), such as
// "DAILY 1900-0300", "MON-FRI 0900-1000 1200-1330" or "0400-1400 EXC SAT SUN". Anything else (sunrise
// and sunset, dates, holidays) is not guessed at: the answer is null, "can't tell".

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

const DAY = `(?:${WEEKDAYS.join("|")})`;
const DAYS = `${DAY}(?:-${DAY})?(?: ${DAY}(?:-${DAY})?)*`;
const HOURS = String.raw`H24|\d{4}-\d{4}(?: \d{4}-\d{4})*`;
const GROUP = new RegExp(`^(?:(?:DAILY|DLY) |(${DAYS}) )?(${HOURS})(?: EXC (${DAYS}))?$`);

interface Period {
  fromMs: number;
  toMs: number;
}

interface Group {
  /** Weekdays it starts on, 0 = Sunday. */
  weekdays: Set<number>;
  /** Start and end, minutes after 0000 UTC; an end past midnight is over 1440. */
  spans: [number, number][];
  isEveryDay: boolean;
}

/** "MON-FRI SUN" → 1, 2, 3, 4, 5, 0. */
function weekdaysOf(days: string): Set<number> {
  const found = new Set<number>();
  for (const part of days.split(" ")) {
    const [first = "", last = first] = part.split("-");
    const end = WEEKDAYS.indexOf(last);
    for (let day = WEEKDAYS.indexOf(first); ; day = (day + 1) % 7) {
      found.add(day);
      if (day === end) break;
    }
  }
  return found;
}

function minutesOf(time: string): number | null {
  const hours = Number(time.slice(0, 2));
  const minutes = Number(time.slice(2));
  const total = hours * 60 + minutes;
  return minutes < 60 && total <= 1440 ? total : null;
}

function spanOf(hours: string): [number, number] | null {
  const [from = "", to = ""] = hours.split("-");
  const start = minutesOf(from);
  const end = minutesOf(to);
  if (start === null || end === null) return null;
  return [start, end <= start ? end + 1440 : end];
}

function parseGroup(text: string): Group | null {
  const match = GROUP.exec(text);
  if (!match) return null;
  const [, days, hours = "", except] = match;
  const spans = hours === "H24" ? [[0, 1440] as [number, number]] : hours.split(" ").map(spanOf);
  const weekdays = weekdaysOf(days ?? "SUN-SAT");
  for (const day of except ? weekdaysOf(except) : []) weekdays.delete(day);
  const readable = spans.filter((span) => span !== null);
  if (readable.length < spans.length) return null;
  return { weekdays, spans: readable, isEveryDay: !days && !except };
}

/** The comma-separated groups; null when one can't be read, or when hours without days follow days. */
function parseSchedule(schedule: string): Group[] | null {
  const text = schedule.toUpperCase().replace(/\s+/g, " ").replace(/\.$/, "").trim();
  const groups = text.split(/ ?, ?/).map(parseGroup);
  const readable = groups.filter((group) => group !== null);
  if (readable.length < groups.length) return null;
  const everyDay = readable.filter((group) => group.isEveryDay).length;
  return everyDay === 0 || everyDay === readable.length ? readable : null;
}

const isGroupActive = (group: Group, dayMs: number, period: Period): boolean =>
  group.weekdays.has(new Date(dayMs).getUTCDay()) &&
  group.spans.some(
    ([start, end]) =>
      dayMs + start * MINUTE_MS <= period.toMs && dayMs + end * MINUTE_MS >= period.fromMs,
  );

/** Whether a D) schedule is active at any time in the period; null when the schedule can't be read. */
export function isScheduleActive(schedule: string, period: Period): boolean | null {
  const groups = parseSchedule(schedule);
  if (!groups) return null;
  // From the day before, whose hours may run past midnight.
  const firstDay = Math.floor(period.fromMs / DAY_MS) * DAY_MS - DAY_MS;
  for (let day = firstDay; day <= period.toMs; day += DAY_MS) {
    if (groups.some((group) => isGroupActive(group, day, period))) return true;
  }
  return false;
}

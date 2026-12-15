import { REMINDER_OPTIONS } from '@occasions/types';
import { Month, OccasionType, Prisma, PrismaClient } from '@prisma/client';

/**
 * Advance reminders: work out which occasions need an SMS on a given day.
 *
 * Each day has a small set of "targets": today's date (every occasion on that date
 * gets the on-the-day text), plus today + N days for each lead time N in
 * REMINDER_OPTIONS (only occasions with remindDaysBefore = N get a heads-up).
 *
 * All date math is done in UTC, the server's clock on Render (decision P8).
 */

export const MONTHS: Month[] = [
  Month.January,
  Month.February,
  Month.March,
  Month.April,
  Month.May,
  Month.June,
  Month.July,
  Month.August,
  Month.September,
  Month.October,
  Month.November,
  Month.December,
];

/** A date to look for, and which occasions on it are due. */
export interface DueTarget {
  month: Month;
  day: number;
  /** null = on the day (any occasion); N = heads-up for occasions with remindDaysBefore = N. */
  daysBefore: number | null;
}

/** An occasion that needs an SMS today. */
export interface DueItem {
  userId: string;
  name: string;
  occasionType: OccasionType;
  month: Month;
  day: number;
  /** null = the occasion is today; N = it is N days away (heads-up). */
  daysBefore: number | null;
}

type DueOccasionRow = Omit<DueItem, 'daysBefore'> & { remindDaysBefore: number | null };

const isLeapYear = (year: number): boolean =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

const addDaysUTC = (date: Date, days: number): Date =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days));

/**
 * The dates to look for on `today`. Date rolls over months and years for us,
 * e.g. Dec 25 + 14 days = Jan 8.
 */
export function getDueTargets(today: Date): DueTarget[] {
  const targets: DueTarget[] = [];

  const addTarget = (date: Date, daysBefore: number | null) => {
    const month = MONTHS[date.getUTCMonth()];
    const day = date.getUTCDate();
    targets.push({ month, day, daysBefore });

    // P7: in non-leap years, Feb 29 occasions are treated as Feb 28.
    if (month === Month.February && day === 28 && !isLeapYear(date.getUTCFullYear())) {
      targets.push({ month, day: 29, daysBefore });
    }
  };

  addTarget(today, null);
  for (const days of REMINDER_OPTIONS) {
    addTarget(addDaysUTC(today, days), days);
  }

  return targets;
}

/** Prisma filter matching every occasion due for the given targets (one query). */
export function buildDueWhere(targets: DueTarget[]): Prisma.OccasionWhereInput {
  return {
    OR: targets.map(({ month, day, daysBefore }) =>
      daysBefore === null ? { month, day } : { month, day, remindDaysBefore: daysBefore },
    ),
  };
}

/** Label each fetched occasion as on-the-day or heads-up, using the target it matched. */
export function labelDueOccasions(rows: DueOccasionRow[], targets: DueTarget[]): DueItem[] {
  const items: DueItem[] = [];

  for (const { remindDaysBefore, ...occasion } of rows) {
    const target = targets.find(
      (t) =>
        t.month === occasion.month &&
        t.day === occasion.day &&
        (t.daysBefore === null || t.daysBefore === remindDaysBefore),
    );
    if (target) {
      items.push({ ...occasion, daysBefore: target.daysBefore });
    }
  }

  return items;
}

/** Fetch and label everything due on `today`, across all users. */
export async function findDueOccasions(prisma: PrismaClient, today: Date): Promise<DueItem[]> {
  const targets = getDueTargets(today);
  const rows = await prisma.occasion.findMany({
    where: buildDueWhere(targets),
    select: {
      userId: true,
      name: true,
      occasionType: true,
      month: true,
      day: true,
      remindDaysBefore: true,
    },
  });
  return labelDueOccasions(rows, targets);
}

export function groupByUser(items: DueItem[]): Map<string, DueItem[]> {
  const byUser = new Map<string, DueItem[]>();
  for (const item of items) {
    const list = byUser.get(item.userId) ?? [];
    list.push(item);
    byUser.set(item.userId, list);
  }
  return byUser;
}

const formatHeadsUp = ({ name, occasionType, month, day, daysBefore }: DueItem): string => {
  // P13: a 1-day lead time reads "tomorrow".
  const when = daysBefore === 1 ? 'tomorrow' : `in ${daysBefore} days`;
  // P12: "Mum's birthday in 3 days (March 10)"
  return `${name}'s ${occasionType.toLowerCase()} ${when} (${month} ${day})`;
};

/**
 * One combined SMS per user per day (P6): on-the-day occasions grouped by type,
 * then a "Coming up:" section with the heads-ups, soonest first.
 */
export function buildMessage(items: DueItem[]): string {
  const parts: string[] = [];

  const todayByType = new Map<OccasionType, string[]>();
  for (const item of items.filter((i) => i.daysBefore === null)) {
    const names = todayByType.get(item.occasionType) ?? [];
    names.push(item.name);
    todayByType.set(item.occasionType, names);
  }
  for (const [occasionType, names] of todayByType) {
    parts.push(`These lovely people have their ${occasionType.toLowerCase()} today!\n${names.join(', ')}`);
  }

  const upcoming = items
    .filter((i) => i.daysBefore !== null)
    .sort((a, b) => a.daysBefore! - b.daysBefore! || a.name.localeCompare(b.name));
  if (upcoming.length > 0) {
    parts.push(['Coming up:', ...upcoming.map(formatHeadsUp)].join('\n'));
  }

  return parts.join('\n\n');
}

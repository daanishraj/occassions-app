import { Month, OccasionType } from "@prisma/client";
import {
  buildDueWhere,
  buildMessage,
  DueItem,
  getDueTargets,
  groupByUser,
  labelDueOccasions,
} from "@/scripts/utils/due-occasions";

const utc = (isoDate: string) => new Date(`${isoDate}T00:00:00Z`);

const item = (overrides: Partial<DueItem>): DueItem => ({
  userId: "user-1",
  name: "Mum",
  occasionType: OccasionType.Birthday,
  month: Month.March,
  day: 10,
  daysBefore: null,
  ...overrides,
});

describe("getDueTargets", () => {
  it("returns today (any occasion) plus today + 1/3/7/14 days", () => {
    expect(getDueTargets(utc("2027-03-09"))).toEqual([
      { month: Month.March, day: 9, daysBefore: null },
      { month: Month.March, day: 10, daysBefore: 1 },
      { month: Month.March, day: 12, daysBefore: 3 },
      { month: Month.March, day: 16, daysBefore: 7 },
      { month: Month.March, day: 23, daysBefore: 14 },
    ]);
  });

  it("rolls over into the next month", () => {
    expect(getDueTargets(utc("2027-04-28"))).toContainEqual({ month: Month.May, day: 5, daysBefore: 7 });
  });

  it("rolls over into the next year (Dec 25 + 14 days = Jan 8)", () => {
    expect(getDueTargets(utc("2027-12-25"))).toContainEqual({ month: Month.January, day: 8, daysBefore: 14 });
  });

  describe("Feb 29 occasions (treated as Feb 28 in non-leap years)", () => {
    it("on Feb 28 of a non-leap year, also matches Feb 29 occasions on the day", () => {
      const targets = getDueTargets(utc("2027-02-28"));
      expect(targets).toContainEqual({ month: Month.February, day: 28, daysBefore: null });
      expect(targets).toContainEqual({ month: Month.February, day: 29, daysBefore: null });
    });

    it("3 days before Feb 28 of a non-leap year, also matches Feb 29 heads-ups", () => {
      expect(getDueTargets(utc("2027-02-25"))).toContainEqual({ month: Month.February, day: 29, daysBefore: 3 });
    });

    it("in a leap year, Feb 28 does not match Feb 29 (it has its own day)", () => {
      const targets = getDueTargets(utc("2028-02-28"));
      expect(targets).not.toContainEqual(expect.objectContaining({ month: Month.February, day: 29, daysBefore: null }));
      expect(getDueTargets(utc("2028-02-29"))).toContainEqual({ month: Month.February, day: 29, daysBefore: null });
    });

    it("uses the target date's year, not today's (Feb 2028 is a leap year)", () => {
      // Feb 15, 2028 + 14 = Feb 29, 2028: a real date, no aliasing needed.
      expect(getDueTargets(utc("2028-02-15"))).toContainEqual({ month: Month.February, day: 29, daysBefore: 14 });
    });
  });
});

describe("buildDueWhere", () => {
  it("matches on-the-day by date only, heads-ups by date AND lead time", () => {
    expect(
      buildDueWhere([
        { month: Month.March, day: 9, daysBefore: null },
        { month: Month.March, day: 12, daysBefore: 3 },
      ]),
    ).toEqual({
      OR: [
        { month: Month.March, day: 9 },
        { month: Month.March, day: 12, remindDaysBefore: 3 },
      ],
    });
  });
});

describe("labelDueOccasions", () => {
  const targets = getDueTargets(utc("2027-03-09"));
  const row = (overrides: object) => ({
    userId: "user-1",
    name: "Mum",
    occasionType: OccasionType.Birthday,
    month: Month.March,
    day: 9,
    remindDaysBefore: null,
    ...overrides,
  });

  it("labels an occasion on today's date as on-the-day, whatever its reminder setting", () => {
    expect(labelDueOccasions([row({ remindDaysBefore: 7 })], targets)).toEqual([
      expect.objectContaining({ name: "Mum", daysBefore: null }),
    ]);
  });

  it("labels a matching future occasion as a heads-up with its lead time", () => {
    expect(labelDueOccasions([row({ day: 12, remindDaysBefore: 3 })], targets)).toEqual([
      expect.objectContaining({ day: 12, daysBefore: 3 }),
    ]);
  });

  it("drops a row whose lead time does not match the date", () => {
    expect(labelDueOccasions([row({ day: 12, remindDaysBefore: 7 })], targets)).toEqual([]);
  });
});

describe("groupByUser", () => {
  it("groups items by userId", () => {
    const grouped = groupByUser([
      item({ userId: "a", name: "Mum" }),
      item({ userId: "b", name: "Sam" }),
      item({ userId: "a", name: "Dad" }),
    ]);
    expect(grouped.get("a")?.map((i) => i.name)).toEqual(["Mum", "Dad"]);
    expect(grouped.get("b")?.map((i) => i.name)).toEqual(["Sam"]);
  });
});

describe("buildMessage", () => {
  it("on-the-day only: groups names by occasion type", () => {
    expect(
      buildMessage([
        item({ name: "Mum" }),
        item({ name: "Priya & Tom", occasionType: OccasionType.Anniversary }),
        item({ name: "Sam" }),
      ]),
    ).toBe(
      "These lovely people have their birthday today!\nMum, Sam\n\n" +
        "These lovely people have their anniversary today!\nPriya & Tom",
    );
  });

  it("heads-up only: 'Coming up' with lead time and date", () => {
    expect(buildMessage([item({ name: "Mum", month: Month.March, day: 10, daysBefore: 3 })])).toBe(
      "Coming up:\nMum's birthday in 3 days (March 10)",
    );
  });

  it("says 'tomorrow' for a 1-day lead time", () => {
    expect(buildMessage([item({ daysBefore: 1 })])).toBe("Coming up:\nMum's birthday tomorrow (March 10)");
  });

  it("combined: today first, then heads-ups sorted soonest first", () => {
    expect(
      buildMessage([
        item({ name: "Grandpa", month: Month.March, day: 23, daysBefore: 14 }),
        item({ name: "Dad", month: Month.March, day: 9, daysBefore: null }),
        item({ name: "Priya & Tom", occasionType: OccasionType.Anniversary, month: Month.March, day: 16, daysBefore: 7 }),
        item({ name: "Mum", month: Month.March, day: 12, daysBefore: 3 }),
      ]),
    ).toBe(
      "These lovely people have their birthday today!\nDad\n\n" +
        "Coming up:\n" +
        "Mum's birthday in 3 days (March 12)\n" +
        "Priya & Tom's anniversary in 7 days (March 16)\n" +
        "Grandpa's birthday in 14 days (March 23)",
    );
  });
});

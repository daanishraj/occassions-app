import { findDueOccasions } from "@/scripts/utils/due-occasions";
import { Month, OccasionType, PrismaClient } from "@prisma/client";

// Runs the real one-query lookup against the test database.
describe("findDueOccasions (test DB)", () => {
  const prisma = new PrismaClient();
  const userId = "due-occasions-test-user";
  const utc = (isoDate: string) => new Date(`${isoDate}T00:00:00Z`);

  const due = async (isoDate: string) =>
    (await findDueOccasions(prisma, utc(isoDate)))
      .filter((i) => i.userId === userId)
      .map(({ name, daysBefore }) => ({ name, daysBefore }))
      .sort((a, b) => a.name.localeCompare(b.name));

  beforeAll(async () => {
    await prisma.occasion.deleteMany({ where: { userId } });
    const birthday = { userId, occasionType: OccasionType.Birthday };
    await prisma.occasion.createMany({
      data: [
        { ...birthday, name: "Dad", month: Month.March, day: 9, remindDaysBefore: null },
        { ...birthday, name: "Mum", month: Month.March, day: 12, remindDaysBefore: 3 },
        { ...birthday, name: "Sam", month: Month.March, day: 12, remindDaysBefore: null },
        { ...birthday, name: "Alex", month: Month.March, day: 12, remindDaysBefore: 7 },
        { ...birthday, name: "Grandpa", month: Month.January, day: 8, remindDaysBefore: 14 },
        { ...birthday, name: "Leap", month: Month.February, day: 29, remindDaysBefore: 3 },
      ],
    });
  });

  afterAll(async () => {
    await prisma.occasion.deleteMany({ where: { userId } });
    await prisma.$disconnect();
  });

  it("Mar 9: Dad on the day, Mum's 3-day heads-up; not Sam (no reminder) or Alex (wrong lead time)", async () => {
    expect(await due("2027-03-09")).toEqual([
      { name: "Dad", daysBefore: null },
      { name: "Mum", daysBefore: 3 },
    ]);
  });

  it("Mar 12: everyone on that date gets the on-the-day text, reminder or not", async () => {
    expect(await due("2027-03-12")).toEqual([
      { name: "Alex", daysBefore: null },
      { name: "Mum", daysBefore: null },
      { name: "Sam", daysBefore: null },
    ]);
  });

  it("Dec 25: 14-day heads-up for a Jan 8 birthday (year wrap)", async () => {
    expect(await due("2027-12-25")).toEqual([{ name: "Grandpa", daysBefore: 14 }]);
  });

  it("Feb 25 of a non-leap year: 3-day heads-up for a Feb 29 birthday (treated as Feb 28)", async () => {
    expect(await due("2027-02-25")).toEqual([{ name: "Leap", daysBefore: 3 }]);
  });

  it("Feb 28 of a non-leap year: Feb 29 birthday gets its on-the-day text", async () => {
    expect(await due("2027-02-28")).toEqual([{ name: "Leap", daysBefore: null }]);
  });

  it("Feb 28 of a leap year: nothing for Feb 29 yet", async () => {
    expect(await due("2028-02-28")).toEqual([]);
  });
});

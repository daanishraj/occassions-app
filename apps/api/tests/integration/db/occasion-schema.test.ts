import { Month, OccasionType, PrismaClient } from "@prisma/client";
import { TEST_USER_ID } from "../../helpers/constants";

// Verifies the advance-reminders migration: the remindDaysBefore column
// and the (month, day) index used by the daily notifications script.
describe("Occasion table schema", () => {
  const prisma = new PrismaClient();

  const baseOccasion = {
    userId: TEST_USER_ID,
    name: "Schema Test",
    occasionType: OccasionType.Birthday,
    month: Month.March,
    day: 10,
  };

  afterAll(async () => {
    await prisma.occasion.deleteMany({ where: { name: "Schema Test" } });
    await prisma.$disconnect();
  });

  describe("remindDaysBefore column", () => {
    it("exists as a nullable integer", async () => {
      const columns = await prisma.$queryRaw<Array<{ data_type: string; is_nullable: string }>>`
        SELECT data_type, is_nullable
        FROM information_schema.columns
        WHERE table_name = 'Occasion' AND column_name = 'remindDaysBefore'
      `;

      expect(columns).toHaveLength(1);
      expect(columns[0].data_type).toBe("integer");
      expect(columns[0].is_nullable).toBe("YES");
    });

    it("defaults to null when not provided (no reminder)", async () => {
      const occasion = await prisma.occasion.create({ data: baseOccasion });

      expect(occasion.remindDaysBefore).toBeNull();
    });

    it("stores a lead time and can be cleared back to null", async () => {
      const created = await prisma.occasion.create({
        data: { ...baseOccasion, remindDaysBefore: 3 },
      });
      expect(created.remindDaysBefore).toBe(3);

      const cleared = await prisma.occasion.update({
        where: { id: created.id },
        data: { remindDaysBefore: null },
      });
      expect(cleared.remindDaysBefore).toBeNull();
    });
  });

  describe("indexes", () => {
    it("has a composite index on (month, day)", async () => {
      // Index columns in order, read from the Postgres catalog.
      const columns = await prisma.$queryRaw<Array<{ column_name: string }>>`
        SELECT a.attname AS column_name
        FROM pg_index i
        JOIN pg_class c ON c.oid = i.indexrelid
        JOIN unnest(i.indkey) WITH ORDINALITY AS k(attnum, position) ON true
        JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
        WHERE c.relname = 'Occasion_month_day_idx'
        ORDER BY k.position
      `;

      expect(columns.map((c) => c.column_name)).toEqual(["month", "day"]);
    });
  });
});

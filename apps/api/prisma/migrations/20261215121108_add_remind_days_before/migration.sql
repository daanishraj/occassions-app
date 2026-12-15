-- AlterTable
ALTER TABLE "Occasion" ADD COLUMN     "remindDaysBefore" INTEGER;

-- CreateIndex
CREATE INDEX "Occasion_month_day_idx" ON "Occasion"("month", "day");

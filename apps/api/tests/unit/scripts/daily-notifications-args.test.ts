import { parseCliArgs } from "@/scripts/daily-notifications";

describe("parseCliArgs", () => {
  const now = new Date("2026-12-15T09:00:00Z");

  it("defaults to today, real sends, all users (unchanged behaviour)", () => {
    expect(parseCliArgs(["node", "script", "--run-daily-notifications"], now)).toEqual({
      today: now,
      dryRun: false,
      onlyUserId: undefined,
    });
  });

  it("reads --dry-run, --date and --user", () => {
    expect(parseCliArgs(["--dry-run", "--date=2027-03-09", "--user=user_abc"], now)).toEqual({
      today: new Date("2027-03-09T00:00:00Z"),
      dryRun: true,
      onlyUserId: "user_abc",
    });
  });

  it("rejects a badly formatted date", () => {
    expect(() => parseCliArgs(["--date=09-03-2027"], now)).toThrow(/expected YYYY-MM-DD/);
  });

  it("rejects a date that does not exist", () => {
    expect(() => parseCliArgs(["--date=2027-02-30"], now)).toThrow(/not a real calendar date/);
  });
});

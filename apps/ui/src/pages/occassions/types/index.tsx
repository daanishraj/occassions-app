import { Month, OccasionType, REMINDER_OPTIONS } from "@occasions/types";

export const selectMonthOptions : string[] = Object.values(Month) as string[]

export const selectDayOptions = Array.from({ length: 31 }, (_, index) => String(index + 1));

export const selectOccassionOptions: string[] = Object.values(OccasionType) as string[];

// Advance reminders. Mantine Select values are strings, so "no reminder" is "none".
export const NO_REMINDER = "none";

/** "1 day before", "3 days before", or "–" when no reminder is set. */
export const formatReminder = (remindDaysBefore: number | null | undefined): string => {
  if (remindDaysBefore == null) return "–";
  return `${remindDaysBefore} ${remindDaysBefore === 1 ? "day" : "days"} before`;
};

export const selectReminderOptions = [
  { value: NO_REMINDER, label: "None" },
  ...REMINDER_OPTIONS.map((days) => ({ value: String(days), label: formatReminder(days) })),
];

/** Select value <-> API value. */
export const reminderToSelectValue = (remindDaysBefore: number | null | undefined): string =>
  remindDaysBefore == null ? NO_REMINDER : String(remindDaysBefore);

export const selectValueToReminder = (value: string | null): number | null =>
  value == null || value === NO_REMINDER ? null : Number(value);

export const REMINDER_FIELD_LABEL = "Remind me in advance";
export const REMINDER_FIELD_DESCRIPTION = "You'll also get a text on the day itself.";

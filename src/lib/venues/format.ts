const jst = { timeZone: "Asia/Tokyo", hourCycle: "h23" } as const;

export const venueDateTime = new Intl.DateTimeFormat("ja-JP", {
  ...jst,
  dateStyle: "medium",
  timeStyle: "short",
});

export const venueDay = new Intl.DateTimeFormat("ja-JP", {
  ...jst,
  month: "long",
  day: "numeric",
  weekday: "short",
});

export const venueTime = new Intl.DateTimeFormat("ja-JP", {
  ...jst,
  timeStyle: "short",
});

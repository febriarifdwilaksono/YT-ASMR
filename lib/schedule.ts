/** Next publish slot at `hour`:00 in time zone `tz` (default 21:00 America/New_York), at least 1h from now. Shared by server and UI. */
export function nextPrimeTime(hour = 21, tz = "America/New_York", from = new Date()) {
  for (let d = 0; d < 3; d++) {
    const day = new Date(from.getTime() + d * 864e5);
    const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(day);
    // find the UTC instant whose wall-clock in tz is ymd hour:00
    const guess = new Date(`${ymd}T${String(hour).padStart(2, "0")}:00:00Z`);
    const offH = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(guess)) - hour;
    const at = new Date(guess.getTime() - offH * 36e5);
    if (at.getTime() - from.getTime() > 36e5) return at;
  }
  return new Date(from.getTime() + 864e5);
}

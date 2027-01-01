/** The slots offered to customers, and reading a chosen one back for the admin. */
import { parseMeetingSlot, todayInWib, upcomingMeetingSlots, wibDateTime } from "../src/lib/meetingSlots";

let failures = 0;
const check = (name: string, pass: boolean, detail: unknown = "") => {
  console.log(`  ${pass ? "ok   " : "FAIL "} ${name}${pass ? "" : ` ${JSON.stringify(detail)}`}`);
  if (!pass) failures += 1;
};

// Friday 1 January 2027, 23:42 in Jakarta.
const friday = new Date("2027-01-01T16:42:00Z");
const slots = upcomingMeetingSlots(friday);
check("weekend is skipped", slots[0].id === "Senin, 4 Januari 2027 - Pagi (09:00 - 11:00 WIB)", slots[0]);
check("English label names the same slot", slots[0].en === "Monday, January 4, 2027 - Morning (09:00 - 11:00 GMT+7)", slots[0]);
check("nine slots over five working days", slots.length === 9 && slots[8].id.startsWith("Jumat, 8 Januari 2027"), slots);

// 17:30 UTC on Sunday is already Monday in Jakarta, so the first offer is Tuesday.
const mondayInJakarta = new Date("2027-01-03T17:30:00Z");
check("today is taken in WIB", todayInWib(mondayInJakarta) === "2027-01-04", todayInWib(mondayInJakarta));
check("offers start tomorrow in WIB", upcomingMeetingSlots(mondayInJakarta)[0].id.startsWith("Selasa, 5 Januari 2027"));

// Every day of a year: each offer reads back to a future weekday that matches its label.
const DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const wrong: string[] = [];
for (let day = 0; day < 366; day += 1) {
  const now = new Date(friday.getTime() + day * 86_400_000);
  for (const { id } of upcomingMeetingSlots(now)) {
    const slot = parseMeetingSlot(id);
    const weekday = slot && DAYS[new Date(`${slot.date}T00:00:00Z`).getUTCDay()];
    if (!slot || !id.startsWith(`${weekday},`) || new Date(wibDateTime(slot.date, slot.time)) <= now) wrong.push(id);
  }
}
check("every offer reads back to its own future date", wrong.length === 0, wrong.slice(0, 3));

const old = parseMeetingSlot("Selasa, 14 Juli 2026 - Sore (15:30 - 17:00 WIB)");
check("an already saved preference is read", old?.date === "2026-07-14" && old.time === "15:30", old);
check("a label without a year is not guessed", parseMeetingSlot("Kamis, 9 Juli - Pagi") === null);

if (failures) process.exit(1);
console.log("All meeting slot checks passed.");

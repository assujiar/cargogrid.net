/**
 * The meeting slots a customer can prefer in the questionnaire, and the reading
 * of a saved preference back into a date and time for the admin.
 *
 * A preference is stored as its Indonesian label, for example
 * "Senin, 13 Juli 2026 - Pagi (09:00 - 11:00 WIB)", so both directions live here.
 * All times are WIB (UTC+7, no daylight saving).
 */

const DAYS = {
  id: ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"],
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
};
const MONTHS = {
  id: ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};

const MORNING = { id: "Pagi", en: "Morning" };
const AFTERNOON = { id: "Siang", en: "Afternoon" };
const LATE_AFTERNOON = { id: "Sore", en: "Late Afternoon" };

/** Sessions offered per weekday, 1 = Monday. Friday morning is left out for Friday prayers. */
const SESSIONS: Record<number, { part: { id: string; en: string }; hours: string }[]> = {
  1: [{ part: MORNING, hours: "09:00 - 11:00" }, { part: AFTERNOON, hours: "13:30 - 15:30" }],
  2: [{ part: MORNING, hours: "09:30 - 11:30" }, { part: LATE_AFTERNOON, hours: "15:30 - 17:00" }],
  3: [{ part: MORNING, hours: "10:00 - 12:00" }, { part: AFTERNOON, hours: "14:00 - 16:00" }],
  4: [{ part: MORNING, hours: "09:00 - 11:00" }, { part: AFTERNOON, hours: "13:30 - 15:30" }],
  5: [{ part: AFTERNOON, hours: "14:00 - 16:00" }],
};

const DAY_MS = 24 * 60 * 60 * 1000;
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/** A date whose UTC fields read as the wall clock in WIB. */
const toWib = (date: Date) => new Date(date.getTime() + WIB_OFFSET_MS);

/** Today's date in WIB as YYYY-MM-DD, whatever the device's time zone. */
export const todayInWib = (now = new Date()) => toWib(now).toISOString().slice(0, 10);

/** The sessions on the next five working days, starting tomorrow. Public holidays are not known here. */
export function upcomingMeetingSlots(now = new Date()): { id: string; en: string }[] {
  const slots: { id: string; en: string }[] = [];
  const today = toWib(now);
  for (let ahead = 1, workingDays = 0; workingDays < 5; ahead += 1) {
    const day = new Date(today.getTime() + ahead * DAY_MS);
    const sessions = SESSIONS[day.getUTCDay()];
    if (!sessions) continue;
    workingDays += 1;
    const [weekday, date, month, year] = [day.getUTCDay(), day.getUTCDate(), day.getUTCMonth(), day.getUTCFullYear()];
    for (const { part, hours } of sessions) {
      slots.push({
        id: `${DAYS.id[weekday]}, ${date} ${MONTHS.id[month]} ${year} - ${part.id} (${hours} WIB)`,
        en: `${DAYS.en[weekday]}, ${MONTHS.en[month]} ${date}, ${year} - ${part.en} (${hours} GMT+7)`,
      });
    }
  }
  return slots;
}

/** The start of a saved preference, or null when its label does not name a full date and time. */
export function parseMeetingSlot(label: string): { date: string; time: string } | null {
  const match = label.match(/(\d{1,2}) (\p{L}+) (\d{4}).*?\((\d{2}:\d{2})/u);
  const month = match ? MONTHS.id.indexOf(match[2]) : -1;
  if (!match || month < 0) return null;
  return { date: `${match[3]}-${String(month + 1).padStart(2, "0")}-${match[1].padStart(2, "0")}`, time: match[4] };
}

/** A date and time picked in WIB, as the ISO string that is stored. */
export const wibDateTime = (date: string, time: string) => `${date}T${time}:00+07:00`;

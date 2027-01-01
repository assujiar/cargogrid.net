/**
 * Turns queued events into the text an admin reads on a lock screen.
 * No runtime imports, so e2e/push.smoke.ts can exercise it directly.
 */

export interface PushEvent {
  id: string;
  kind: "inquiry_new" | "questionnaire_done" | "tool_lead_new";
  data: { id?: string; name?: string; company?: string; role?: string; phone?: string; tool?: string };
}

/** What public/admin-sw.js receives. */
export interface PushMessage {
  title: string;
  body: string;
  /** Same-origin path opened when the notification is tapped. */
  url: string;
  /** Notifications sharing a tag replace each other, so a retry never doubles. */
  tag: string;
}

/** Above this many at once, one summary is kinder than a buzzing phone. */
const MAX_INDIVIDUAL = 3;

const clip = (value: string | undefined, max: number): string => {
  const text = (value || "").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

const join = (...parts: string[]): string => parts.filter(Boolean).join(" · ");

function toMessage({ id, kind, data }: PushEvent): PushMessage {
  const company = clip(data.company, 60) || "Tanpa nama perusahaan";
  const name = clip(data.name, 60);
  const url = data.id ? `/admin?inquiry=${encodeURIComponent(data.id)}` : "/admin";

  if (kind === "questionnaire_done") {
    return { title: `Kuesioner selesai: ${company}`, body: join(name, "Siap dijadwalkan meeting"), url, tag: id };
  }
  if (kind === "tool_lead_new") {
    // The portal has no screen for calculator leads, so the phone number has to
    // be in the notification itself to be of any use.
    return {
      title: `Kontak baru dari kalkulator: ${company}`,
      body: join(name, clip(data.phone, 40), clip(data.tool, 60)),
      url: "/admin",
      tag: id,
    };
  }
  return { title: `Lead baru: ${company}`, body: join(name, clip(data.role, 60)), url, tag: id };
}

export function buildMessages(events: PushEvent[]): PushMessage[] {
  if (events.length <= MAX_INDIVIDUAL) return events.map(toMessage);
  const companies = Array.from(new Set(events.map((e) => clip(e.data.company, 40)).filter(Boolean)));
  const rest = companies.length - 3;
  return [{
    title: `${events.length} aktivitas baru di CargoGrid`,
    body: companies.slice(0, 3).join(", ") + (rest > 0 ? `, dan ${rest} lainnya` : ""),
    url: "/admin",
    tag: events[0].id,
  }];
}

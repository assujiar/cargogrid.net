/**
 * Sends admin push notifications over the Web Push standard (RFC 8030 + VAPID).
 *
 * One protocol covers all three targets: desktop browsers, Chrome on Android,
 * and iPhone once the portal is on the Home Screen. There is no Firebase or
 * Apple developer account behind it, only our own VAPID key pair.
 *
 * Events come from the admin_push_events table, see
 * supabase_push_notifications_migration.sql.
 */

import { sendNotification } from "web-push";
import { getWorkerSupabase } from "../email/auth";
import { buildMessages, type PushEvent, type PushMessage } from "./message";

const clean = (value: string | undefined): string => (value || "").trim().replace(/^["']|["']$/g, "");

interface VapidDetails {
  subject: string;
  publicKey: string;
  privateKey: string;
}

export function getVapidDetails(): VapidDetails | null {
  const publicKey = clean(process.env.VAPID_PUBLIC_KEY);
  const privateKey = clean(process.env.VAPID_PRIVATE_KEY);
  if (!publicKey || !privateKey) return null;
  // Apple rejects the whole request if this is not a real mailto: or https: URL.
  return { subject: clean(process.env.VAPID_SUBJECT) || "mailto:service@cargogrid.net", publicKey, privateKey };
}

export interface PushTarget {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface DeliveryReport {
  ok: string[];
  /** The browser unsubscribed or was uninstalled; the row can go. */
  gone: string[];
  failed: string[];
}

/** Sends every message to every device and sorts the devices by outcome. */
export async function deliver(targets: PushTarget[], messages: PushMessage[]): Promise<DeliveryReport> {
  const report: DeliveryReport = { ok: [], gone: [], failed: [] };
  const vapidDetails = getVapidDetails();
  if (!vapidDetails) {
    report.failed = targets.map((t) => t.id);
    return report;
  }

  await Promise.all(targets.map(async (target) => {
    const subscription = { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } };
    const outcomes = await Promise.allSettled(messages.map((message) =>
      sendNotification(subscription, JSON.stringify(message), {
        vapidDetails,
        // A phone that was off overnight still gets it in the morning.
        TTL: 24 * 60 * 60,
        urgency: "high",
        timeout: 8000,
      }),
    ));

    const errors = outcomes.flatMap((o) => (o.status === "rejected" ? [o.reason] : []));
    if (errors.length === 0) {
      report.ok.push(target.id);
    } else if (errors.some((e) => e?.statusCode === 404 || e?.statusCode === 410)) {
      report.gone.push(target.id);
    } else {
      report.failed.push(target.id);
      console.warn("Push delivery failed:", errors[0]?.statusCode ?? "", errors[0]?.body || errors[0]?.message);
    }
  }));

  return report;
}

/**
 * Sends whatever is waiting. Never throws and never blocks a lead: callers sit
 * right after a successful insert, and a missed notification costs far less
 * than a failed form.
 */
export async function flushAdminPush(): Promise<void> {
  try {
    const secret = clean(process.env.EMAIL_WORKER_SECRET);
    const supabase = getWorkerSupabase();
    // Checked before claiming, so events wait rather than burn their attempts
    // on a deployment that is not configured to send.
    if (!secret || !supabase || !getVapidDetails()) return;

    const { data: claimed, error } = await supabase.rpc("claim_admin_push_events", { p_secret: secret });
    if (error) throw new Error(error.message);
    const events = (claimed || []) as PushEvent[];
    if (events.length === 0) return;

    const { data: targets, error: targetError } = await supabase.rpc("get_admin_push_targets", { p_secret: secret });
    if (targetError) throw new Error(targetError.message);

    const report = await deliver((targets || []) as PushTarget[], buildMessages(events));

    // Retried only when it reached nobody. Retrying after a partial success
    // would notify the devices that already got it a second time.
    const settled = report.ok.length > 0 || report.failed.length === 0;
    const { error: reportError } = await supabase.rpc("report_admin_push", {
      p_secret: secret,
      p_sent_events: settled ? events.map((e) => e.id) : [],
      p_ok_devices: report.ok,
      p_gone_devices: report.gone,
    });
    if (reportError) throw new Error(reportError.message);
  } catch (err) {
    console.warn("Admin push failed (non-blocking):", (err as Error)?.message || err);
  }
}

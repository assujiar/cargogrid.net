import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/src/lib/email/auth";
import { deliver, getVapidDetails, type PushTarget } from "@/src/lib/push/server";

export const runtime = "nodejs";

/** Sends a test notification to the signed-in admin's own devices. */
export async function POST(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin.ok) return NextResponse.json({ error: admin.error }, { status: admin.status });
  if (!getVapidDetails()) {
    return NextResponse.json({ error: "Kunci VAPID belum dipasang di server." }, { status: 503 });
  }

  // Runs as the admin, so RLS limits this to their own rows.
  const { supabase } = admin.ctx;
  const { data, error } = await supabase.from("admin_push_subscriptions").select("id, endpoint, p256dh, auth");
  if (error) return NextResponse.json({ error: error.message }, { status: 502 });

  const report = await deliver((data || []) as PushTarget[], [{
    title: "Notifikasi CargoGrid aktif",
    body: "Ini notifikasi percobaan. Lead baru akan muncul seperti ini.",
    url: "/admin",
    tag: "cargogrid-test",
  }]);
  if (report.gone.length > 0) await supabase.from("admin_push_subscriptions").delete().in("id", report.gone);

  return NextResponse.json({ sent: report.ok.length, gone: report.gone.length, failed: report.failed.length });
}

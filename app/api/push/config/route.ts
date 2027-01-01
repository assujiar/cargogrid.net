import { NextResponse } from "next/server";
import { getVapidDetails } from "@/src/lib/push/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The VAPID public key, which every browser needs before it can subscribe and
 * which is public by design. Served at runtime rather than as a NEXT_PUBLIC_
 * variable so that rotating the pair cannot leave an old key in the bundle.
 */
export async function GET() {
  const vapid = getVapidDetails();
  const ready = Boolean(vapid && process.env.EMAIL_WORKER_SECRET);
  return NextResponse.json({ ready, publicKey: vapid?.publicKey ?? null });
}

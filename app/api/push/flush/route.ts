import { after, NextResponse } from "next/server";
import { flushAdminPush } from "@/src/lib/push/server";

export const runtime = "nodejs";

/**
 * "Something may be waiting, go and look."
 *
 * Called by the questionnaire, which writes to Supabase from the browser. It is
 * public on purpose and safe to be: it takes no input and returns nothing, and
 * the text of every notification comes from the database. The most a stranger
 * can do here is make a real notification arrive sooner.
 */
export async function POST() {
  after(flushAdminPush);
  return new NextResponse(null, { status: 202 });
}

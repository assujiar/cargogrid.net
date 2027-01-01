/**
 * Browser side of admin push notifications: is this device able to receive
 * them, is it currently registered, and turning it on or off.
 */

import { supabase } from "../supabase";
import { getAccessToken } from "../email/marketingClient";

/**
 * on          this device receives notifications
 * off         it could, but has not been enabled
 * denied      the user blocked notifications, which only they can undo
 * needs-home  iPhone or iPad in a normal tab: Apple only allows push from an
 *             app on the Home Screen, so the API does not exist here yet
 * unsupported no push support at all
 */
export type PushState = "on" | "off" | "denied" | "needs-home" | "unsupported";

export interface PushDevice {
  id: string;
  endpoint: string;
  device_label: string;
  created_at: string;
  last_sent_at: string | null;
}

const SW_URL = "/admin-sw.js";
const SW_SCOPE = "/admin";

const isIos = (): boolean =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  // iPadOS reports itself as a Mac; the touch points give it away.
  (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

const isSupported = (): boolean =>
  "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function deviceLabel(): string {
  const ua = navigator.userAgent;
  const device = /iPhone/.test(ua) ? "iPhone"
    : isIos() ? "iPad"
    : /Android/.test(ua) ? "Android"
    : /Windows/.test(ua) ? "Windows"
    : /Mac/.test(ua) ? "Mac"
    : "Komputer";
  const browser = /Edg/.test(ua) ? "Edge"
    : /OPR\//.test(ua) ? "Opera"
    : /SamsungBrowser/.test(ua) ? "Samsung Internet"
    : /Firefox|FxiOS/.test(ua) ? "Firefox"
    : /Chrome|CriOS/.test(ua) ? "Chrome"
    : "Safari";
  return `${device} · ${browser}`;
}

function decodeKey(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64url.length / 4) * 4, "=");
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration(SW_SCOPE);
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/**
 * Not navigator.serviceWorker.ready: that waits for a worker controlling *this*
 * page, and the portal also opens at /#admin, which is outside the scope.
 */
async function activeRegistration(): Promise<ServiceWorkerRegistration> {
  const registration = await navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE });
  const worker = registration.installing || registration.waiting;
  if (!registration.active && worker) {
    await new Promise<void>((resolve, reject) => {
      worker.addEventListener("statechange", () => {
        if (worker.state === "activated") resolve();
        if (worker.state === "redundant") reject(new Error("Service worker gagal dipasang."));
      });
    });
  }
  return registration;
}

async function save(subscription: PushSubscription): Promise<void> {
  const { keys } = subscription.toJSON();
  const { error } = await supabase.rpc("save_admin_push_subscription", {
    p_endpoint: subscription.endpoint, p_p256dh: keys?.p256dh, p_auth: keys?.auth, p_device_label: deviceLabel(),
  });
  if (error) throw new Error(error.message);
}

export async function getServerConfig(): Promise<{ ready: boolean; publicKey: string | null }> {
  const response = await fetch("/api/push/config");
  if (!response.ok) throw new Error("Server notifikasi tidak bisa dihubungi.");
  return response.json();
}

export async function listDevices(): Promise<PushDevice[]> {
  const { data, error } = await supabase
    .from("admin_push_subscriptions")
    .select("id, endpoint, device_label, created_at, last_sent_at")
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []) as PushDevice[];
}

export async function getThisEndpoint(): Promise<string | null> {
  return isSupported() ? (await currentSubscription())?.endpoint ?? null : null;
}

export async function getPushState(devices: PushDevice[]): Promise<PushState> {
  if (!isSupported()) return isIos() ? "needs-home" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  // Both halves have to agree. A browser subscription with no row is a device
  // that believes it is on and will never receive anything.
  const endpoint = await getThisEndpoint();
  return endpoint && devices.some((d) => d.endpoint === endpoint) ? "on" : "off";
}

/** Must run from a click: browsers ignore a permission request otherwise. */
export async function enablePush(publicKey: string): Promise<void> {
  // First, before any other await, or Safari no longer counts it as the click.
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Izin notifikasi tidak diberikan.");

  const registration = await activeRegistration();
  // A subscription is tied to the key it was made with, so one left over from a
  // previous key pair would be accepted here and then rejected on every send.
  await (await registration.pushManager.getSubscription())?.unsubscribe();
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true, applicationServerKey: decodeKey(publicKey),
  });
  await save(subscription);
}

/** Turns this device off. Safe to call when it was never on. */
export async function disablePush(): Promise<void> {
  if (!isSupported()) return;
  const subscription = await currentSubscription();
  if (!subscription) return;
  await supabase.from("admin_push_subscriptions").delete().eq("endpoint", subscription.endpoint);
  await subscription.unsubscribe();
}

export async function removeDevice(id: string): Promise<void> {
  const { error } = await supabase.from("admin_push_subscriptions").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export async function sendTestPush(): Promise<{ sent: number; gone: number; failed: number }> {
  const token = await getAccessToken();
  const response = await fetch("/api/push/test", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.error || `Gagal mengirim (${response.status})`);
  return body;
}

"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bell, BellOff, Loader2, Send, Share, Smartphone, Trash2 } from "lucide-react";
import {
  disablePush, enablePush, getPushState, getServerConfig, getThisEndpoint, listDevices, removeDevice, sendTestPush,
  type PushDevice, type PushState,
} from "../../lib/push/client";

const STATUS: Record<PushState, { title: string; detail: string }> = {
  on: {
    title: "Notifikasi aktif di perangkat ini",
    detail: "Lead baru, kuesioner selesai, dan kontak baru dari kalkulator akan muncul walau portal ditutup.",
  },
  off: {
    title: "Notifikasi belum aktif di perangkat ini",
    detail: "Aktifkan supaya langsung tahu saat ada lead baru, walau portal sedang ditutup.",
  },
  denied: {
    title: "Notifikasi diblokir",
    detail: "Buka pengaturan browser atau HP, izinkan notifikasi untuk situs ini, lalu muat ulang halaman.",
  },
  "needs-home": {
    title: "Pasang dulu di Layar Utama",
    detail: "iPhone dan iPad hanya mengizinkan notifikasi dari aplikasi yang ada di Layar Utama.",
  },
  unsupported: {
    title: "Browser ini tidak mendukung notifikasi",
    detail: "Coba buka portal di Chrome, Edge, Firefox, atau Safari versi terbaru.",
  },
};

const formatTime = (iso: string): string =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default function PushNotificationsPanel() {
  const [state, setState] = useState<PushState | null>(null);
  const [devices, setDevices] = useState<PushDevice[]>([]);
  const [thisEndpoint, setThisEndpoint] = useState<string | null>(null);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [serverReady, setServerReady] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; isError: boolean } | null>(null);

  const refresh = useCallback(async () => {
    const next = await listDevices();
    setDevices(next);
    setThisEndpoint(await getThisEndpoint());
    setState(await getPushState(next));
  }, []);

  useEffect(() => {
    // The key is fetched up front, not on click: Safari only shows the
    // permission prompt if nothing was awaited between the tap and the request.
    Promise.all([getServerConfig(), refresh()])
      .then(([config]) => {
        setServerReady(config.ready);
        setPublicKey(config.publicKey);
      })
      .catch((err) => setNotice({ text: `Gagal memuat notifikasi: ${err.message}`, isError: true }));
  }, [refresh]);

  const run = async (action: () => Promise<string>) => {
    setBusy(true);
    setNotice(null);
    try {
      const text = await action();
      setNotice({ text, isError: false });
    } catch (err) {
      setNotice({ text: (err as Error).message, isError: true });
    }
    await refresh().catch(() => undefined);
    setBusy(false);
  };

  const handleTest = () => run(async () => {
    const { sent, failed } = await sendTestPush();
    if (sent === 0) throw new Error("Tidak ada perangkat yang berhasil dikirimi. Coba matikan lalu aktifkan lagi.");
    return `Terkirim ke ${sent} perangkat${failed > 0 ? `, ${failed} gagal` : ""}.`;
  });

  return (
    <div className="lg:col-span-12 space-y-5 max-lg:space-y-4" id="push-notifications-panel">
      <div className="nm-emboss bg-white rounded-2xl border-0 p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${state === "on" ? "bg-emerald-500/10" : "bg-slate-100"}`}>
            {state === null && !notice
              ? <Loader2 className="w-5 h-5 text-slate-400 animate-spin" />
              : state === "on"
                ? <Bell className="w-5 h-5 text-emerald-600" />
                : <BellOff className="w-5 h-5 text-slate-500" />}
          </div>
          <div>
            <h2 className="font-display font-black text-base text-slate-900">{state ? STATUS[state].title : "Notifikasi"}</h2>
            <p className="text-xs text-slate-600 font-semibold mt-1 leading-relaxed">{state ? STATUS[state].detail : ""}</p>
          </div>
        </div>

        {state === "needs-home" && (
          <ol className="text-xs text-slate-700 font-semibold leading-relaxed list-decimal pl-5 space-y-1.5">
            <li>Buka <strong>{window.location.host}/admin</strong> di Safari.</li>
            <li>Ketuk tombol Bagikan <Share className="inline w-3.5 h-3.5 align-text-bottom" aria-hidden="true" />, lalu pilih <strong>Tambahkan ke Layar Utama</strong>.</li>
            <li>Buka <strong>CG Admin</strong> dari Layar Utama, masuk lagi, lalu aktifkan notifikasi di tab ini.</li>
          </ol>
        )}

        {!serverReady && (
          <p className="p-3 bg-amber-500/10 text-amber-800 text-xs font-bold rounded-xl">
            Server belum siap mengirim notifikasi. Pasang VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, dan EMAIL_WORKER_SECRET di Vercel, lalu deploy ulang.
          </p>
        )}

        <div className="flex flex-wrap gap-2 max-lg:[&>button]:flex-1 max-lg:[&>button]:justify-center max-lg:[&>button]:whitespace-nowrap">
          {state === "off" && (
            <button
              type="button"
              disabled={busy || !serverReady || !publicKey}
              onClick={() => run(async () => { await enablePush(publicKey); return "Notifikasi aktif di perangkat ini."; })}
              className="flex items-center gap-1.5 px-4 py-3 bg-brand-teal text-white text-xs font-black rounded-xl border-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Bell className="w-4 h-4" /> Aktifkan notifikasi
            </button>
          )}
          {state === "on" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => run(async () => { await disablePush(); return "Notifikasi dimatikan di perangkat ini."; })}
              className="flex items-center gap-1.5 px-4 py-3 bg-slate-100 text-slate-700 text-xs font-black rounded-xl border-0 cursor-pointer disabled:opacity-50"
            >
              <BellOff className="w-4 h-4" /> Matikan
            </button>
          )}
          {devices.length > 0 && (
            <button
              type="button"
              disabled={busy || !serverReady}
              onClick={handleTest}
              className="flex items-center gap-1.5 px-4 py-3 bg-slate-900 text-white text-xs font-black rounded-xl border-0 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-4 h-4" /> Kirim percobaan
            </button>
          )}
        </div>

        <p role="status" className={`text-xs font-bold ${notice ? "" : "sr-only"} ${notice?.isError ? "text-red-600" : "text-emerald-700"}`}>
          {notice?.text}
        </p>
      </div>

      <div className="nm-emboss bg-white rounded-2xl border-0 p-5">
        <h3 className="font-display font-black text-sm text-slate-900">Perangkat kamu ({devices.length})</h3>
        <p className="text-xs text-slate-500 font-semibold mt-1">Keluar dari portal juga mematikan notifikasi di perangkat itu.</p>
        {devices.length > 0 && (
          <ul className="mt-3 divide-y divide-slate-100">
            {devices.map((device) => (
              <li key={device.id} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Smartphone className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <span className="block text-xs font-black text-slate-800">
                      {device.device_label}{device.endpoint === thisEndpoint ? " (perangkat ini)" : ""}
                    </span>
                    <span className="block text-[11px] text-slate-500 font-semibold">
                      {device.last_sent_at ? `Terakhir dikirimi ${formatTime(device.last_sent_at)}` : `Aktif sejak ${formatTime(device.created_at)}`}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Hapus ${device.device_label}`}
                  onClick={() => run(async () => {
                    await (device.endpoint === thisEndpoint ? disablePush() : removeDevice(device.id));
                    return `${device.device_label} dihapus.`;
                  })}
                  className="p-2.5 max-lg:w-11 max-lg:flex max-lg:justify-center max-lg:items-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 bg-transparent border-0 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

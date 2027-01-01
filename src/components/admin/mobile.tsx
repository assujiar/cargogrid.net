"use client";

/**
 * The pieces that make the admin portal behave like an app on a phone.
 *
 * Everything here switches at Tailwind's `lg` (1024px), the width where the
 * portal's own two-column layouts collapse anyway. Above it these components
 * render what the desktop portal always had, so each screen keeps one markup
 * tree and one set of handlers instead of a phone copy that drifts.
 *
 * Styling for the phone side lives in src/index.css under `.cg-admin`.
 */

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { motion, useDragControls } from "motion/react";
import { ChevronLeft, X, type LucideIcon } from "lucide-react";

const PHONE_QUERY = "(max-width: 1023.98px)";

const isPhone = (): boolean => typeof window !== "undefined" && window.matchMedia(PHONE_QUERY).matches;

export function useIsPhone(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(PHONE_QUERY);
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    isPhone,
    () => false,
  );
}

// -----------------------------------------------------------------------------
// Back button
// -----------------------------------------------------------------------------

/**
 * Android's back button and the iPhone edge swipe must close the screen on top,
 * not leave the portal. Every open screen or sheet is a layer, and the browser
 * history is kept exactly as deep as the stack of layers.
 *
 * Depth is reconciled on a timeout rather than pushed and popped one by one,
 * because one tap often closes a sheet and opens a screen: history.back() is
 * asynchronous, and a back followed by an immediate push lands in the wrong place.
 */
const layers: Array<{ close: () => void }> = [];
let baseDepth = 0;
let depth = 0;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let listening = false;

const readDepth = (state: unknown): number => (state as { cgDepth?: number } | null)?.cgDepth ?? 0;

function syncHistory() {
  syncTimer = null;
  const target = baseDepth + layers.length;
  if (target < depth) {
    window.history.go(target - depth);
    return;
  }
  while (depth < target) {
    depth += 1;
    window.history.pushState({ cgDepth: depth }, "");
  }
}

function scheduleSync() {
  if (syncTimer === null) syncTimer = setTimeout(syncHistory, 0);
}

function startListening() {
  if (listening) return;
  listening = true;
  baseDepth = depth = readDepth(window.history.state);
  window.addEventListener("popstate", (event) => {
    depth = readDepth(event.state);
    baseDepth = Math.min(baseDepth, depth);
    while (layers.length > depth - baseDepth) layers.pop()?.close();
  });
}

/** While `open`, the phone's back gesture calls `onClose`. Does nothing on desktop. */
export function useBackLayer(open: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });

  useEffect(() => {
    if (!open || !isPhone()) return;
    startListening();
    const layer = { close: () => closeRef.current() };
    layers.push(layer);
    scheduleSync();
    return () => {
      const index = layers.indexOf(layer);
      if (index === -1) return; // closed by the back gesture itself
      layers.splice(index, 1);
      scheduleSync();
    };
  }, [open]);
}

let scrollLocks = 0;

/** Keeps the page underneath from scrolling while mounted. */
export function ScrollLock() {
  useEffect(() => {
    if (!isPhone()) return;
    scrollLocks += 1;
    document.documentElement.style.overflow = "hidden";
    return () => {
      scrollLocks -= 1;
      if (scrollLocks === 0) document.documentElement.style.overflow = "";
    };
  }, []);
  return null;
}

// -----------------------------------------------------------------------------
// Screens
// -----------------------------------------------------------------------------

/**
 * Title bar of a pushed screen. Phone only: desktop has its own header rows.
 */
export function AppBar({ title, onBack, action }: { title: string; onBack: () => void; action?: React.ReactNode }) {
  return (
    <div className="cg-appbar lg:hidden">
      <button type="button" onClick={onBack} aria-label="Kembali"
        className="w-11 flex items-center justify-center text-brand-teal border-0 bg-transparent cursor-pointer">
        <ChevronLeft className="w-7 h-7" />
      </button>
      <h2 className="flex-1 min-w-0 truncate text-center text-[17px] font-bold text-slate-900">{title}</h2>
      <div className="min-w-11 flex items-center justify-end">{action}</div>
    </div>
  );
}

/**
 * A screen that slides over the list it was opened from. On desktop it is a
 * plain block that takes the list's place.
 */
export function PushedScreen({
  title, onBack, action, footer, children,
}: {
  title: string;
  onBack: () => void;
  action?: React.ReactNode;
  /** Pinned to the bottom on phones, for the screen's main actions. */
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  useBackLayer(true, onBack);
  return (
    <div className="cg-screen cg-slide-in">
      <ScrollLock />
      <AppBar title={title} onBack={onBack} action={action} />
      <div className="cg-screen-body space-y-5">{children}</div>
      {footer && <div className="cg-actionbar lg:hidden">{footer}</div>}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Sheets
// -----------------------------------------------------------------------------

/** A centred dialog on desktop; on phones a bottom sheet that can be pulled down. */
export function Modal({
  title, children, onClose, wide,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const phone = useIsPhone();
  const drag = useDragControls();
  useBackLayer(true, onClose);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="cg-sheet-backdrop fixed inset-0 z-[60] flex items-end lg:items-start justify-center bg-slate-900/40 lg:backdrop-blur-sm lg:p-4 lg:overflow-y-auto"
      onClick={onClose}>
      <ScrollLock />
      <motion.div
        role="dialog" aria-modal="true" aria-label={title}
        initial={phone ? { y: "100%" } : false}
        animate={{ y: 0 }}
        transition={{ type: "spring", damping: 34, stiffness: 380 }}
        drag={phone ? "y" : false}
        dragControls={drag}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 1 }}
        onDragEnd={(_, info) => { if (info.offset.y > 110 || info.velocity.y > 600) onClose(); }}
        className={`cg-sheet w-full ${wide ? "lg:max-w-2xl" : "lg:max-w-md"} nm-emboss bg-[#eaf0f6] lg:rounded-2xl lg:p-6 border-0 lg:my-8`}
        onClick={(e) => e.stopPropagation()}>
        <div className="cg-sheet-head lg:mb-4" onPointerDown={(e) => phone && drag.start(e)}>
          <span aria-hidden="true" className="lg:hidden block w-9 h-1.5 rounded-full bg-slate-300 mx-auto mb-1" />
          <div className="flex items-center justify-between">
            <h4 className="font-display font-black text-base text-slate-900">{title}</h4>
            <button type="button" onClick={onClose} aria-label="Tutup"
              // The head starts a drag; without this the tap never becomes a click.
              onPointerDown={(e) => e.stopPropagation()}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 border-0 bg-transparent cursor-pointer">
              <X className="w-4 h-4 max-lg:w-5 max-lg:h-5" />
            </button>
          </div>
        </div>
        <div className="cg-sheet-body">{children}</div>
      </motion.div>
    </div>
  );
}

export interface SheetAction {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
}

/** The list behind a "…" button. */
export function ActionSheet({ title, actions, onClose }: { title: string; actions: SheetAction[]; onClose: () => void }) {
  return (
    <Modal title={title} onClose={onClose}>
      <div className="cg-rows">
        {actions.map(({ label, icon: Icon, onSelect, danger, disabled }) => (
          <button key={label} type="button" disabled={disabled}
            onClick={() => { onClose(); onSelect(); }}
            className={`w-full flex items-center gap-3 px-4 py-3 text-left text-[15px] font-semibold border-0 bg-transparent cursor-pointer disabled:opacity-40 ${
              danger ? "text-red-600" : "text-slate-800"
            }`}>
            <Icon className={`w-5 h-5 shrink-0 ${danger ? "text-red-500" : "text-brand-teal"}`} /> {label}
          </button>
        ))}
      </div>
    </Modal>
  );
}

// -----------------------------------------------------------------------------
// Confirmation
// -----------------------------------------------------------------------------

interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
}

let openConfirm: ((request: ConfirmRequest, resolve: (ok: boolean) => void) => void) | null = null;

/** Asks before something irreversible: a sheet on phones, the browser's dialog on desktop. */
export function askConfirm(request: ConfirmRequest): Promise<boolean> {
  if (!isPhone() || !openConfirm) return Promise.resolve(window.confirm(request.message));
  const show = openConfirm;
  return new Promise((resolve) => show(request, resolve));
}

/** Mounted once by the portal; draws whatever askConfirm() is waiting on. */
export function ConfirmHost() {
  const [pending, setPending] = useState<{ request: ConfirmRequest; resolve: (ok: boolean) => void } | null>(null);

  useEffect(() => {
    openConfirm = (request, resolve) => setPending({ request, resolve });
    return () => { openConfirm = null; };
  }, []);

  if (!pending) return null;
  const answer = (ok: boolean) => {
    setPending(null);
    pending.resolve(ok);
  };

  return (
    <Modal title={pending.request.title} onClose={() => answer(false)}>
      <p className="text-[15px] leading-relaxed text-slate-600 whitespace-pre-line break-words">{pending.request.message}</p>
      <div className="flex flex-col gap-2 pt-5">
        <button type="button" onClick={() => answer(true)}
          className={`w-full py-3 text-[15px] font-bold rounded-xl border-0 cursor-pointer text-white ${
            pending.request.danger ? "bg-red-600" : "bg-brand-teal"
          }`}>
          {pending.request.confirmLabel}
        </button>
        <button type="button" onClick={() => answer(false)}
          className="w-full py-3 text-[15px] font-bold rounded-xl border-0 cursor-pointer bg-slate-200 text-slate-700">
          Batal
        </button>
      </div>
    </Modal>
  );
}

// -----------------------------------------------------------------------------
// Small pieces
// -----------------------------------------------------------------------------

export type Notice = { kind: "ok" | "error"; text: string } | null;

/** Result of the last action: inline on desktop, a toast over everything on phones. */
export function NoticeBar({ notice }: { notice: Notice }) {
  if (!notice) return null;
  return (
    <div role="status" className={`cg-toast p-3.5 rounded-xl text-xs font-bold border ${
      notice.kind === "ok"
        ? "bg-emerald-500/5 text-emerald-700 border-emerald-500/20"
        : "cg-toast-error bg-red-500/5 text-red-600 border-red-500/20"
    }`}>{notice.text}</div>
  );
}

/** Round "new" button above the tab bar. Phone only. */
export function Fab({ label, icon: Icon, onClick }: { label: string; icon: LucideIcon; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="cg-fab lg:hidden">
      <Icon className="w-5 h-5" /> {label}
    </button>
  );
}

/** Equal-width switch. Never scrolls: labels have to fit the phone. */
export function Segmented<T extends string>({
  label, value, options, onChange, className = "",
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ id: T; label: string; count?: number }>;
  onChange: (id: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`cg-segmented lg:hidden ${className}`}>
      {options.map((option) => (
        <button key={option.id} type="button" aria-pressed={value === option.id} onClick={() => onChange(option.id)}>
          {option.count !== undefined && <strong>{option.count.toLocaleString("id-ID")}</strong>}
          <span>{option.label}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Email HTML shrunk to the width available, the way a mail app shows it.
 * Emails are laid out for about 600px and would otherwise scroll sideways.
 *
 * `allow-same-origin` is only there so the height can be measured. Scripts stay
 * blocked, which is what matters for HTML that may have been pasted from anywhere.
 */
export function EmailFrame({ html, title }: { html: string; title: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [fit, setFit] = useState<{ width: number; height: number; scale: number } | null>(null);

  const measure = () => {
    const box = boxRef.current;
    const frame = frameRef.current;
    const doc = frame?.contentDocument;
    if (!box || !frame || !doc?.documentElement) return;
    // Measured at the box's own width first: a responsive email needs no scaling.
    frame.style.width = `${box.clientWidth}px`;
    frame.style.height = "0px";
    const width = Math.max(box.clientWidth, doc.documentElement.scrollWidth);
    frame.style.width = `${width}px`;
    const height = doc.documentElement.scrollHeight;
    frame.style.height = `${height}px`;
    setFit({ width, height, scale: box.clientWidth / width });
  };

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let lastWidth = box.clientWidth;
    const observer = new ResizeObserver(() => {
      if (box.clientWidth === lastWidth) return;
      lastWidth = box.clientWidth;
      measure();
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={boxRef} className="w-full overflow-hidden bg-white" style={{ height: fit ? fit.height * fit.scale : 320 }}>
      <iframe ref={frameRef} title={title} srcDoc={html} sandbox="allow-same-origin" scrolling="no" onLoad={measure}
        className="block border-0 origin-top-left"
        style={fit ? { width: fit.width, height: fit.height, transform: `scale(${fit.scale})` } : { width: "100%", height: 320 }} />
    </div>
  );
}

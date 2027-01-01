"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { AlertCircle, ArrowRight, ListChecks, Loader2, Lock } from "lucide-react";
import {
  EMPTY_TOOL_LEAD,
  readStoredLead,
  storeLead,
  validateToolLead,
  type ToolLead,
  type ToolLeadField,
} from "../../lib/toolLead";
import { getAttributionSnapshot } from "../../lib/tracking";
import { useLanguage } from "../shared/LanguageProvider";

/**
 * Contact gate in front of a calculator's detailed explanation.
 *
 * Four properties are load-bearing and easy to lose in a refactor:
 *
 * 1. **The calculator itself is never gated.** Anyone can type their figures
 *    and read the short result. The form only appears once somebody asks how
 *    the number came about, which is the moment they have a reason to fill it
 *    in.
 *
 * 2. **Warnings stay outside.** Anything that makes the short result wrong or
 *    incomplete belongs above the gate. Asking for a phone number before
 *    admitting a figure is unreliable would be indefensible.
 *
 * 3. **Asked once, not once per tool.** A visitor who opened the explanation on
 *    the CBM calculator sees it straight away on the truck one.
 *
 * 4. **The form never blocks on the network.** If the write fails, the
 *    explanation opens anyway and the failure is reported quietly. Losing a
 *    lead row is a bad afternoon; refusing to explain a number because our
 *    database is unreachable is a bad reputation.
 */

interface FieldSpec {
  key: ToolLeadField;
  label: string;
  labelEn: string;
  placeholder: string;
  autoComplete: string;
  inputMode?: "text" | "email" | "tel";
}

const FIELDS: FieldSpec[] = [
  {
    key: "name",
    label: "Nama lengkap",
    labelEn: "Full name",
    placeholder: "Budi Santoso",
    autoComplete: "name",
  },
  {
    key: "company",
    label: "Nama perusahaan",
    labelEn: "Company name",
    placeholder: "PT Logistik Nusantara",
    autoComplete: "organization",
  },
  {
    key: "email",
    label: "Email kerja",
    labelEn: "Work email",
    placeholder: "nama@perusahaan.co.id",
    autoComplete: "email",
    inputMode: "email",
  },
  {
    key: "phone",
    label: "Nomor HP",
    labelEn: "Phone number",
    placeholder: "0812 3456 7890",
    autoComplete: "tel",
    inputMode: "tel",
  },
];

export default function ToolGate({ toolSlug, children }: { toolSlug: string; children: React.ReactNode }) {
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const formId = useId();

  // Starts locked on both server and client, then unlocks on mount if this
  // browser has already been through the form. Reading localStorage during
  // render would put an unlocked tree in the client and a locked one in the
  // HTML, which React reports as a hydration mismatch.
  const [unlocked, setUnlocked] = useState(false);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [lead, setLead] = useState<ToolLead>(EMPTY_TOOL_LEAD);
  const [errors, setErrors] = useState<Partial<Record<ToolLeadField, string>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const detailRef = useRef<HTMLDivElement>(null);
  const justUnlocked = useRef(false);

  useEffect(() => {
    const stored = readStoredLead();
    if (stored) {
      setLead(stored);
      setUnlocked(true);
    }
    setReady(true);
  }, []);

  // The button and the form both disappear when they have done their job, so
  // focus has to be carried to whatever replaced them or a keyboard user is
  // dropped back at the top of the page.
  useEffect(() => {
    if (open) document.getElementById(`${formId}-${FIELDS[0].key}`)?.focus();
  }, [open, formId]);

  useEffect(() => {
    if (unlocked && justUnlocked.current) {
      justUnlocked.current = false;
      detailRef.current?.focus();
    }
  }, [unlocked]);

  function update(key: ToolLeadField, value: string) {
    setLead((current) => ({ ...current, [key]: value }));
    // Clearing the error as they type, rather than on the next submit, means
    // the message disappears the moment it stops being true.
    setErrors((current) => (current[key] ? { ...current, [key]: undefined } : current));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const found = validateToolLead(lead, isEn);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      const first = FIELDS.find((f) => found[f.key]);
      if (first) document.getElementById(`${formId}-${first.key}`)?.focus();
      return;
    }

    setSubmitting(true);

    try {
      const attribution = await getAttributionSnapshot().catch(() => ({}));
      const response = await fetch("/api/tool-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...lead, ...attribution, toolSlug, lang }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { fields?: typeof found } | null;
        if (response.status === 422 && payload?.fields) {
          setErrors(payload.fields);
          setSubmitting(false);
          return;
        }
        setSaveFailed(true);
      }
    } catch {
      setSaveFailed(true);
    }

    storeLead(lead);
    justUnlocked.current = true;
    setUnlocked(true);
    setSubmitting(false);
  }

  if (unlocked) {
    return (
      <div
        ref={detailRef}
        tabIndex={-1}
        role="region"
        aria-label={isEn ? "Calculation details" : "Detail perhitungan"}
        className="mt-5 scroll-mt-28 focus:outline-none"
      >
        {saveFailed && (
          <p role="status" className="mb-4 text-[11px] font-semibold leading-[1.6] text-brand-orange">
            {isEn
              ? "Your details weren't saved in our system, but the explanation is open."
              : "Data Anda belum tersimpan di sistem kami, tetapi penjelasannya sudah terbuka."}
          </p>
        )}
        {children}
      </div>
    );
  }

  if (!open) {
    return (
      // Invisible until the stored-lead check has run: the slot keeps its
      // height, and nobody who filled the form last week sees it flash past.
      <div className={`mt-5 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between ${ready ? "" : "invisible"}`}>
        <p className="text-[13px] leading-[1.7] text-slate-600">
          {isEn ? "Want to see where these numbers come from?" : "Mau tahu dari mana angka ini didapat?"}
        </p>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="nm-btn-accent inline-flex w-full flex-shrink-0 items-center justify-center gap-2 rounded-full px-6 py-3 text-xs font-extrabold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:w-auto"
        >
          <ListChecks className="h-4 w-4" aria-hidden="true" />
          {isEn ? "See the calculation details" : "Lihat detail perhitungan"}
        </button>
      </div>
    );
  }

  return (
    <div role="group" aria-labelledby={`${formId}-heading`} className="nm-deboss mt-5 rounded-2xl p-5 sm:p-6">
      <h3
        id={`${formId}-heading`}
        className="flex items-center gap-2 font-display text-base font-black tracking-tight text-slate-900"
      >
        <Lock className="h-4 w-4 flex-shrink-0 text-brand-teal" aria-hidden="true" />
        {isEn ? "Enter your details to open the explanation" : "Isi data diri untuk membuka penjelasannya"}
      </h3>
      <p className="mt-2 text-[13px] leading-[1.7] text-slate-600">
        {isEn
          ? "Free, and asked only once. After this, the details open right away on every calculator on this device."
          : "Gratis, dan cukup sekali. Setelah ini, detail di semua kalkulator langsung terbuka di perangkat ini."}
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-5 flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {FIELDS.map((field) => {
            const id = `${formId}-${field.key}`;
            const error = errors[field.key];
            return (
              <div key={field.key} className="min-w-0">
                <label
                  htmlFor={id}
                  className="mb-2 block font-mono text-[10px] font-black uppercase tracking-[0.12em] text-slate-500"
                >
                  {isEn ? field.labelEn : field.label}
                  <span className="ml-1 text-brand-orange" aria-hidden="true">
                    *
                  </span>
                </label>
                <input
                  id={id}
                  type="text"
                  required
                  value={lead[field.key]}
                  onChange={(event) => update(field.key, event.target.value)}
                  placeholder={field.placeholder}
                  autoComplete={field.autoComplete}
                  inputMode={field.inputMode}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? `${id}-error` : undefined}
                  className={`nm-input w-full rounded-xl px-4 py-3 text-sm font-semibold ${
                    error ? "ring-2 ring-brand-orange/60" : ""
                  }`}
                />
                {error && (
                  <p
                    id={`${id}-error`}
                    role="alert"
                    className="mt-1.5 flex items-start gap-1.5 text-[11px] font-semibold leading-[1.5] text-brand-orange"
                  >
                    <AlertCircle className="mt-px h-3 w-3 flex-shrink-0" aria-hidden="true" />
                    {error}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="nm-btn-accent inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-xs font-extrabold disabled:cursor-not-allowed disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:self-end"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              {isEn ? "Opening" : "Membuka"}
            </>
          ) : (
            <>
              {isEn ? "Open the explanation" : "Buka penjelasan"}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </button>
      </form>
    </div>
  );
}

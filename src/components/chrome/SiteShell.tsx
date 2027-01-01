"use client";

import React from "react";
import dynamic from "next/dynamic";
import { MotionConfig } from "motion/react";
import Navbar from "../Navbar";
import Footer from "../Footer";

// The banner is fixed to the bottom of the viewport and gated behind a stored
// consent flag, so it is never part of the first paint — its markup and the
// animation code it drives do not belong in the initial payload.
const CookieConsentBanner = dynamic(() => import("../CookieConsentBanner"), { ssr: false });

interface SiteShellProps {
  children: React.ReactNode;
  /** The admin portal is an app of its own on phones: see `.cg-site-chrome` in index.css. */
  admin?: boolean;
}

export default function SiteShell({ children, admin = false }: SiteShellProps) {
  return (
    // Applies the user's OS-level prefers-reduced-motion preference to every
    // motion/react animation on the page (whileHover, whileInView, etc.)
    // without needing per-component guards.
    <MotionConfig reducedMotion="user">
      {/* `overflow-x-clip`, not `overflow-hidden`: both stop the ambient
          glows below from widening the page, but `hidden` also turns this
          element into a scroll container, and a scroll container between a
          `position: sticky` child and the viewport silently kills the
          stickiness (the child then sticks to an ancestor that never
          scrolls). `clip` clips without becoming scrollable, so the
          two-column tool pages can pin a column. */}
      <div
        className={`min-h-screen bg-navy-dark text-slate-800 flex flex-col font-sans selection:bg-brand-teal/20 selection:text-brand-teal-hover relative overflow-x-clip ${admin ? "cg-admin-shell" : ""}`}
        id="cargogrid-root-container"
      >
        {/* Immersive Soft Neumorphic Ambient Highlights.
            Rendered as radial-gradient glows rather than a CSS filter:blur()
            on a solid circle — visually the same soft, diffuse light patch,
            but the browser never runs an expensive blur convolution pass to
            paint it (a real cost on mobile GPUs at these sizes/radii).
            will-change + translate-z promote each to its own compositor
            layer so it's painted once and never touched again on scroll. */}
        <div
          aria-hidden="true"
          className="absolute top-10 left-[10%] w-[500px] h-[500px] rounded-full opacity-75 pointer-events-none z-0 will-change-transform [transform:translateZ(0)] bg-[radial-gradient(circle,rgba(255,255,255,0.95)_0%,rgba(255,255,255,0.55)_35%,rgba(255,255,255,0)_70%)]"
        />
        <div
          aria-hidden="true"
          className="absolute bottom-20 right-[10%] w-[600px] h-[600px] rounded-full opacity-60 pointer-events-none z-0 will-change-transform [transform:translateZ(0)] bg-[radial-gradient(circle,rgba(211,224,236,0.9)_0%,rgba(211,224,236,0.5)_38%,rgba(211,224,236,0)_72%)]"
        />

        <div className="cg-site-chrome relative z-20">
          <Navbar />
        </div>

        <main className="flex-1 relative z-10 pt-24 sm:pt-28 lg:pt-32" id="page-main-flow">
          {children}
        </main>

        {/* Hiding the banner inside the portal grants nothing: consent stays
            denied until someone actually answers it. */}
        <div className="cg-site-chrome contents">
          <Footer />
          <CookieConsentBanner />
        </div>
      </div>
    </MotionConfig>
  );
}

"use client";

import dynamic from "next/dynamic";
import { useLanguage } from "../shared/LanguageProvider";

const SuperAdminPortal = dynamic(() => import("../SuperAdminPortal"), { ssr: false });

export default function AdminRoute() {
  const { lang } = useLanguage();
  return (
    <SuperAdminPortal
      lang={lang}
      // The questionnaire lives on `/` as a hash view, so this leaves the page.
      onNavigateToQuestionnaire={(id) => window.location.assign(`/#questionnaire?id=${id}`)}
    />
  );
}

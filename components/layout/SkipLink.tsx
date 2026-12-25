"use client";

import React from "react";
import { useI18n } from "@/context/i18n-context";

/** First focusable element on the page: lets keyboard users jump past the nav. */
export const SkipLink: React.FC = () => {
  const { t } = useI18n();

  return (
    <a
      href="#main"
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:bg-[var(--gold)] focus:text-[var(--navy)] focus:border-2 focus:border-[var(--navy)] focus:px-4 focus:py-2 focus:text-sm focus:font-bold"
    >
      {t.footer.skipToContent}
    </a>
  );
};

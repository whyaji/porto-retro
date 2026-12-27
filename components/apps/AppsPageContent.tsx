"use client";

import React from "react";
import { useI18n } from "@/context/i18n-context";
import { appEntries } from "@/lib/data/apps";
import { AppShowcaseCard } from "@/components/apps/AppShowcaseCard";
import { ScrollReveal } from "@/components/ui/ScrollReveal";
import { SectionHeader } from "@/components/ui/SectionHeader";

export const AppsPageContent: React.FC = () => {
  const { t } = useI18n();
  const copy = t.apps;

  return (
    <div className="w-full py-12 md:py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <SectionHeader
          as="h1"
          badge={copy.badge}
          title={copy.title}
          subtitle={copy.subtitle}
        />

        <div className="space-y-10 md:space-y-14">
          {appEntries.map((app, idx) => (
            <ScrollReveal key={app.id}>
              <AppShowcaseCard app={app} detailed eager={idx === 0} />
            </ScrollReveal>
          ))}
        </div>
      </div>
    </div>
  );
};

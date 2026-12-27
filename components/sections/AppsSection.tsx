"use client";

import React from "react";
import { useI18n } from "@/context/i18n-context";
import { appEntries } from "@/lib/data/apps";
import { AppShowcaseCard } from "@/components/apps/AppShowcaseCard";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Button } from "@/components/ui/Button";
import { FiArrowRight } from "react-icons/fi";

export const AppsSection: React.FC = () => {
  const { t } = useI18n();
  const copy = t.apps;

  return (
    <section
      id="apps"
      className="w-full py-16 md:py-24 border-b-2 border-[var(--navy)] bg-[var(--surface-light)]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-6">
          <SectionHeader
            badge={copy.badge}
            title={copy.title}
            subtitle={copy.subtitle}
            className="mb-0! md:mb-0!"
          />
          <Button
            href="/apps"
            variant="outline"
            size="md"
            className="self-start md:self-auto shrink-0"
            rightIcon={<FiArrowRight className="w-4 h-4" />}
          >
            {copy.viewAll}
          </Button>
        </div>

        <div className="space-y-8">
          {appEntries.map((app) => (
            <AppShowcaseCard key={app.id} app={app} />
          ))}
        </div>
      </div>
    </section>
  );
};

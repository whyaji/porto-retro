"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { useI18n } from "@/context/i18n-context";
import { pick, pickList } from "@/lib/data/company";
import type { AppEntry } from "@/types/app";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { FiArrowRight, FiCheck } from "react-icons/fi";

interface AppShowcaseCardProps {
  app: AppEntry;
  /** Adds every feature, the tech, and more screenshots, used on /apps. */
  detailed?: boolean;
  /** Set on the first card of a page that shows it above the fold. */
  eager?: boolean;
}

const COMPACT_FEATURE_COUNT = 3;

export const AppShowcaseCard: React.FC<AppShowcaseCardProps> = ({
  app,
  detailed = false,
  eager = false,
}) => {
  const { t, locale } = useI18n();
  const copy = t.apps;
  const Heading = detailed ? "h2" : "h3";
  const headingId = `app-${app.id}`;
  const [preview, ...moreScreenshots] = app.screenshots;
  const allFeatures = pickList(app.features, locale);
  const features = detailed
    ? allFeatures
    : allFeatures.slice(0, COMPACT_FEATURE_COUNT);

  return (
    <article
      id={app.id}
      aria-labelledby={headingId}
      className="group scroll-mt-28 bg-[var(--card)] border-2 border-[var(--navy)] retro-shadow hover:retro-shadow-lg transition-shadow duration-200"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* App preview. The button beside it is the accessible link. */}
        <Link
          href={app.href}
          tabIndex={-1}
          style={{ backgroundColor: app.accent }}
          className="flex items-center overflow-hidden border-b-2 border-[var(--navy)] p-4 sm:p-6 lg:col-span-7 lg:border-b-0 lg:border-r-2"
        >
          <div className="w-full border-2 border-[var(--navy)] bg-white transition-transform duration-300 ease-out group-hover:-translate-y-1">
            <div className="relative aspect-[16/10] overflow-hidden">
              <Image
                src={preview.src}
                alt={pick(preview.alt, locale)}
                fill
                loading={eager ? "eager" : "lazy"}
                sizes="(max-width: 1024px) 100vw, 700px"
                className="object-cover object-top"
              />
            </div>
          </div>
        </Link>

        <div className="flex flex-col p-5 sm:p-7 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-xs font-bold text-[var(--navy)]/70">
              {pick(app.category, locale)}
            </p>
            <Badge variant="green" size="sm">
              {copy.free}
            </Badge>
          </div>

          <Heading
            id={headingId}
            className="mt-3 font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-[var(--navy)]"
          >
            {app.name}
          </Heading>
          <p className="mt-2 text-sm sm:text-base leading-relaxed text-[var(--navy)]/85">
            {pick(app.tagline, locale)}
          </p>

          <ul className="mt-5 space-y-2.5" aria-label={copy.featuresLabel}>
            {features.map((feature) => (
              <li
                key={feature}
                className="flex items-start gap-2.5 text-sm leading-relaxed text-[var(--navy)]/90"
              >
                <FiCheck
                  className="mt-1 w-4 h-4 shrink-0 text-[var(--green)]"
                  aria-hidden="true"
                />
                <span>{feature}</span>
              </li>
            ))}
          </ul>

          {detailed && (
            <div className="mt-5 flex flex-wrap gap-1.5">
              {app.tech.map((tech) => (
                <Badge key={tech} variant="surface" size="sm">
                  {tech}
                </Badge>
              ))}
            </div>
          )}

          <div className="mt-auto pt-6">
            <Button
              href={app.href}
              variant="gold"
              size="md"
              rightIcon={<FiArrowRight className="w-4 h-4" />}
            >
              {copy.open} {app.name}
            </Button>
          </div>
        </div>
      </div>

      {detailed && moreScreenshots.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-7 border-t-2 border-[var(--navy)] bg-[var(--surface-light)] p-5 sm:p-7">
          {moreScreenshots.map((shot) => (
            <figure key={shot.src}>
              <div className="relative aspect-[16/10] overflow-hidden border-2 border-[var(--navy)] bg-white">
                <Image
                  src={shot.src}
                  alt={pick(shot.alt, locale)}
                  fill
                  sizes="(max-width: 768px) 100vw, 600px"
                  className="object-cover object-top"
                />
              </div>
              <figcaption className="mt-3 text-sm leading-relaxed text-[var(--navy)]/85">
                {pick(shot.caption, locale)}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </article>
  );
};

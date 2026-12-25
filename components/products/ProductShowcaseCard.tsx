"use client";

import React from "react";
import Image from "next/image";
import { useI18n } from "@/context/i18n-context";
import { pick, pickList } from "@/lib/data/company";
import { getLinkDomain } from "@/lib/data/products";
import type { ShowcaseProduct } from "@/types/product";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { FiCheck, FiExternalLink } from "react-icons/fi";

interface ProductShowcaseCardProps {
  product: ShowcaseProduct;
  /** Wide layout with every detail, used on /products. */
  detailed?: boolean;
  /** Puts the screenshot on the right in the wide layout. */
  flipped?: boolean;
  /** Set on the first card of a page that shows it above the fold. */
  priority?: boolean;
}

const COMPACT_FEATURE_COUNT = 3;

export const ProductShowcaseCard: React.FC<ProductShowcaseCardProps> = ({
  product,
  detailed = false,
  flipped = false,
  priority = false,
}) => {
  const { t, locale } = useI18n();
  const copy = t.products;
  const { showcase, link } = product;
  const domain = getLinkDomain(link);
  const previewColumn = flipped
    ? "lg:col-start-2 lg:border-l-2"
    : "lg:col-start-1 lg:border-r-2";
  const headingId = `product-${product.id}`;
  const allFeatures = pickList(product.features, locale);
  const features = detailed
    ? allFeatures
    : allFeatures.slice(0, COMPACT_FEATURE_COUNT);

  return (
    <article
      id={product.id}
      aria-labelledby={headingId}
      className={`group scroll-mt-28 h-full bg-[var(--card)] border-2 border-[var(--navy)] retro-shadow hover:retro-shadow-lg transition-shadow duration-200 flex flex-col ${
        detailed ? "lg:grid lg:grid-cols-2 lg:grid-rows-[auto_1fr]" : ""
      }`}
    >
      {/* Landing page preview. The button below is the accessible link. */}
      <a
        href={link}
        target="_blank"
        rel="noopener"
        tabIndex={-1}
        style={{ backgroundColor: showcase.accent }}
        className={`flex items-center overflow-hidden border-b-2 border-[var(--navy)] p-4 sm:p-6 ${
          detailed ? `lg:row-start-1 ${previewColumn}` : ""
        }`}
      >
        <div className="w-full border-2 border-[var(--navy)] bg-white transition-transform duration-300 ease-out group-hover:-translate-y-1">
          <div className="flex items-center gap-3 px-3 py-2 bg-[var(--navy)]">
            <span className="flex gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#ff5f56]" />
              <span className="w-2 h-2 rounded-full bg-[#ffbd2e]" />
              <span className="w-2 h-2 rounded-full bg-[#27c93f]" />
            </span>
            <span className="flex-1 truncate bg-white/10 px-2 py-0.5 font-mono text-[11px] text-white/90">
              {domain}
            </span>
          </div>
          <div className="relative aspect-[16/10] overflow-hidden">
            <Image
              src={showcase.image}
              alt={pick(showcase.imageAlt, locale)}
              fill
              priority={priority}
              sizes="(max-width: 768px) 100vw, 600px"
              className="object-cover object-top"
            />
          </div>
        </div>
      </a>

      <div
        className={`flex flex-1 flex-col p-5 sm:p-7 ${
          detailed
            ? `lg:row-span-2 lg:row-start-1 ${
                flipped ? "lg:col-start-1" : "lg:col-start-2"
              }`
            : ""
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-xs font-bold text-[var(--navy)]/70">
            {pick(showcase.category, locale)}
          </p>
          <Badge variant="green" size="sm">
            {copy.availableNow}
          </Badge>
        </div>

        <h3
          id={headingId}
          className="mt-3 font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-[var(--navy)]"
        >
          {pick(product.name, locale)}
        </h3>
        <p className="mt-2 text-sm sm:text-base leading-relaxed text-[var(--navy)]/85">
          {pick(product.tagline, locale)}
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
            {product.tech.map((tech) => (
              <Badge key={tech} variant="surface" size="sm">
                {tech}
              </Badge>
            ))}
          </div>
        )}

        <div className="mt-auto pt-6">
          <div className="border-t-2 border-[var(--navy)] pt-5">
            <p className="font-display font-extrabold text-xl text-[var(--navy)]">
              {pick(showcase.price, locale)}
            </p>
            <p className="text-xs text-[var(--navy)]/75">
              {pick(showcase.priceNote, locale)}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-4">
              <Button
                href={link}
                external
                rel="noopener"
                variant="gold"
                size="md"
                rightIcon={<FiExternalLink className="w-4 h-4" />}
              >
                {copy.visit} {domain}
                <span className="sr-only"> {copy.newTab}</span>
              </Button>
              {showcase.secondaryLink && (
                <a
                  href={showcase.secondaryLink.href}
                  target="_blank"
                  rel="noopener"
                  className="py-2 text-sm font-bold text-[var(--navy)] underline decoration-2 decoration-[var(--gold)] underline-offset-4 hover:text-[var(--green)] transition-colors"
                >
                  {pick(showcase.secondaryLink.label, locale)}
                  <span className="sr-only"> {copy.newTab}</span>
                </a>
              )}
            </div>
          </div>
        </div>
      </div>

      {detailed && (
        <dl
          className={`space-y-4 border-t-2 border-[var(--navy)] bg-[var(--surface-light)] p-5 sm:p-7 text-sm leading-relaxed lg:row-start-2 lg:border-t-0 ${previewColumn}`}
        >
          <div>
            <dt className="mb-0.5 font-mono text-xs font-bold text-[var(--navy)]/70">
              {copy.problemLabel}
            </dt>
            <dd className="text-[var(--navy)]/90">
              {pick(product.problem, locale)}
            </dd>
          </div>
          <div>
            <dt className="mb-0.5 font-mono text-xs font-bold text-[var(--navy)]/70">
              {copy.usersLabel}
            </dt>
            <dd className="text-[var(--navy)]/90">
              {pick(product.users, locale)}
            </dd>
          </div>
        </dl>
      )}
    </article>
  );
};

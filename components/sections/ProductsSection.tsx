"use client";

import React from "react";
import { useI18n } from "@/context/i18n-context";
import { getShowcaseProducts } from "@/lib/data/products";
import { ProductShowcaseCard } from "@/components/products/ProductShowcaseCard";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Button } from "@/components/ui/Button";
import { FiArrowRight } from "react-icons/fi";

export const ProductsSection: React.FC = () => {
  const { t } = useI18n();
  const copy = t.products;

  return (
    <section
      id="products"
      className="w-full py-16 md:py-24 border-b-2 border-[var(--navy)] bg-[var(--surface)]"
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
            href="/products"
            variant="outline"
            size="md"
            className="self-start md:self-auto shrink-0"
            rightIcon={<FiArrowRight className="w-4 h-4" />}
          >
            {copy.viewAll}
          </Button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {getShowcaseProducts().map((product) => (
            <ProductShowcaseCard key={product.id} product={product} />
          ))}
        </div>
      </div>
    </section>
  );
};

import type { Metadata } from "next";
import { getShowcaseProducts } from "@/lib/data/products";
import { getProductListJsonLd, pageMetadata } from "@/lib/seo";
import { ProductsPageContent } from "@/components/products/ProductsPageContent";
import { ContactCTA } from "@/components/sections/ContactCTA";
import { PageTransition } from "@/components/ui/PageTransition";

export const metadata: Metadata = pageMetadata(
  {
    title: "Products",
    description:
      "Software built and sold by Wahyu Patriaji: Resonator, classroom control for Windows computer labs, and day., digital wedding invitations with RSVP.",
    path: "/products",
  },
  {
    title: "Products",
    description:
      "Software built and sold by Patriaworks: Resonator, classroom control for Windows computer labs, and day., digital wedding invitations with RSVP.",
    path: "/products",
  },
);

export default function ProductsPage() {
  return (
    <PageTransition>
      <div className="w-full flex flex-col">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(getProductListJsonLd(getShowcaseProducts())),
          }}
        />
        <ProductsPageContent />
        <ContactCTA />
      </div>
    </PageTransition>
  );
}

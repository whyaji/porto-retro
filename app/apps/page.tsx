import type { Metadata } from "next";
import { appEntries } from "@/lib/data/apps";
import { getAppListJsonLd, pageMetadata } from "@/lib/seo";
import { AppsPageContent } from "@/components/apps/AppsPageContent";
import { ContactCTA } from "@/components/sections/ContactCTA";
import { PageTransition } from "@/components/ui/PageTransition";

export const metadata: Metadata = pageMetadata(
  {
    title: "Apps",
    description:
      "Free apps by Wahyu Patriaji that run in the browser: Denah Studio, a floor plan designer with land layout, 3D view, and PDF and DXF export.",
    path: "/apps",
  },
  {
    title: "Apps",
    description:
      "Free apps by Patriaworks that run in the browser: Denah Studio, a floor plan designer with land layout, 3D view, and PDF and DXF export.",
    path: "/apps",
  },
);

export default function AppsPage() {
  return (
    <PageTransition>
      <div className="w-full flex flex-col">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(getAppListJsonLd(appEntries)),
          }}
        />
        <AppsPageContent />
        <ContactCTA />
      </div>
    </PageTransition>
  );
}

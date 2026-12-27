import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import { StudioLoader } from "@/components/floor-plan/StudioLoader";
import { pageMetadata } from "@/lib/seo";
import "@/components/floor-plan/studio.css";

const archivo = Archivo({ subsets: ["latin"], variable: "--font-archivo", display: "swap" });

const copy = {
  title: "Denah Studio: Floor Plan Designer",
  description:
    "Draw architectural floor plans in the browser. Walls, doors, windows, furniture, live dimensions, a 3D walkthrough, and export to PDF, DXF, SVG, and GLB.",
  path: "/app/floor-plan",
};

export const metadata: Metadata = pageMetadata(copy, copy);

export const viewport: Viewport = {
  themeColor: "#f7f9f8",
  width: "device-width",
  initialScale: 1,
  colorScheme: "light dark",
};

export default function FloorPlanPage() {
  return (
    <div className={archivo.variable}>
      <h1 className="sr-only">{copy.title}</h1>
      <StudioLoader />
    </div>
  );
}

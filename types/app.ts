import type { LocalizedText, LocalizedTextList } from "@/types/company";

export interface AppScreenshot {
  /** Path under /public, 1600x1000 (16:10). */
  src: string;
  alt: LocalizedText;
  /** Shown under the image on /apps. */
  caption: LocalizedText;
}

/** An app that runs on this site and is listed on the homepage and /apps. */
export interface AppEntry {
  /** Stable id used as React key and anchor. */
  id: string;
  name: string;
  /** Short category, e.g. "Floor plan designer". */
  category: LocalizedText;
  /** One line: what the app does. */
  tagline: LocalizedText;
  /** Core functionality, most important first. The homepage shows the first ones. */
  features: LocalizedTextList;
  /** Route of the app on this site. */
  href: string;
  /** Brand color of the app, used as the mat around its main screenshot. */
  accent: string;
  /** The first one is the main preview, the rest appear on /apps. */
  screenshots: [AppScreenshot, ...AppScreenshot[]];
  /** schema.org applicationCategory, e.g. "DesignApplication". */
  schemaCategory: string;
  tech: string[];
}

import type { LocalizedText, LocalizedTextList } from "@/types/company";

/**
 * Development status of a product. The website must show this honestly:
 * `live` means it runs in production today, `in-development` means work has
 * started but nothing ships yet, `planned` means concept only.
 */
export type ProductStatus = "live" | "in-development" | "planned";

/**
 * Sales presentation for a product that can be bought today. Only products
 * with this block appear in the showcase (homepage, hero card, /products).
 */
export interface ProductShowcase {
  /** Landing page screenshot under /public, 1440x900 (16:10). */
  image: string;
  imageAlt: LocalizedText;
  /** Brand color of the product, used as the mat around its screenshot. */
  accent: string;
  /** Short product category, e.g. "Digital wedding invitations". */
  category: LocalizedText;
  /** Must match what the product's own site shows. */
  price: LocalizedText;
  priceNote: LocalizedText;
  /** Second destination, e.g. a demo or manual. */
  secondaryLink: { href: string; label: LocalizedText } | null;
}

export interface ProductEntry {
  /** Stable id used as React key and anchor. */
  id: string;
  /** Product name. Never a branded name we do not own. */
  name: LocalizedText;
  /** One line: what the product does. */
  tagline: LocalizedText;
  /** The user problem the product addresses. */
  problem: LocalizedText;
  /** Intended users, phrased as an audience, never as claimed customers. */
  users: LocalizedText;
  /** Core functionality, most important first. */
  features: LocalizedTextList;
  status: ProductStatus;
  /** Honest status note: where it runs, or what is still missing. */
  statusNote: LocalizedText;
  /** How AI is used. `null` when the product has no AI component. */
  aiRole: LocalizedText | null;
  /** Demo or product link. `null` when no link exists yet. */
  link: string | null;
  /** Technology involved. Planned stacks are prefixed with "Planned:". */
  tech: string[];
  /** Present only for products on sale today. */
  showcase?: ProductShowcase;
}

/** A product that is on sale: it always has a landing page to send people to. */
export type ShowcaseProduct = ProductEntry & {
  link: string;
  showcase: ProductShowcase;
};

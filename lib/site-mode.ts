export type SiteMode = "personal" | "company";

/**
 * Resolves the active site mode from `NEXT_PUBLIC_SITE_MODE`.
 *
 * The `NEXT_PUBLIC_` prefix matters: resume/company data is imported into
 * `"use client"` components, so the value is inlined into the browser bundle
 * at build time. Unknown or missing values fall back to "personal" so a typo
 * can never take the site down.
 */
const rawMode = process.env.NEXT_PUBLIC_SITE_MODE;

export const SITE_MODE: SiteMode = rawMode === "company" ? "company" : "personal";

export const IS_COMPANY_MODE = SITE_MODE === "company";

export const IS_PERSONAL_MODE = !IS_COMPANY_MODE;

/**
 * Feature flag for the roadmap list on /products: free tools, products in
 * development, and concepts. Hidden until `NEXT_PUBLIC_SHOW_PRODUCTS=true` is
 * set in company mode.
 *
 * Products on sale (entries with a `showcase` block in assets/products.json)
 * do not depend on this flag. They are always shown, in both site modes.
 */
export const IS_PRODUCT_ROADMAP_ENABLED =
  IS_COMPANY_MODE && process.env.NEXT_PUBLIC_SHOW_PRODUCTS === "true";

export type AiChatMode = "enabled" | "disabled" | "redirect";

const rawAiChatMode = process.env.NEXT_PUBLIC_AI_CHAT_MODE || "enabled";
export const AI_CHAT_MODE: AiChatMode =
  rawAiChatMode === "disabled" || rawAiChatMode === "redirect"
    ? rawAiChatMode
    : "enabled";

export const AI_CHAT_URL =
  process.env.NEXT_PUBLIC_AI_CHAT_URL || "https://chat.patriaworks.my.id";

import productsRaw from "@/assets/products.json";
import type { ProductEntry, ProductStatus, ShowcaseProduct } from "@/types/product";

export const productEntries: ProductEntry[] = productsRaw as ProductEntry[];

function isShowcaseProduct(product: ProductEntry): product is ShowcaseProduct {
  return product.showcase !== undefined && product.link !== null;
}

/** Products on sale today, each with its own landing page. */
export function getShowcaseProducts(): ShowcaseProduct[] {
  return productEntries.filter(isShowcaseProduct);
}

/** Everything else: free tools, work in progress, and concepts. */
export function getRoadmapProducts(): ProductEntry[] {
  return productEntries.filter((product) => !isShowcaseProduct(product));
}

/** External links start with http, internal product links do not. */
export function isExternalLink(link: string): boolean {
  return link.startsWith("http");
}

/** "https://resonator.id/" -> "resonator.id" */
export function getLinkDomain(link: string): string {
  return new URL(link).hostname;
}

/** Renders a status for display, e.g. "in-development" -> "IN DEVELOPMENT". */
export function formatProductStatus(status: ProductStatus): string {
  return status.replace("-", " ").toUpperCase();
}

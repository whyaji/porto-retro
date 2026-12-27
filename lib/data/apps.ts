import appsRaw from "@/assets/apps.json";
import type { AppEntry } from "@/types/app";

/**
 * Apps shown on the homepage and /apps, in order. An app under /app stays out
 * of the list until it has an entry in assets/apps.json.
 */
export const appEntries = appsRaw as unknown as AppEntry[];

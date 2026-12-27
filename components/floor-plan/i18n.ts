"use client";

import { useI18n } from "@/context/i18n-context";
import { ID } from "@/lib/floor-plan/i18n/id";

export type Tr = (text: string, values?: Record<string, string | number>) => string;

const fill = (text: string, values?: Record<string, string | number>) =>
  values ? text.replace(/\{(\w+)\}/g, (all, key: string) => String(values[key] ?? all)) : text;

const translators: Record<string, Tr> = {
  en: fill,
  id: (text, values) => fill(ID[text] ?? text, values),
};

/** Translator for the studio. English text is the key, so a missing entry stays readable. */
export function useTr(): Tr {
  const { locale } = useI18n();
  return translators[locale] ?? translators.en;
}

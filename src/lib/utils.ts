import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Language } from "@prisma/client";
import { PROPERTY_TIMEZONE } from "@/lib/dates";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

function localeFor(language?: Language) {
  return language === "FR" ? "fr-FR" : "en-GB";
}

export function formatCurrency(amount: number, currency = "TND", language?: Language) {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const code = (currency || "TND").trim().toUpperCase();
  const locale = language === "FR" ? "fr-FR" : "en-US";

  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })
      .format(safeAmount)
      .replace(code, `${code} `)
      .replace(/\s+/g, " ")
      .trim();
  } catch {
    const num = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(safeAmount);
    return `${num} ${code}`.trim();
  }
}

export function formatDate(date: Date | string, opts: Intl.DateTimeFormatOptions = {}, language?: Language) {
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(localeFor(language), {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: PROPERTY_TIMEZONE,
    ...opts,
  }).format(d);
}

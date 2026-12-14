export const compareNames = new Intl.Collator("pt-BR").compare;
export const compareNamesBase = new Intl.Collator("pt-BR", { sensitivity: "base" }).compare;
export const currencyBRL = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
export const compactBRL = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  maximumFractionDigits: 1,
});

export const brazilDay = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Fortaleza",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export const brazilMonth = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Fortaleza",
  year: "numeric",
  month: "2-digit",
});

export const brl = (value: number | null | undefined) => currencyBRL.format(Number(value ?? 0));

export function compactMoney(value: number) {
  return Math.abs(value) >= 100000 ? compactBRL.format(value) : brl(value);
}

export function parseMoney(input: string): number | null {
  const text = input.trim().replace(/^R\$\s*/, "");
  if (!text || !/^(?:\d+(?:[.,]\d{1,2})?|\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?)$/.test(text)) return null;
  const normalized = text.includes(",")
    ? text.replace(/\./g, "").replace(",", ".")
    : /^\d{1,3}(?:\.\d{3})+$/.test(text)
      ? text.replace(/\./g, "")
      : text;
  const value = Number(normalized);
  return Number.isFinite(value) && value >= 0 && value <= 1_000_000 ? value : null;
}

export function todayISO() {
  return brazilDay.format(new Date());
}

export function currentMonth() {
  return brazilMonth.format(new Date());
}

export function shiftMonth(month: string, delta: number) {
  const [year, m] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 2026, (m ?? 1) - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

export function monthLabel(month: string) {
  return new Date(`${month}-01T12:00:00Z`)
    .toLocaleDateString("pt-BR", { month: "short", year: "numeric", timeZone: "UTC" })
    .replace(" de ", "/");
}

export function longMonth(month: string) {
  const text = new Date(`${month}-01T12:00:00Z`).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatDateBR(date: string | null | undefined) {
  if (!date) return "—";
  const iso = date.slice(0, 10);
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export function dateInputFormat(date: string | null | undefined) {
  if (!date) return "";
  const [y, m, d] = date.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export function formatDateTime(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Fortaleza",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function daysUntilDue(dueDay: number | null, today = new Date()): number | null {
  if (dueDay == null) return null;
  const day = today.getDate();
  if (dueDay >= day) return dueDay - day;
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  return daysInMonth - day + dueDay;
}

export function monthRange(month: string) {
  const [year, m] = month.split("-").map(Number);
  return {
    start: new Date(Date.UTC(year ?? 2026, (m ?? 1) - 1, 1)),
    end: new Date(Date.UTC(year ?? 2026, m ?? 1, 0)),
  };
}

export function monthShort(month: string) {
  return new Date(`${month}-01T12:00:00Z`)
    .toLocaleDateString("pt-BR", { month: "short", timeZone: "UTC" })
    .replace(".", "");
}

export function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

const TONES = [1, 3, 5, 2, 6, 4, 7, 8, 9, 10] as const;
export function toneFor(seed: string) {
  let sum = 0;
  for (let i = 0; i < seed.length; i++) sum = (sum + seed.charCodeAt(i) * (i + 3)) % 997;
  return TONES[sum % TONES.length]!;
}

/** Classes de cor estáveis por nome (avatar / selo de servidor). */
export function toneClasses(seed: string) {
  const palette = [
    "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
    "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25",
    "bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25",
    "bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25",
    "bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/25",
    "bg-teal-500/12 text-teal-700 dark:text-teal-300 border-teal-500/25",
    "bg-orange-500/12 text-orange-700 dark:text-orange-300 border-orange-500/25",
    "bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 border-cyan-500/25",
    "bg-fuchsia-500/12 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-500/25",
    "bg-lime-500/12 text-lime-700 dark:text-lime-300 border-lime-500/25",
  ];
  return palette[toneFor(seed) % palette.length]!;
}

export function greeting(date = new Date()) {
  const hour = Number(
    new Intl.DateTimeFormat("pt-BR", {
      hour: "numeric",
      hour12: false,
      timeZone: "America/Sao_Paulo",
    }).format(date),
  );
  return hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
}

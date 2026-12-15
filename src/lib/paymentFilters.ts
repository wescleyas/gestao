/**
 * Filtros da tabela de pagamentos, por carteira.
 *
 * Mesma ideia dos filtros de clientes: busca, situação e ordenação ficam
 * guardadas por carteira, sobrevivem à navegação e à reabertura do app e não
 * vazam de uma carteira para a outra.
 */
import { useSyncExternalStore } from "react";
import type { PaymentStatus } from "@/lib/types";

export type PaymentSortKey = "name" | "due_day" | "value";

export type PaymentTableState = {
  query: string;
  status: PaymentStatus | "all";
  sort: PaymentSortKey;
  dir: "asc" | "desc";
};

const KEY = "gestao:payment-filters:v1";
const SORT_KEYS: PaymentSortKey[] = ["name", "due_day", "value"];

function defaults(): PaymentTableState {
  return { query: "", status: "all", sort: "due_day", dir: "asc" };
}

function sanitize(raw: unknown): PaymentTableState {
  const base = defaults();
  if (!raw || typeof raw !== "object") return base;
  const value = raw as Record<string, unknown>;
  const status =
    value.status === "pending" || value.status === "paid" || value.status === "inactive"
      ? value.status
      : "all";
  return {
    query: typeof value.query === "string" ? value.query : base.query,
    status,
    sort: SORT_KEYS.includes(value.sort as PaymentSortKey) ? (value.sort as PaymentSortKey) : base.sort,
    dir: value.dir === "desc" ? "desc" : "asc",
  };
}

function read(): Record<string, PaymentTableState> {
  try {
    const stored = localStorage.getItem(KEY);
    if (!stored) return {};
    const parsed = JSON.parse(stored) as Record<string, unknown>;
    const next: Record<string, PaymentTableState> = {};
    Object.entries(parsed).forEach(([tab, value]) => {
      next[tab] = sanitize(value);
    });
    return next;
  } catch {
    return {};
  }
}

let state = read();
const listeners = new Set<() => void>();
const fallback = new Map<string, PaymentTableState>();

function snapshot(tab: string): PaymentTableState {
  const stored = state[tab];
  if (stored) return stored;
  let empty = fallback.get(tab);
  if (!empty) {
    empty = defaults();
    fallback.set(tab, empty);
  }
  return empty;
}

function emit() {
  listeners.forEach((listener) => listener());
}

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignora */
  }
}

export function updatePaymentFilters(tab: string, patch: Partial<PaymentTableState>) {
  state = { ...state, [tab]: { ...snapshot(tab), ...patch } };
  persist();
  emit();
}

export function togglePaymentSort(tab: string, key: PaymentSortKey) {
  const current = snapshot(tab);
  updatePaymentFilters(tab, {
    sort: key,
    dir: current.sort === key && current.dir === "asc" ? "desc" : "asc",
  });
}

export function clearPaymentFilters(tab: string) {
  updatePaymentFilters(tab, { query: "", status: "all" });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePaymentFilters(tab: string) {
  return useSyncExternalStore(subscribe, () => snapshot(tab), () => snapshot(tab));
}

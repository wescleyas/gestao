/**
 * Filtros da tabela de clientes, compartilhados e persistidos.
 *
 * Ficam ativos ao navegar entre telas, trocar de carteira e reabrir o app.
 * Só saem pelo botão "Limpar" (ou "Limpar filtros" no estado vazio); a
 * ordenação escolhida é mantida ao limpar.
 */
import { useSyncExternalStore } from "react";
import type { ClientFilters, SortDir, SortKey } from "@/lib/types";

export type ClientTableState = ClientFilters & {
  query: string;
  sort: { key: SortKey; dir: SortDir };
};

const KEY = "gestao:client-filters:v1";
const SORT_KEYS: SortKey[] = ["name", "due_day"];

function defaults(): ClientTableState {
  return {
    query: "",
    apps: [],
    server: "",
    status: "all",
    sort: { key: "due_day", dir: "asc" },
  };
}

function sanitize(raw: unknown): ClientTableState {
  const base = defaults();
  if (!raw || typeof raw !== "object") return base;
  const value = raw as Record<string, unknown>;
  const sort = (value.sort ?? {}) as Record<string, unknown>;
  const key = SORT_KEYS.includes(sort.key as SortKey) ? (sort.key as SortKey) : base.sort.key;
  const dir: SortDir = sort.dir === "desc" ? "desc" : "asc";
  return {
    query: typeof value.query === "string" ? value.query : base.query,
    apps: Array.isArray(value.apps)
      ? value.apps.filter((item): item is string => typeof item === "string")
      : base.apps,
    server: typeof value.server === "string" ? value.server : base.server,
    status: value.status === "active" || value.status === "inactive" ? value.status : "all",
    sort: { key, dir },
  };
}

function read(): ClientTableState {
  try {
    const stored = localStorage.getItem(KEY);
    return stored ? sanitize(JSON.parse(stored)) : defaults();
  } catch {
    return defaults();
  }
}

let state = read();
const listeners = new Set<() => void>();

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

export function updateClientFilters(patch: Partial<ClientTableState>) {
  state = { ...state, ...patch };
  persist();
  emit();
}

export function toggleClientSort(key: SortKey) {
  updateClientFilters({
    sort:
      state.sort.key === key
        ? { key, dir: state.sort.dir === "asc" ? "desc" : "asc" }
        : { key, dir: "asc" },
  });
}

/** Limpa busca e filtros; mantém a ordenação. */
export function clearClientFilters() {
  updateClientFilters({ query: "", apps: [], server: "", status: "all" });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useClientFilters() {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

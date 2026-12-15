/**
 * Filtros da tabela de clientes, por carteira, compartilhados e persistidos.
 *
 * Cada carteira tem a própria busca, apps, servidor, situação e ordenação: o
 * que muda em "Clientes" não aparece em "Victor 2" e vice-versa. Os filtros
 * ficam ativos ao navegar entre telas e reabrir o app; só saem pelo botão
 * "Limpar" (ou "Limpar filtros" no estado vazio), que preserva a ordenação.
 */
import { useSyncExternalStore } from "react";
import type { ClientFilters, SortDir, SortKey } from "@/lib/types";

export type ClientTableState = ClientFilters & {
  query: string;
  sort: { key: SortKey; dir: SortDir };
};

const KEY = "gestao:client-filters:v2";
const LEGACY_KEY = "gestao:client-filters:v1";
const LEGACY_TAB = "Clientes";
const SORT_KEYS: SortKey[] = ["name", "due_day"];

type Store = Record<string, ClientTableState>;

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

function read(): Store {
  try {
    const stored = localStorage.getItem(KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as Record<string, unknown>;
      const next: Store = {};
      Object.entries(parsed).forEach(([tab, value]) => {
        next[tab] = sanitize(value);
      });
      return next;
    }
    const legacy = localStorage.getItem(LEGACY_KEY);
    return legacy ? { [LEGACY_TAB]: sanitize(JSON.parse(legacy)) } : {};
  } catch {
    return {};
  }
}

let state: Store = read();
const listeners = new Set<() => void>();
const fallback = new Map<string, ClientTableState>();

function snapshot(tab: string): ClientTableState {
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
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    /* ignora */
  }
}

export function updateClientFilters(tab: string, patch: Partial<ClientTableState>) {
  state = { ...state, [tab]: { ...snapshot(tab), ...patch } };
  persist();
  emit();
}

export function toggleClientSort(tab: string, key: SortKey) {
  const current = snapshot(tab).sort;
  updateClientFilters(tab, {
    sort:
      current.key === key
        ? { key, dir: current.dir === "asc" ? "desc" : "asc" }
        : { key, dir: "asc" },
  });
}

/** Limpa busca e filtros da carteira; mantém a ordenação. */
export function clearClientFilters(tab: string) {
  updateClientFilters(tab, { query: "", apps: [], server: "", status: "all" });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useClientFilters(tab: string) {
  return useSyncExternalStore(subscribe, () => snapshot(tab), () => snapshot(tab));
}

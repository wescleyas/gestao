/**
 * Estado da Pesquisa (termo e cliente selecionado).
 *
 * Fica em memória para sobreviver à navegação entre painéis: ao voltar de
 * Pagamentos para a Pesquisa, os resultados e o cliente aberto continuam lá.
 */
import { useSyncExternalStore } from "react";

type SearchState = { query: string; selectedId: string | null };

let state: SearchState = { query: "", selectedId: null };
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function setSearchQuery(query: string) {
  state = { query, selectedId: null };
  emit();
}

export function selectSearchClient(id: string | null) {
  state = { ...state, selectedId: id };
  emit();
}

export function searchSuggestion(name: string, id: string) {
  state = { query: name, selectedId: id };
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSearchState() {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

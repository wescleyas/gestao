/**
 * Retorno ao painel de origem.
 *
 * Quando uma ação parte de um painel (Início, Pesquisa, Vencimentos) e abre o
 * pagamento em Pagamentos, guardamos a rota (#/...) e a rolagem. Ao fechar ou
 * confirmar, o app volta para a mesma tela e restaura a posição.
 */
import type { NavigateFunction } from "react-router-dom";

const KEY = "gestao:origin:v1";

type Origin = {
  key: string;
  route: string;
  scrollY: number;
};

let pendingScroll: number | null = null;

/** Rota atual no formato do HashRouter, por exemplo "/clientes?tab=Victor%202". */
function currentRoute() {
  const hash = window.location.hash.replace(/^#/, "");
  return hash || "/";
}

export function rememberOrigin(key: string) {
  const origin: Origin = { key, route: currentRoute(), scrollY: window.scrollY };
  try {
    sessionStorage.setItem(KEY, JSON.stringify(origin));
  } catch {
    /* ignora */
  }
}

function readOrigin(): Origin | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Origin>;
    if (
      typeof parsed.key !== "string" ||
      typeof parsed.route !== "string" ||
      typeof parsed.scrollY !== "number"
    ) {
      return null;
    }
    return parsed as Origin;
  } catch {
    return null;
  }
}

export function clearOrigin() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignora */
  }
}

/** Volta ao painel que originou a ação. Retorna false se não houver origem válida. */
export function returnToOrigin(navigate: NavigateFunction, key: string | null) {
  if (!key) return false;
  const origin = readOrigin();
  if (!origin || origin.key !== key) return false;
  pendingScroll = origin.scrollY;
  clearOrigin();
  navigate(origin.route, { replace: true });
  return true;
}

/** Consome (uma única vez) a rolagem pendente de um retorno. */
export function takePendingScroll() {
  const value = pendingScroll;
  pendingScroll = null;
  return value;
}

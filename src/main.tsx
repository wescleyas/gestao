import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

/**
 * O Microsoft Graph devolve ?code=… na raiz do app. Move para a tela de
 * Backup no formato de hash antes de montar o roteador.
 */
if (typeof window !== "undefined" && !window.location.hash) {
  const params = new URLSearchParams(window.location.search);
  if (params.get("code") || params.get("error")) {
    const hash = `#/backup?${window.location.search.replace(/^\?/, "")}`;
    window.location.replace(`${window.location.pathname}${hash}`);
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

/**
 * Se o dispositivo já tem uma planilha vinculada, retoma a sincronização em
 * segundo plano sem carregar a biblioteca de Excel em quem nunca vinculou.
 */
try {
  const stored = localStorage.getItem("gestao:onedrive:config");
  const config = stored ? (JSON.parse(stored) as { file?: { id?: string } | null }) : null;
  if (config?.file?.id) {
    void import("./lib/onedrive");
  }
} catch {
  /* configuração ilegível: a tela de Backup explica como reconectar */
}

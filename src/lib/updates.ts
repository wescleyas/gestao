/**
 * Aviso de nova versão dentro do app instalado.
 *
 * Consulta o GitHub ao abrir o app (e ao voltar do segundo plano). O aviso é
 * discreto: fica acima da barra inferior, some ao dispensar e reaparece na
 * próxima abertura enquanto houver versão nova. No navegador não dispara.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { checkForUpdate, type UpdateInfo } from "@/lib/appUpdate";

const START_DELAY_MS = 1800;
const RESUME_THROTTLE_MS = 15 * 60 * 1000;

export function isInstalledApp() {
  return Capacitor.isNativePlatform();
}

/** Abre o download fora da WebView (navegador do sistema baixa e instala o APK). */
export function openDownload(url: string) {
  const link = document.createElement("a");
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function useUpdateNotice() {
  const enabled = isInstalledApp();
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const lastCheck = useRef(0);
  const inFlight = useRef(false);

  const check = useCallback(async () => {
    if (!enabled || inFlight.current) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    inFlight.current = true;
    setChecking(true);
    try {
      const next = await checkForUpdate();
      lastCheck.current = Date.now();
      setInfo(next.hasUpdate ? next : null);
    } finally {
      inFlight.current = false;
      setChecking(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(() => void check(), START_DELAY_MS);
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastCheck.current < RESUME_THROTTLE_MS) return;
      void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, check]);

  const dismiss = useCallback(() => {
    setDismissedVersion(info?.latest ?? null);
  }, [info?.latest]);

  const available = enabled && !!info?.hasUpdate;
  const visible = available && dismissedVersion !== info?.latest;

  return { enabled, info, checking, available, visible, check, dismiss };
}

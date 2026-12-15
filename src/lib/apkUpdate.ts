/**
 * Atualização do APK por dentro do app (Android).
 *
 * O plugin nativo AppUpdater baixa o APK com DownloadManager e abre o
 * instalador do sistema via FileProvider. Aqui fica o estado compartilhado
 * entre o aviso global, a tela de Ajustes e o diálogo de progresso.
 */
import { useSyncExternalStore } from "react";
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { toast } from "sonner";
import type { UpdateInfo } from "@/lib/appUpdate";

type ProgressEvent = { percent: number; downloaded: number; total: number };
type InstallResult = { status: "permission" | "installing" };

interface AppUpdaterPlugin {
  canInstall(): Promise<{ allowed: boolean }>;
  openInstallPermission(): Promise<void>;
  downloadAndInstall(options: { url: string; version: string; size: number }): Promise<InstallResult>;
  cancel(): Promise<void>;
  addListener(
    eventName: "progress",
    listener: (data: ProgressEvent) => void,
  ): Promise<PluginListenerHandle>;
}

const AppUpdater = registerPlugin<AppUpdaterPlugin>("AppUpdater");

export type ApkUpdatePhase = "idle" | "permission" | "downloading" | "installing" | "error";

export type ApkUpdateState = {
  phase: ApkUpdatePhase;
  version: string | null;
  percent: number;
  downloaded: number;
  total: number;
  message: string | null;
};

const INITIAL: ApkUpdateState = {
  phase: "idle",
  version: null,
  percent: 0,
  downloaded: 0,
  total: 0,
  message: null,
};

let state: ApkUpdateState = INITIAL;
const listeners = new Set<() => void>();
let progressHandle: PluginListenerHandle | null = null;
let permissionTimer: number | null = null;
let permissionResolver: ((allowed: boolean) => void) | null = null;
let cancelRequested = false;
let lastInfo: UpdateInfo | null = null;

function update(patch: Partial<ApkUpdateState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useApkUpdate() {
  return useSyncExternalStore(subscribe, () => state);
}

function stopPermissionPolling() {
  if (permissionTimer != null) {
    window.clearInterval(permissionTimer);
    permissionTimer = null;
  }
}

function waitForPermission(): Promise<boolean> {
  return new Promise((resolve) => {
    stopPermissionPolling();
    permissionResolver = resolve;
    const startedAt = Date.now();
    permissionTimer = window.setInterval(async () => {
      if (state.phase !== "permission" || cancelRequested || Date.now() - startedAt > 5 * 60 * 1000) {
        stopPermissionPolling();
        permissionResolver = null;
        resolve(false);
        return;
      }
      try {
        const { allowed } = await AppUpdater.canInstall();
        if (allowed && !cancelRequested) {
          stopPermissionPolling();
          permissionResolver = null;
          resolve(true);
        }
      } catch {
        /* tenta de novo no próximo ciclo */
      }
    }, 600);
  });
}

async function ensureProgressListener() {
  if (progressHandle || !Capacitor.isNativePlatform()) return;
  progressHandle = await AppUpdater.addListener("progress", (data) => {
    if (state.phase !== "downloading") return;
    const percent = Math.max(0, Math.min(100, Number(data.percent) || 0));
    update({
      percent,
      downloaded: Number(data.downloaded) || 0,
      total: Number(data.total) || state.total,
    });
  });
}

export function isApkUpdateSupported() {
  return Capacitor.isNativePlatform();
}

export async function startApkUpdate(info: UpdateInfo | null) {
  const url = info?.apkUrl;
  if (!info || !url) {
    toast.error("O release novo ainda não tem APK anexado.");
    return;
  }
  if (!Capacitor.isNativePlatform()) return;
  if (state.phase === "downloading" || state.phase === "installing") return;
  lastInfo = info;
  cancelRequested = false;
  stopPermissionPolling();
  permissionResolver?.(false);
  permissionResolver = null;
  await ensureProgressListener();

  while (!cancelRequested) {
    update({
      phase: "downloading",
      version: info.latest ?? info.current,
      percent: 0,
      downloaded: 0,
      total: info.apkSize ?? 0,
      message: null,
    });
    try {
      const result = await AppUpdater.downloadAndInstall({
        url,
        version: info.latest ?? "",
        size: info.apkSize ?? 0,
      });
      if (cancelRequested) break;
      if (result?.status === "permission") {
        update({ phase: "permission", percent: 0 });
        toast.info("Permita instalar apps desta fonte", {
          description: "Ative a opção nas configurações e volte ao app; o download começa sozinho.",
          duration: 6000,
        });
        const allowed = await waitForPermission();
        if (!allowed || cancelRequested) break;
        continue;
      }
      update({ phase: "installing", percent: 100 });
      return;
    } catch (error) {
      if (cancelRequested) break;
      const message = error instanceof Error ? error.message : String(error ?? "");
      if (message.includes("CANCELED")) break;
      const text = message || "Falha ao baixar a atualização.";
      update({ phase: "error", message: text });
      toast.error("Não foi possível atualizar", { description: text });
      return;
    }
  }
  if (!cancelRequested) update({ ...INITIAL });
}

export async function openApkInstallPermission() {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await AppUpdater.openInstallPermission();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível abrir as configurações.";
    toast.error(message);
  }
}

export async function cancelApkUpdate() {
  cancelRequested = true;
  stopPermissionPolling();
  const resolve = permissionResolver;
  permissionResolver = null;
  resolve?.(false);
  if (state.phase === "downloading") {
    try {
      await AppUpdater.cancel();
    } catch {
      /* o download já pode ter terminado */
    }
  }
  update({ ...INITIAL });
}

export function retryApkUpdate() {
  const info = lastInfo;
  update({ ...INITIAL });
  if (info) void startApkUpdate(info);
}

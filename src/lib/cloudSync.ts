/**
 * Sincronização da carteira entre dispositivos pela conta na nuvem.
 *
 * - grava a carteira inteira em uma linha por conta (`user_preferences`)
 * - mescla por registro usando `updated_at` + tombstones (sem perder edição)
 * - avisa os outros dispositivos por broadcast e consulta a cada 5 s
 */
import { useEffect, useSyncExternalStore } from "react";
import {
  CLOUD_DOC_KEY,
  CLOUD_URL,
  cloudSelect,
  openSignals,
  readDoc,
  writeDoc,
  type CloudUser,
} from "./cloud";
import {
  fromSnapshot,
  mergeDatabases,
  pruneTombstones,
  sameContent,
  toSnapshot,
  type CloudSnapshot,
} from "./merge";
import {
  applyRemoteDatabase,
  getDatabase,
  isDemoWallet,
  isPristine,
  subscribeDatabase,
} from "./store";
import type { Database } from "./types";
import { isSampleWallet } from "./seed";

export type CloudPhase = "off" | "connecting" | "syncing" | "ready" | "error";

export type CloudStatus = {
  phase: CloudPhase;
  account: CloudUser | null;
  lastSyncAt: string | null;
  error: string | null;
  pending: boolean;
};

const POLL_MS = 5_000;
const PUSH_DELAY = 1_000;

let status: CloudStatus = {
  phase: "off",
  account: null,
  lastSyncAt: null,
  error: null,
  pending: false,
};

const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((listener) => listener());
}
function patch(next: Partial<CloudStatus>) {
  status = { ...status, ...next };
  emit();
}

export function getCloudStatus() {
  return status;
}

export function useCloudStatus(): CloudStatus {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getCloudStatus,
    getCloudStatus,
  );
}

let userId: string | null = null;
let channel: { notify: () => void; close: () => void } | null = null;
let unsubscribe: (() => void) | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let busy = false;
let applying = false;
let queued = false;

function schedulePush() {
  patch({ pending: true });
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    void push();
  }, PUSH_DELAY);
}

async function push() {
  if (!userId || busy) {
    queued = true;
    return;
  }
  busy = true;
  patch({ phase: "syncing", error: null });
  try {
    const snapshot = toSnapshot(getDatabase());
    snapshot.tombstones = pruneTombstones(snapshot.tombstones);
    await writeDoc(userId, snapshot);
    patch({ phase: "ready", lastSyncAt: snapshot.updatedAt, pending: false, error: null });
    channel?.notify();
  } catch (caught) {
    patch({
      phase: "error",
      error: caught instanceof Error ? caught.message : "Falha ao enviar.",
      pending: true,
    });
  } finally {
    busy = false;
    if (queued) {
      queued = false;
      schedulePush();
    }
  }
}

async function pull() {
  if (!userId || busy) return;
  busy = true;
  patch({ phase: status.phase === "off" ? "connecting" : "syncing" });
  try {
    const { doc } = await readDoc<CloudSnapshot>(userId);
    const local = getDatabase();
    const fresh = isPristine() || isDemoWallet() || (isSampleWallet(local) && local.audit.length === 0);

    if (!doc) {
      /*
       * Primeira vez desta conta na nuvem. Se ela já usava o sistema original,
       * a carteira antiga toma o lugar da demonstração e vira o documento.
       */
      const legacy = await deviceOrLegacy(local, fresh);
      if (legacy) {
        applying = true;
        applyRemoteDatabase(legacy);
        applying = false;
      }
      patch({ phase: "ready", lastSyncAt: new Date().toISOString() });
      busy = false;
      await push();
      return;
    }

    // Aparelho recém-instalado não leva a demonstração para dentro da conta.
    const merged = fresh ? fromSnapshot(doc, local) : mergeDatabases(local, doc);
    if (!sameContent(merged, local)) {
      applying = true;
      applyRemoteDatabase(merged);
      applying = false;
    }
    patch({ phase: "ready", lastSyncAt: new Date().toISOString(), pending: false, error: null });
    busy = false;

    if (!sameContent(merged, doc)) await push();
  } catch (caught) {
    busy = false;
    patch({
      phase: "error",
      error: caught instanceof Error ? caught.message : "Falha ao receber.",
    });
  }
}

function reloadSoon(delay = 120) {
  setTimeout(() => void pull(), delay);
}

export async function startCloudSync(account: CloudUser) {
  if (userId === account.id) return;
  stopCloudSync();
  userId = account.id;
  patch({ phase: "connecting", account, error: null });

  channel = await openSignals(account.id, () => reloadSoon());
  unsubscribe = subscribeDatabase(() => {
    if (applying) return;
    schedulePush();
  });

  pollTimer = setInterval(() => {
    if (document.visibilityState === "visible") void pull();
  }, POLL_MS);

  window.addEventListener("online", onlineHandler);
  document.addEventListener("visibilitychange", visibilityHandler);

  await pull();
}

function onlineHandler() {
  void pull();
}

function visibilityHandler() {
  if (document.visibilityState === "visible") void pull();
}

export function stopCloudSync() {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = null;
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
  unsubscribe?.();
  unsubscribe = null;
  channel?.close();
  channel = null;
  window.removeEventListener("online", onlineHandler);
  document.removeEventListener("visibilitychange", visibilityHandler);
  userId = null;
  busy = false;
  patch({ phase: "off", account: null, pending: false });
}

/** Envia o que mudou e busca o que os outros dispositivos gravaram. */
export async function syncNow() {
  await push();
  await pull();
}

export async function pushNow() {
  await push();
}

/** Compatibilidade: URL do backend para diagnóstico na tela. */
export const CLOUD_HOST = new URL(CLOUD_URL).host;
export const CLOUD_DOC = CLOUD_DOC_KEY;

/** Liga e desliga a sincronização conforme a sessão. */
export function useCloudSync(session: { cloud?: boolean; cloudId?: string; email: string; name: string } | null) {
  useEffect(() => {
    if (!session?.cloud || !session.cloudId) {
      stopCloudSync();
      return;
    }
    void startCloudSync({ id: session.cloudId, email: session.email, name: session.name });
    return () => stopCloudSync();
  }, [session?.cloud, session?.cloudId, session?.email, session?.name]);
}

type LegacyClient = {
  id: string;
  name: string;
  tab: string;
  due_day: number | null;
  app: string | null;
  mac: string | null;
  app_key: string | null;
  server1: string | null;
  server2: string | null;
  server3: string | null;
  value: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

type LegacyApp = { id: string; name: string; created_at: string };
type LegacyClientApp = {
  id: string;
  client_id: string;
  app: string | null;
  mac: string | null;
  app_key: string | null;
  principal: boolean;
  notes: string | null;
  created_at: string;
};
type LegacyPayment = {
  id: string;
  client_id: string | null;
  client_name: string;
  client_tab: string;
  due_day: number | null;
  month: string;
  amount: number;
  account: string;
  paid_at: string;
  received_on: string | null;
  recorded_by: string;
};

/**
 * Lê a carteira que a conta já tinha no sistema original
 * (tabelas clients / client_apps / monthly_payments / apps / servers).
 */
async function readLegacy() {
  const [clients, clientApps, payments, apps, servers] = await Promise.all([
    cloudSelect<LegacyClient>("clients"),
    cloudSelect<LegacyClientApp>("client_apps"),
    cloudSelect<LegacyPayment>("monthly_payments"),
    cloudSelect<LegacyApp>("apps"),
    cloudSelect<LegacyApp>("servers"),
  ]);

  return {
    clients: clients.map((row) => ({ ...row, server4: null, value: row.value ?? 0 })),
    clientApps,
    payments,
    apps,
    servers,
  };
}

/**
 * Base que deve valer como ponto de partida: o que já existe neste aparelho ou,
 * num aparelho recém-instalado, a carteira antiga da conta.
 */
async function deviceOrLegacy(local: Database, fresh: boolean): Promise<Database | null> {
  if (!fresh) return null;
  try {
    const legacy = await readLegacy();
    if (!legacy.clients.length && !legacy.apps.length && !legacy.payments.length) return null;
    return {
      ...local,
      clients: legacy.clients,
      clientApps: legacy.clientApps,
      payments: legacy.payments,
      apps: legacy.apps.length ? legacy.apps : local.apps,
      servers: legacy.servers.length ? legacy.servers : local.servers,
      tombstones: {},
    };
  } catch {
    return null;
  }
}

/**
 * Traz a carteira antiga da conta para este aparelho. É o único passo manual:
 * depois disso tudo acompanha a conta sozinho.
 */
export async function importAccountWallet() {
  const legacy = await readLegacy();
  if (!legacy.clients.length && !legacy.apps.length && !legacy.payments.length) {
    throw new Error("Nenhuma carteira antiga foi encontrada nesta conta.");
  }
  const local = getDatabase();
  const next: Database = {
    ...local,
    clients: legacy.clients,
    clientApps: legacy.clientApps,
    payments: legacy.payments,
    apps: legacy.apps.length ? legacy.apps : local.apps,
    servers: legacy.servers.length ? legacy.servers : local.servers,
    tombstones: {},
    settings: { ...local.settings, lastSavedAt: new Date().toISOString() },
  };
  applyRemoteDatabase(next);
  await pushNow();
  return { clients: legacy.clients.length, payments: legacy.payments.length };
}

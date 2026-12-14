import { useSyncExternalStore } from "react";
import type { AppRowDraft, CatalogItem, Client, ClientApp, Database, Payment, SyncSettings } from "./types";
import { reconcileClientApps } from "./derive";
import { createEmptyDatabase, createSeedDatabase, isSampleWallet } from "./seed";
import { uid } from "./utils";
import { todayISO } from "./format";
import { stampDatabase } from "./merge";

const DB_KEY = "gestao:database:v2";
const PRISTINE_KEY = "gestao:pristine:v1";
const DEMO_KEY = "gestao:demo-wallet:v1";

/**
 * Base recém-instalada, nada foi digitado aqui.
 * Serve para saber que a conta na nuvem (ou a carteira antiga) pode tomar o lugar.
 */
export function isPristine() {
  try {
    return localStorage.getItem(PRISTINE_KEY) === "1";
  } catch {
    return false;
  }
}

/** A carteira em memória é só a demonstração, ainda não é dado de ninguém. */
export function isDemoWallet() {
  try {
    return localStorage.getItem(DEMO_KEY) === "1";
  } catch {
    return false;
  }
}

function settleData() {
  try {
    localStorage.removeItem(PRISTINE_KEY);
    localStorage.removeItem(DEMO_KEY);
  } catch {
    /* modo privado */
  }
}

function loadDatabase(): Database {
  if (typeof localStorage === "undefined") return createEmptyDatabase();
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (!raw) {
      const empty = createEmptyDatabase();
      localStorage.setItem(DB_KEY, JSON.stringify(empty));
      localStorage.setItem(PRISTINE_KEY, "1");
      return empty;
    }
    const parsed = JSON.parse(raw) as Database;
    if (!parsed || !Array.isArray(parsed.clients)) throw new Error("base inválida");
    return {
      ...parsed,
      clientApps: parsed.clientApps ?? [],
      clients: (parsed.clients ?? []).map((client) => ({
        ...client,
        server4: client.server4 ?? null,
      })),
      payments: parsed.payments ?? [],
      apps: parsed.apps ?? [],
      servers: parsed.servers ?? [],
      accounts: parsed.accounts ?? [],
      audit: parsed.audit ?? [],
      tombstones: parsed.tombstones ?? {},
      settings: {
        autoSync: true,
        lastPullAt: null,
        lastPushAt: null,
        fileName: "Gestão — base local",
        lastSavedAt: null,
        ...(parsed.settings as Partial<SyncSettings> | undefined),
      },
    };
  } catch {
    const empty = createEmptyDatabase();
    try {
      localStorage.setItem(DB_KEY, JSON.stringify(empty));
    } catch {
      /* modo privado sem persistência */
    }
    return empty;
  }
}

let state: Database = loadDatabase();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function persist(next: Database) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(next));
  } catch {
    /* armazenamento cheio: mantém a sessão em memória */
  }
}

export function getDatabase() {
  return state;
}

export function setDatabase(updater: (db: Database) => Database, message?: string) {
  const previous = state;
  const next = updater(state);
  const now = new Date().toISOString();
  const stamped: Database = {
    ...stampDatabase(previous, next, now),
    settings: {
      ...next.settings,
      lastSavedAt: now,
      ...(message ? { lastPushAt: now } : {}),
    },
  };
  state = stamped;
  persist(state);
  settleData();
  emit();
}

/** Aplica dados vindos da nuvem sem recarimbar (os carimbos servem para o merge). */
export function applyRemoteDatabase(next: Database) {
  state = {
    ...next,
    settings: { ...next.settings, lastPullAt: new Date().toISOString() },
  };
  persist(state);
  settleData();
  emit();
}

export function subscribeDatabase(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDatabase(): Database {
  return useSyncExternalStore(subscribeDatabase, getDatabase, getDatabase);
}

function audit(db: Database, action: string, entity: string, recordId: string | null = null): Database {
  return {
    ...db,
    audit: [
      { id: uid(), action, entity, recordId, at: new Date().toISOString() },
      ...db.audit,
    ].slice(0, 250),
  };
}

const clean = (value: string | null | undefined) => {
  const text = (value ?? "").trim();
  return text === "" ? null : text;
};

export type ClientDraft = {
  id?: string;
  name: string;
  tab: string;
  due_day: number | null;
  value: number;
  server1: string | null;
  server2: string | null;
  server3: string | null;
  server4: string | null;
  notes: string | null;
};

export function saveClient(draft: ClientDraft, rows: AppRowDraft[]) {
  const now = new Date().toISOString();
  const clientId = draft.id ?? uid();
  const finalRows = reconcileClientApps(
    rows.filter((row) => row.app || row.mac || row.app_key),
  );
  const main = finalRows.find((row) => row.principal) ?? finalRows[0];

  setDatabase((db) => {
    const existing = db.clients.find((client) => client.id === clientId);
    const client: Client = {
      id: clientId,
      name: draft.name.trim(),
      tab: draft.tab,
      due_day: draft.due_day,
      value: draft.value,
      app: clean(main?.app ?? null),
      mac: clean(main?.mac ?? null),
      app_key: clean(main?.app_key ?? null),
      server1: clean(draft.server1),
      server2: clean(draft.server2),
      server3: clean(draft.server3),
      server4: clean(draft.server4),
      notes: clean(draft.notes),
      created_at: existing?.created_at ?? now,
      updated_at: now,
    };
    const otherApps = db.clientApps.filter((app) => app.client_id !== clientId);
    const clientApps: ClientApp[] = finalRows.map((row) => ({
      id: row.id ?? uid(),
      client_id: clientId,
      app: clean(row.app),
      mac: clean(row.mac),
      app_key: clean(row.app_key),
      principal: !!row.principal,
      notes: clean(row.notes ?? null),
      created_at: now,
    }));
    const apps: Database["apps"] = [...db.apps];
    const servers: Database["servers"] = [...db.servers];
    for (const row of finalRows) {
      const name = clean(row.app);
      if (name && !apps.some((a) => a.name.toLowerCase() === name.toLowerCase()))
        apps.push({ id: uid(), name, created_at: now });
    }
    for (const name of [client.server1, client.server2, client.server3, client.server4]) {
      if (name && !servers.some((s) => s.name.toLowerCase() === name.toLowerCase()))
        servers.push({ id: uid(), name, created_at: now });
    }
    return audit(
      {
        ...db,
        clients: [...db.clients.filter((c) => c.id !== clientId), client],
        clientApps: [...otherApps, ...clientApps],
        apps,
        servers,
      },
      existing ? "update" : "create",
      "clients",
      clientId,
    );
  });
  return clientId;
}

export function deleteClients(ids: string[]) {
  if (!ids.length) return;
  setDatabase((db) => {
    const set = new Set(ids);
    return audit(
      {
        ...db,
        clients: db.clients.filter((client) => !set.has(client.id)),
        clientApps: db.clientApps.filter((app) => !set.has(app.client_id)),
      },
      "delete",
      "clients",
      ids.join(","),
    );
  }, "delete");
}

export function restoreClients(clients: Client[], apps: ClientApp[]) {
  if (!clients.length) return;
  setDatabase((db) => ({
    ...db,
    clients: [...db.clients.filter((row) => !clients.some((client) => client.id === row.id)), ...clients],
    clientApps: [
      ...db.clientApps.filter((row) => !apps.some((app) => app.id === row.id)),
      ...apps,
    ],
  }));
}

export function addCatalogItem(kind: "apps" | "servers", name: string) {
  const trimmed = name.trim();
  if (!trimmed) return false;
  const list = state[kind];
  if (list.some((item) => item.name.toLowerCase() === trimmed.toLowerCase())) return false;
  setDatabase((db) => ({
    ...db,
    [kind]: [...db[kind], { id: uid(), name: trimmed, created_at: new Date().toISOString() }],
  }));
  return true;
}

export function removeCatalogItem(kind: "apps" | "servers", id: string) {
  setDatabase((db) => ({
    ...db,
    [kind]: db[kind].filter((item: CatalogItem) => item.id !== id),
  }));
}

export function usageOf(kind: "apps" | "servers", name: string, db: Database = state) {
  if (kind === "servers")
    return db.clients.filter((c) =>
      [c.server1, c.server2, c.server3, c.server4].includes(name),
    ).length;
  return db.clients.filter((client) => client.app === name).length;
}

export type PaymentInput = {
  clientId: string;
  month: string;
  account: string;
  amount: number;
  receivedOn: string;
  additionalMonths?: { month: string; amount: number }[];
  dueDay?: number | null;
};

export function confirmPayment(input: PaymentInput) {
  const now = new Date().toISOString();
  setDatabase((db) => {
    const client = db.clients.find((c) => c.id === input.clientId);
    if (!client) return db;
    const references = [input.month, ...(input.additionalMonths?.map((row) => row.month) ?? [])];
    const snapshots: Payment[] = references.map((month, index) => ({
      id: uid(),
      client_id: client.id,
      client_name: client.name,
      client_tab: client.tab,
      due_day: input.dueDay ?? client.due_day,
      month: `${month}-01`,
      amount: index === 0 ? input.amount : (input.additionalMonths?.[index - 1]?.amount ?? client.value),
      account: input.account,
      paid_at: now,
      received_on: input.receivedOn,
      recorded_by: "Você",
    }));
    const referencesSet = new Set(snapshots.map((row) => row.month));
    const clients =
      input.dueDay != null && input.dueDay !== client.due_day
        ? db.clients.map((row) =>
            row.id === client.id
              ? { ...row, due_day: input.dueDay ?? row.due_day, updated_at: now }
              : row,
          )
        : db.clients;
    return audit(
      {
        ...db,
        clients,
        payments: [
          ...db.payments.filter((row) => !(row.client_id === client.id && referencesSet.has(row.month))),
          ...snapshots,
        ],
      },
      "payment",
      "monthly_payments",
      client.id,
    );
  }, "payment");
}

export function undoPayment(clientId: string, month: string) {
  setDatabase(
    (db) => ({
      ...db,
      payments: db.payments.filter(
        (row) => !(row.client_id === clientId && row.month === `${month}-01`),
      ),
    }),
    "payment",
  );
}

export type BatchInput = {
  clients: Client[];
  month: string;
  entries: { clientId: string; account: string; amount: number }[];
  receivedOn: string;
};

export function confirmBatchPayments({ clients, month, entries, receivedOn }: BatchInput) {
  const now = new Date().toISOString();
  setDatabase((db) => {
    const byId = new Map(clients.map((client) => [client.id, client]));
    const payments: Payment[] = entries.map((entry) => {
      const client = byId.get(entry.clientId)!;
      return {
        id: uid(),
        client_id: client.id,
        client_name: client.name,
        client_tab: client.tab,
        due_day: client.due_day,
        month: `${month}-01`,
        amount: entry.amount,
        account: entry.account,
        paid_at: now,
        received_on: receivedOn,
        recorded_by: "Você",
      };
    });
    const ids = new Set(entries.map((entry) => entry.clientId));
    return audit(
      {
        ...db,
        payments: [
          ...db.payments.filter(
            (row) => !(row.month === `${month}-01` && row.client_id && ids.has(row.client_id)),
          ),
          ...payments,
        ],
      },
      "payment_batch",
      "monthly_payments",
      entries.map((entry) => entry.clientId).join(","),
    );
  }, "payment");
}

export function updateSettings(patch: Partial<SyncSettings>) {
  setDatabase((db) => ({ ...db, settings: { ...db.settings, ...patch } }));
}

export function markPulled(fileName?: string) {
  setDatabase((db) => ({
    ...db,
    settings: {
      ...db.settings,
      lastPullAt: new Date().toISOString(),
      ...(fileName ? { fileName } : {}),
    },
  }));
}

export function replaceDatabase(next: Database) {
  const now = new Date().toISOString();
  const normalized: Database = stampDatabase(state, {
    ...createEmptyDatabase(),
    ...next,
    clients: (next.clients ?? []).map((client) => ({
      ...client,
      server4: client.server4 ?? null,
    })),
    clientApps: next.clientApps ?? [],
    payments: next.payments ?? [],
    apps: next.apps ?? [],
    servers: next.servers ?? [],
    audit: next.audit ?? [],
    version: 1,
    settings: { ...state.settings, ...next.settings, lastSavedAt: now },
    createdAt: next.createdAt ?? now,
  }, now);
  state = normalized;
  persist(state);
  settleData();
  emit();
}

export function resetDemoData() {
  const seed = createSeedDatabase();
  state = { ...seed, settings: { ...seed.settings, lastSavedAt: new Date().toISOString() } };
  persist(state);
  try {
    localStorage.setItem(DEMO_KEY, "1");
  } catch {
    /* modo privado */
  }
  emit();
}

/**
 * Troca a demonstração por uma carteira vazia ao entrar numa conta de verdade:
 * conta nova nunca herda os clientes de exemplo. Vale também para navegadores
 * que ainda guardam a base de exemplo de versões anteriores.
 */
export function discardDemoWallet() {
  if (!isDemoWallet() && !(isSampleWallet(state) && state.audit.length === 0)) return;
  state = createEmptyDatabase();
  persist(state);
  try {
    localStorage.removeItem(DEMO_KEY);
    localStorage.setItem(PRISTINE_KEY, "1");
  } catch {
    /* modo privado */
  }
  emit();
}

export function clearAllData() {
  const empty: Database = {
    version: 1,
    clients: [],
    clientApps: [],
    payments: [],
    apps: [],
    servers: [],
    accounts: [{ name: "Mercado Pago" }, { name: "PicPay" }],
    settings: {
      autoSync: true,
      lastPullAt: null,
      lastPushAt: null,
      fileName: null,
      lastSavedAt: new Date().toISOString(),
    },
    audit: [],
    createdAt: new Date().toISOString(),
  };
  state = empty;
  persist(state);
  emit();
}

/**
 * Devolve a carteira ao estado de instalação: cadastro, pagamentos e histórico
 * saem. O catálogo de apps/servidores e as contas padrão continuam, para o app
 * não recriar itens equivalentes com outros ids (o que duplicaria tudo na
 * sincronização por conta).
 */
export function resetWallet() {
  replaceDatabase({
    ...createEmptyDatabase(),
    apps: state.apps,
    servers: state.servers,
    accounts: state.accounts,
    settings: state.settings,
  });
}

export function todayForInput() {
  return todayISO();
}

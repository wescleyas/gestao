import type { CatalogItem, Client, ClientApp, Database, Payment, SyncSettings } from "./types";

/** Coleções sincronizadas entre dispositivos. */
export const SYNCED = ["clients", "clientApps", "payments", "apps", "servers"] as const;
export type SyncedName = (typeof SYNCED)[number];

export type Tombstones = Record<string, string>;

/** Documento único gravado na conta: tudo o que vale para todos os dispositivos. */
export type CloudSnapshot = {
  version: 1;
  updatedAt: string;
  clients: Client[];
  clientApps: ClientApp[];
  payments: Payment[];
  apps: CatalogItem[];
  servers: CatalogItem[];
  settings: SyncSettings;
  tombstones: Tombstones;
};

type Row = { id: string; updated_at?: string };

const stampOf = (row: Row) => row.updated_at ?? "";
const key = (collection: string, id: string) => `${collection}:${id}`;

function rows<T extends Row>(db: Database, name: SyncedName): T[] {
  return (db[name] as unknown as T[]) ?? [];
}

/**
 * Marca com `updated_at` apenas as linhas que mudaram desde o último estado e
 * registra tombstones das que desapareceram. É o que permite resolver conflitos
 * entre dispositivos sem perder edições.
 */
export function stampDatabase(prev: Database, next: Database, now = new Date().toISOString()): Database {
  const tombstones: Tombstones = { ...(prev.tombstones ?? {}) };
  const out = { ...next, tombstones } as Database;

  for (const name of SYNCED) {
    const before = new Map<string, string>();
    for (const row of rows(prev, name)) before.set(row.id, JSON.stringify(row));

    const stamped = rows(next, name).map((row) => {
      const previous = before.get(row.id);
      before.delete(row.id);
      if (previous === undefined) return { ...row, updated_at: now };
      if (previous === JSON.stringify(row)) return row;
      return { ...row, updated_at: now };
    });

    for (const id of before.keys()) tombstones[key(name, id)] = now;
    for (const row of stamped) delete tombstones[key(name, row.id)];
    (out as unknown as Record<string, unknown>)[name] = stamped;
  }

  return out;
}

/** Escolhe a versão mais recente de cada linha e aplica as exclusões. */
export function mergeDatabases(local: Database, remote: CloudSnapshot): Database {
  const tombstones: Tombstones = { ...(local.tombstones ?? {}) };
  for (const [id, at] of Object.entries(remote.tombstones ?? {})) {
    if (!tombstones[id] || tombstones[id] < at) tombstones[id] = at;
  }

  const out = { ...local, tombstones } as Database;

  for (const name of SYNCED) {
    const map = new Map<string, Row>();
    for (const row of rows(local, name) as Row[]) map.set(row.id, row);
    for (const row of (remote[name] as unknown as Row[]) ?? []) {
      const mine = map.get(row.id);
      if (!mine || stampOf(mine) <= stampOf(row)) map.set(row.id, row);
    }

    const kept = [...map.values()].filter((row) => {
      const deletedAt = tombstones[key(name, row.id)];
      return !deletedAt || deletedAt < stampOf(row);
    });

    (out as unknown as Record<string, unknown>)[name] = kept;
  }

  const remoteIsNewer = (remote.updatedAt ?? "") > (local.settings.lastSavedAt ?? "");
  out.settings = remoteIsNewer ? { ...local.settings, ...remote.settings } : local.settings;
  return out;
}

export function toSnapshot(db: Database): CloudSnapshot {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    clients: db.clients ?? [],
    clientApps: db.clientApps ?? [],
    payments: db.payments ?? [],
    apps: db.apps ?? [],
    servers: db.servers ?? [],
    settings: db.settings,
    tombstones: db.tombstones ?? {},
  };
}

export function fromSnapshot(snapshot: CloudSnapshot, base: Database): Database {
  return {
    ...base,
    clients: snapshot.clients ?? [],
    clientApps: snapshot.clientApps ?? [],
    payments: snapshot.payments ?? [],
    apps: snapshot.apps ?? [],
    servers: snapshot.servers ?? [],
    settings: { ...base.settings, ...snapshot.settings },
    tombstones: snapshot.tombstones ?? {},
  };
}

/** Compara o conteúdo que realmente importa (sem carimbos de hora de sessão). */
export function sameContent(a: Database, b: Database | CloudSnapshot) {
  for (const name of SYNCED) {
    const left = JSON.stringify(rows(a, name));
    const right = JSON.stringify((b as unknown as Database)[name] ?? []);
    if (left !== right) return false;
  }
  return true;
}

/** Tombstones antigos não precisam viajar para sempre. */
export function pruneTombstones(tombstones: Tombstones, days = 45) {
  const limit = Date.now() - days * 86_400_000;
  return Object.fromEntries(Object.entries(tombstones).filter(([, at]) => Date.parse(at) >= limit));
}

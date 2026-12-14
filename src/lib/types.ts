export type CatalogItem = {
  id: string;
  name: string;
  created_at: string;
  updated_at?: string;
};

export type Client = {
  id: string;
  name: string;
  tab: string;
  due_day: number | null;
  /** Espelho do aplicativo principal (compatível com planilhas antigas). */
  app: string | null;
  mac: string | null;
  app_key: string | null;
  server1: string | null;
  server2: string | null;
  server3: string | null;
  server4: string | null;
  value: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type ClientApp = {
  id: string;
  client_id: string;
  app: string | null;
  mac: string | null;
  app_key: string | null;
  principal: boolean;
  notes: string | null;
  created_at: string;
  updated_at?: string;
};

export type Payment = {
  id: string;
  client_id: string | null;
  /** Snapshot imutável do cliente no momento do recebimento. */
  client_name: string;
  client_tab: string;
  due_day: number | null;
  /** Referência da mensalidade no formato YYYY-MM-01. */
  month: string;
  amount: number;
  account: string;
  paid_at: string;
  received_on: string | null;
  recorded_by: string;
  updated_at?: string;
};

export type SyncSettings = {
  autoSync: boolean;
  lastPullAt: string | null;
  lastPushAt: string | null;
  fileName: string | null;
  lastSavedAt: string | null;
};

export type LocalAccount = {
  name: string;
  email: string;
  passwordHash: string;
  salt: string;
  createdAt: string;
};

export type AuditEntry = {
  id: string;
  action: string;
  entity: string;
  recordId: string | null;
  at: string;
};

export type Database = {
  version: number;
  clients: Client[];
  clientApps: ClientApp[];
  apps: CatalogItem[];
  servers: CatalogItem[];
  payments: Payment[];
  accounts: { name: string }[];
  settings: SyncSettings;
  audit: AuditEntry[];
  createdAt: string;
  /** Exclusões recentes, para que outro dispositivo não ressuscite o registro. */
  tombstones?: Record<string, string>;
};

export type AppRowDraft = {
  id?: string | undefined;
  app: string | null;
  mac: string | null;
  app_key: string | null;
  principal: boolean;
  notes?: string | null;
};

export type SortKey = "name" | "due_day";
export type SortDir = "asc" | "desc";
export type PaymentStatus = "pending" | "paid" | "inactive";
export type ClientFilters = { apps: string[]; server: string; status: "all" | "active" | "inactive" };

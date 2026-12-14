import type {
  AppRowDraft,
  Client,
  ClientApp,
  ClientFilters,
  Payment,
  PaymentStatus,
  SortDir,
  SortKey,
} from "./types";
import { compareNames, compareNamesBase, currentMonth, shiftMonth, todayISO } from "./format";

export const CLIENT_TABS = ["Clientes", "Victor 2"] as const;
export const ACCOUNTS = ["Mercado Pago", "PicPay"] as const;

/** Conta sugerida ao confirmar pagamento. */
export const DEFAULT_ACCOUNT = "PicPay";

export function defaultPaymentAccount(accounts: string[]) {
  return accounts.includes(DEFAULT_ACCOUNT) ? DEFAULT_ACCOUNT : accounts[0] ?? DEFAULT_ACCOUNT;
}

export function isClientTab(tab: string): boolean {
  return CLIENT_TABS.some((option) => option === tab);
}

const appName = (name: string | null) => (name ?? "").trim().toLocaleLowerCase("pt-BR");
const clean = (value: string | null) => value?.trim() || null;

/** Junta apenas cópias vazias/compatíveis; credenciais diferentes continuam separadas. */
export function reconcileClientApps<T extends AppRowDraft>(rows: T[], main?: Client | null): T[] {
  const result: T[] = [];
  for (const row of rows) {
    const current: T = { ...row, mac: clean(row.mac), app_key: clean(row.app_key) };
    const duplicate = result.findIndex(
      (other) =>
        appName(other.app) === appName(current.app) &&
        (!other.mac || !current.mac || other.mac === current.mac) &&
        (!other.app_key || !current.app_key || other.app_key === current.app_key),
    );
    if (duplicate < 0) {
      result.push(current);
      continue;
    }
    const previous = result[duplicate]!;
    const preferred = current.mac || current.app_key ? current : previous;
    result[duplicate] = {
      ...preferred,
      mac: previous.mac || current.mac,
      app_key: previous.app_key || current.app_key,
      principal: previous.principal || current.principal,
      notes: preferred.notes ?? previous.notes ?? null,
    };
  }
  if (main && (main.app || main.mac || main.app_key)) {
    const match = result.find(
      (row) =>
        appName(row.app) === appName(main.app) &&
        (!clean(main.mac) || !row.mac || row.mac === clean(main.mac)) &&
        (!clean(main.app_key) || !row.app_key || row.app_key === clean(main.app_key)),
    );
    if (match) {
      match.mac ||= clean(main.mac);
      match.app_key ||= clean(main.app_key);
      result.forEach((row) => {
        row.principal = row === match;
      });
    }
  }
  return ensurePrincipal(result);
}

export function ensurePrincipal<T extends { principal: boolean }>(rows: T[]): T[] {
  if (!rows.length) return rows;
  const idx = rows.findIndex((row) => row.principal);
  const p = idx < 0 ? 0 : idx;
  return rows.map((row, i) => ({ ...row, principal: i === p }));
}

export function clientAppRows(client: Client | null, apps: ClientApp[]): AppRowDraft[] {
  const rows: AppRowDraft[] = [];
  if (client && (client.app || client.mac || client.app_key)) {
    rows.push({ app: client.app, mac: client.mac, app_key: client.app_key, principal: true });
  }
  rows.push(
    ...apps.map((app) => ({
      id: app.id,
      app: app.app,
      mac: app.mac,
      app_key: app.app_key,
      principal: app.principal,
      notes: app.notes,
    })),
  );
  return reconcileClientApps(rows, client);
}

export function clientServers(
  client: Pick<Client, "server1" | "server2" | "server3" | "server4">,
): string[] {
  return [client.server1, client.server2, client.server3, client.server4].filter(
    (s): s is string => !!s && s.trim() !== "",
  );
}

export function availableServers<T extends { name: string }>(
  all: T[],
  chosenElsewhere: (string | null | undefined)[],
): T[] {
  const used = new Set(
    chosenElsewhere.map((s) => (s ?? "").trim().toLocaleLowerCase("pt-BR")).filter(Boolean),
  );
  return all.filter((s) => !used.has(s.name.trim().toLocaleLowerCase("pt-BR")));
}

export function serverOptions(
  all: { name: string }[],
  chosenElsewhere: (string | null | undefined)[],
  ownValue: string,
): string[] {
  const names = availableServers(all, chosenElsewhere).map((s) => s.name);
  const own = ownValue.trim();
  if (!names.length || !own) return names;
  if (names.some((n) => n.trim().toLocaleLowerCase("pt-BR") === own.toLocaleLowerCase("pt-BR"))) return names;
  return [own, ...names];
}

export function sortClients<T extends Pick<Client, "name" | "due_day">>(
  list: T[],
  key: SortKey,
  dir: SortDir,
): T[] {
  const mult = dir === "asc" ? 1 : -1;
  return [...list].sort((a, b) => {
    if (key === "due_day") {
      if (a.due_day == null && b.due_day == null) return compareNames(a.name, b.name);
      if (a.due_day == null) return 1;
      if (b.due_day == null) return -1;
      if (a.due_day !== b.due_day) return (a.due_day - b.due_day) * mult;
      return compareNamesBase(a.name, b.name);
    }
    return compareNamesBase(a.name, b.name) * mult;
  });
}

export function matchesFilters(c: Client, f: ClientFilters): boolean {
  if (f.apps.length && !(c.app && f.apps.includes(c.app))) return false;
  if (f.server && ![c.server1, c.server2, c.server3, c.server4].includes(f.server)) return false;
  if (f.status === "active" && c.due_day == null) return false;
  if (f.status === "inactive" && c.due_day != null) return false;
  return true;
}

export function clientStatusSummary(
  clients: Pick<Client, "tab" | "due_day" | "value">[],
  tab: string,
  status: ClientFilters["status"],
) {
  let total = 0;
  let revenue = 0;
  for (const client of clients) {
    if (client.tab !== tab) continue;
    if (status === "active" && client.due_day == null) continue;
    if (status === "inactive" && client.due_day != null) continue;
    total++;
    revenue += Number(client.value ?? 0);
  }
  return { total, revenue };
}

export function dueDate(client: Pick<Client, "due_day">, month: string): string | null {
  if (client.due_day == null) return null;
  const last = new Date(`${shiftMonth(month, 1)}-01T12:00:00Z`);
  last.setUTCDate(0);
  const day = Math.min(client.due_day, last.getUTCDate());
  return `${month}-${String(day).padStart(2, "0")}`;
}

export function paymentStatus(
  client: Pick<Client, "id" | "due_day">,
  payments: Payment[],
  month: string,
): PaymentStatus {
  if (client.due_day == null) return "inactive";
  return payments.some((p) => p.client_id === client.id && p.month === `${month}-01`) ? "paid" : "pending";
}

export function indexMonth(payments: Payment[], month: string) {
  const byClient = new Map<string, Payment>();
  const reference = `${month}-01`;
  for (const payment of payments) {
    if (payment.month !== reference) continue;
    if (payment.client_id && !byClient.has(payment.client_id)) byClient.set(payment.client_id, payment);
  }
  const status = (client: Pick<Client, "id" | "due_day">): PaymentStatus => {
    if (client.due_day == null) return "inactive";
    return byClient.has(client.id) ? "paid" : "pending";
  };
  return { byClient, status, reference };
}

export function isPaymentOverdue(
  client: Pick<Client, "due_day">,
  month: string,
  status: PaymentStatus,
  today = todayISO(),
) {
  const date = dueDate(client, month);
  return status === "pending" && date != null && date < today;
}

export function dailyDue(clients: Client[], payments: Payment[], now = new Date()) {
  const today = todayISO();
  const next = new Date(`${today}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const tomorrow = next.toISOString().slice(0, 10);
  const forDate = (date: string) => {
    const status = indexMonth(payments, date.slice(0, 7)).status;
    return clients
      .filter((c) => dueDate(c, date.slice(0, 7)) === date && status(c) === "pending")
      .sort(
        (a, b) =>
          compareNamesBase(a.tab, b.tab) ||
          compareNamesBase(a.name, b.name) ||
          compareNames(a.name, b.name) ||
          compareNames(a.id, b.id),
      );
  };
  return {
    today: forDate(today),
    tomorrow: forDate(tomorrow),
    date: today,
    tomorrowDate: tomorrow,
    now,
  };
}

export function monthProgress(clients: Client[], payments: Payment[], month: string) {
  const status = indexMonth(payments, month).status;
  let paid = 0;
  let total = 0;
  for (const client of clients) {
    const s = status(client);
    if (s === "inactive") continue;
    total++;
    if (s === "paid") paid++;
  }
  return {
    paid,
    total,
    pending: total - paid,
    percent: total ? Math.round((paid / total) * 100) : 0,
  };
}

export type MonthlyPoint = {
  month: string;
  amount: number;
  wallets: Record<string, number>;
  accounts: Record<string, number>;
};

export function receiptDate(payment: Pick<Payment, "received_on" | "paid_at">) {
  return payment.received_on ?? payment.paid_at.slice(0, 10);
}

export function paymentInsights(
  clients: Client[],
  payments: Payment[],
  month: string,
  tab = "all",
  periodFrom = month,
  now = new Date(),
) {
  const base = clients.filter((c) => tab === "all" || c.tab === tab);
  const filtered = payments.filter((p) => tab === "all" || p.client_tab === tab);
  const monthly: MonthlyPoint[] = Array.from({ length: 12 }, (_, i) => ({
    month: shiftMonth(month, i - 11),
    amount: 0,
    wallets: {},
    accounts: {},
  }));
  const months = new Map(monthly.map((row) => [row.month, row]));
  const wallets = new Map<string, number>();
  const accounts = new Map<string, number>();
  let received = 0;
  let periodReceived = 0;
  let periodReferenceReceived = 0;

  for (const payment of filtered) {
    const receiptMonth = receiptDate(payment).slice(0, 7);
    const referenceMonth = payment.month.slice(0, 7);
    const amount = Number(payment.amount);
    if (receiptMonth >= periodFrom && receiptMonth <= month) periodReceived += amount;
    if (referenceMonth >= periodFrom && referenceMonth <= month) periodReferenceReceived += amount;
    const bucket = months.get(receiptMonth);
    if (bucket) {
      bucket.amount += amount;
      bucket.wallets[payment.client_tab] = (bucket.wallets[payment.client_tab] ?? 0) + amount;
      bucket.accounts[payment.account] = (bucket.accounts[payment.account] ?? 0) + amount;
    }
    if (receiptMonth !== month) continue;
    received += amount;
    wallets.set(payment.client_tab, (wallets.get(payment.client_tab) ?? 0) + amount);
    accounts.set(payment.account, (accounts.get(payment.account) ?? 0) + amount);
  }

  const status = indexMonth(payments, month).status;
  const pendingClients = base.filter((c) => status(c) === "pending");
  const today = todayISO();
  const overdueClients = pendingClients.filter((c) => {
    const date = dueDate(c, month);
    return date != null && date < today;
  });
  const sum = (rows: Client[]) => rows.reduce((total, c) => total + Number(c.value ?? 0), 0);
  const previous = months.get(shiftMonth(month, -1));
  const grouped = (values: Map<string, number>, prev?: Record<string, number>) =>
    [...values].map(([name, amount]) => ({ name, amount, previous: prev?.[name] ?? 0 }));

  const [fromYear, fromMonth] = periodFrom.split("-").map(Number);
  const [toYear, toMonth] = month.split("-").map(Number);
  const periodMonths = ((toYear ?? 0) - (fromYear ?? 0)) * 12 + (toMonth ?? 0) - (fromMonth ?? 0) + 1;
  const expected =
    base
      .filter((client) => client.due_day != null)
      .reduce((total, client) => total + Number(client.value ?? 0), 0) * periodMonths;

  return {
    period: {
      from: periodFrom,
      to: month,
      months: Math.max(1, periodMonths),
      expected,
      received: periodReceived,
      referenceReceived: periodReferenceReceived,
    },
    monthly,
    received,
    pending: sum(pendingClients),
    overdue: sum(overdueClients),
    overdueClients,
    overdueCount: overdueClients.length,
    activeCount: base.filter((c) => c.due_day != null).length,
    pendingCount: pendingClients.length,
    wallets: grouped(wallets, previous?.wallets),
    accounts: grouped(accounts, previous?.accounts),
    now,
  };
}

export function monthlyComparison(monthly: MonthlyPoint[]) {
  const current = monthly.at(-1)?.amount ?? 0;
  const previous = monthly.at(-2)?.amount ?? 0;
  return {
    current,
    previous,
    delta: current - previous,
    percent: previous ? ((current - previous) / previous) * 100 : null,
  };
}

export function deltaLabel(current: number, previous: number) {
  if (!previous) return current ? "novo no mês" : "sem base";
  const percent = ((current - previous) / previous) * 100;
  return `${percent > 0 ? "+" : ""}${percent.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% vs. mês anterior`;
}

export type SearchState = {
  tab?: string;
  month?: string;
  q?: string;
  status?: "all" | PaymentStatus;
  shortcut?: "pending" | "today" | "tomorrow" | "progress";
  date?: string;
  sort?: "name" | "due_day" | "value";
  dir?: "asc" | "desc";
  focus?: string;
  from?: "inicio" | "pesquisa" | "vencimentos";
};

export function matchesShortcut(
  client: Client,
  shortcut: NonNullable<SearchState["shortcut"]>,
  date: string,
  status: PaymentStatus,
) {
  const month = date.slice(0, 7);
  if (shortcut === "pending") return status === "pending";
  if (shortcut === "progress") return status !== "inactive";
  return dueDate(client, month) === date && status === "pending";
}

export function currentReference() {
  return `${currentMonth()}-01`;
}

export function sum<T>(rows: T[], pick: (row: T) => number) {
  return rows.reduce((total, row) => total + pick(row), 0);
}

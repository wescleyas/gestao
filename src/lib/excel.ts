import * as XLSX from "xlsx";
import type { Client, ClientApp, Database, Payment } from "./types";
import { CLIENT_TABS } from "./derive";
import { uid } from "./utils";
import { currentMonth } from "./format";

const APPS_SHEET = "Apps e Codigos";
const SUPPORT_SHEET = "Apoio";
const MONTH_SHEET = "Pagamento Mensal";
const HISTORY_SHEET = "Historico de Pagamentos";

export type ParsedClient = Omit<Client, "created_at" | "updated_at">;
export type ParsedApp = Omit<ClientApp, "created_at"> & { clientName: string; clientTab: string };
export type ParsedPayment = Omit<Payment, "id" | "paid_at" | "recorded_by"> & {
  received_on: string | null;
  paid_at?: string;
};
export type ParsedBook = {
  clients: ParsedClient[];
  apps: ParsedApp[];
  appNames: string[];
  serverNames: string[];
  accountNames: string[];
  payments: ParsedPayment[];
};

const CLIENT_HEADERS = [
  "ID",
  "Nome",
  "Dt",
  "Aplicativo",
  "MAC Principal",
  "Chave Principal",
  "Serv1",
  "Serv2",
  "Serv3",
  "Serv4",
  "Valor",
  "Observacao",
];
const APPS_HEADERS = [
  "ID App",
  "ID Cliente",
  "Cliente",
  "Aba",
  "Aplicativo",
  "MAC Principal",
  "Chave Principal",
  "Principal",
  "Observacao",
];
const SUPPORT_HEADERS = ["Servidor", "Aplicativos", "Contas"];
const MONTH_HEADERS = [
  "ID Cliente",
  "Cliente",
  "Aba",
  "Referencia",
  "Dia",
  "Valor",
  "Conta",
  "Recebido em",
];
const HISTORY_HEADERS = [...MONTH_HEADERS, "Confirmado em"];

const text = (v: unknown): string | null => {
  if (v == null) return null;
  const t = String(v).trim();
  return t === "" ? null : t;
};
const number = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = String(v).replace(/R\$|\s/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const uuidLike = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseWorkbook(buffer: ArrayBuffer | Uint8Array): ParsedBook {
  const wb = XLSX.read(buffer, { type: "array" });
  const clients: ParsedClient[] = [];
  const apps: ParsedApp[] = [];
  const payments: ParsedPayment[] = [];
  const appNames = new Set<string>();
  const serverNames = new Set<string>();
  const accountNames = new Set<string>();

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null, raw: true });

    if (sheetName === SUPPORT_SHEET) {
      for (const row of rows) {
        const server = text(row["Servidor"]);
        const app = text(row["Aplicativos"]);
        const account = text(row["Contas"]);
        if (server) serverNames.add(server);
        if (app) appNames.add(app);
        if (account) accountNames.add(account);
      }
      continue;
    }

    if (sheetName === APPS_SHEET) {
      for (const row of rows) {
        const clientName = text(row["Cliente"]);
        if (!clientName) continue;
        const app = text(row["Aplicativo"]);
        if (app) appNames.add(app);
        apps.push({
          id: text(row["ID App"]) && uuidLike.test(String(row["ID App"])) ? String(row["ID App"]) : uid(),
          client_id: text(row["ID Cliente"]) ?? "",
          clientName,
          clientTab: text(row["Aba"]) ?? "Clientes",
          app,
          mac: text(row["MAC Principal"]) ?? text(row["MAC"]),
          app_key: text(row["Chave Principal"]) ?? text(row["Chave"]),
          principal: (text(row["Principal"]) ?? "").toUpperCase() === "SIM",
          notes: text(row["Observacao"]),
        });
      }
      continue;
    }

    if (sheetName === MONTH_SHEET || sheetName === HISTORY_SHEET) {
      for (const row of rows) {
        const name = text(row["Cliente"]);
        const reference = text(row["Referencia"]);
        if (!name || !reference) continue;
        const month = /^\d{4}-\d{2}/.test(reference) ? `${reference.slice(0, 7)}-01` : null;
        if (!month) continue;
        payments.push({
          client_id: text(row["ID Cliente"]) ?? null,
          client_name: name,
          client_tab: text(row["Aba"]) ?? "Clientes",
          due_day: number(row["Dia"]),
          month,
          amount: number(row["Valor"]) ?? 0,
          account: text(row["Conta"]) ?? "Mercado Pago",
          received_on: text(row["Recebido em"]),
          paid_at: text(row["Confirmado em"]) ?? `${month}T12:00:00.000Z`,
        } as ParsedPayment);
      }
      continue;
    }

    // Uma aba por carteira: exige a coluna "Nome" no cabeçalho.
    const header = (XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 })[0] ?? []) as unknown[];
    if (!header.includes("Nome")) continue;
    for (const row of rows) {
      const name = text(row["Nome"]);
      if (!name) continue;
      const due = number(row["Dt"]);
      const servers = [text(row["Serv1"]), text(row["Serv2"]), text(row["Serv3"]), text(row["Serv4"])];
      servers.forEach((server) => server && serverNames.add(server));
      const app = text(row["Aplicativo"]);
      if (app) appNames.add(app);
      clients.push({
        id: text(row["ID"]) && uuidLike.test(String(row["ID"])) ? String(row["ID"]) : uid(),
        name,
        tab: sheetName || "Clientes",
        due_day: due == null ? null : Math.min(31, Math.max(1, Math.round(due))),
        app,
        mac: text(row["MAC Principal"]) ?? text(row["MAC"]),
        app_key: text(row["Chave Principal"]) ?? text(row["Chave"]),
        server1: servers[0] ?? null,
        server2: servers[1] ?? null,
        server3: servers[2] ?? null,
        server4: servers[3] ?? null,
        value: number(row["Valor"]) ?? 0,
        notes: text(row["Observacao"]),
      });
    }
  }

  const uniquePayments = new Map<string, ParsedPayment>();
  for (const payment of payments) {
    const key = `${payment.client_id ?? `${payment.client_tab}::${payment.client_name.toLowerCase()}`}::${payment.month}`;
    if (!uniquePayments.has(key)) uniquePayments.set(key, payment);
  }

  return {
    clients,
    apps,
    payments: [...uniquePayments.values()],
    appNames: [...appNames],
    serverNames: [...serverNames],
    accountNames: [...accountNames],
  };
}

type Cell = string | number | null;

const sheetName = (name: string) =>
  name.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || "Clientes";

export function exportWorkbook(db: Database): Blob {
  const wb = XLSX.utils.book_new();
  const tabs = [...new Set([...CLIENT_TABS, ...db.clients.map((client) => client.tab)])];

  for (const tab of tabs) {
    const rows = db.clients
      .filter((client) => client.tab === tab)
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
      .map((client) => ({
        ID: client.id,
        Nome: client.name,
        Dt: client.due_day,
        Aplicativo: client.app,
        "MAC Principal": client.mac,
        "Chave Principal": client.app_key,
        Serv1: client.server1,
        Serv2: client.server2,
        Serv3: client.server3,
        Serv4: client.server4,
        Valor: client.value,
        Observacao: client.notes,
      }));
    // Cabeçalhos fixos: abas vazias continuam com as colunas visíveis na planilha.
    const sheet = XLSX.utils.json_to_sheet(rows, { header: CLIENT_HEADERS });
    sheet["!cols"] = [
      { wch: 38 },
      { wch: 26 },
      { wch: 5 },
      { wch: 16 },
      { wch: 20 },
      { wch: 22 },
      { wch: 16 },
      { wch: 16 },
      { wch: 16 },
      { wch: 10 },
      { wch: 28 },
    ];
    XLSX.utils.book_append_sheet(wb, sheet, sheetName(tab));
  }

  const appRows = db.clientApps.map((app) => {
    const client = db.clients.find((c) => c.id === app.client_id);
    return {
      "ID App": app.id,
      "ID Cliente": app.client_id,
      Cliente: client?.name ?? "",
      Aba: client?.tab ?? "Clientes",
      Aplicativo: app.app,
      "MAC Principal": app.mac,
      "Chave Principal": app.app_key,
      Principal: app.principal ? "SIM" : "NAO",
      Observacao: app.notes,
    };
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(appRows, { header: APPS_HEADERS }), APPS_SHEET);

  const supportRows = Math.max(db.servers.length, db.apps.length, db.accounts.length);
  const support: { Servidor: Cell; Aplicativos: Cell; Contas: Cell }[] = Array.from(
    { length: supportRows },
    (_, i) => ({
      Servidor: db.servers[i]?.name ?? null,
      Aplicativos: db.apps[i]?.name ?? null,
      Contas: db.accounts[i]?.name ?? null,
    }),
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(support, { header: SUPPORT_HEADERS }),
    SUPPORT_SHEET,
  );

  const month = currentMonth();
  const monthRows = db.payments
    .filter((payment) => payment.month === `${month}-01`)
    .map((payment) => ({
      "ID Cliente": payment.client_id,
      Cliente: payment.client_name,
      Aba: payment.client_tab,
      Referencia: payment.month.slice(0, 7),
      Dia: payment.due_day,
      Valor: payment.amount,
      Conta: payment.account,
      "Recebido em": payment.received_on ?? payment.paid_at.slice(0, 10),
    }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(monthRows, { header: MONTH_HEADERS }),
    MONTH_SHEET,
  );

  const historyRows = [...db.payments]
    .sort((a, b) => b.month.localeCompare(a.month))
    .map((payment) => ({
      "ID Cliente": payment.client_id,
      Cliente: payment.client_name,
      Aba: payment.client_tab,
      Referencia: payment.month.slice(0, 7),
      Dia: payment.due_day,
      Valor: payment.amount,
      Conta: payment.account,
      "Recebido em": payment.received_on ?? payment.paid_at.slice(0, 10),
      "Confirmado em": payment.paid_at,
    }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(historyRows, { header: HISTORY_HEADERS }),
    HISTORY_SHEET,
  );

  const bytes = XLSX.write(wb, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  return new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

/** Aplica o conteúdo lido, preservando IDs e o histórico de pagamentos por nome + carteira. */
export function applyImport(
  db: Database,
  book: ParsedBook,
  mode: "replace" | "merge",
  importPayments: boolean,
) {
  const now = new Date().toISOString();
  const existingById = new Map(db.clients.map((client) => [client.id, client]));
  const existingByName = new Map(
    db.clients.map((client) => [`${client.tab}::${client.name.toLowerCase()}`, client]),
  );
  const preservedIds = new Map<string, string>();
  const clients: Client[] = mode === "replace" ? [] : [...db.clients];

  for (const parsed of book.clients) {
    const key = `${parsed.tab}::${parsed.name.toLowerCase()}`;
    const existing = existingById.get(parsed.id) ?? existingByName.get(key);
    const id = existing?.id ?? parsed.id ?? uid();
    preservedIds.set(`${parsed.tab}::${parsed.name.toLowerCase()}`, id);
    const client: Client = {
      ...parsed,
      id,
      created_at: existing?.created_at ?? now,
      updated_at: now,
    };
    const index = clients.findIndex((row) => row.id === id);
    if (index >= 0) clients[index] = client;
    else clients.push(client);
  }

  const clientApps: ClientApp[] = mode === "replace" ? [] : [...db.clientApps];
  for (const parsed of book.apps) {
    const clientId =
      clients.find((c) => c.id === parsed.client_id)?.id ??
      clients.find(
        (c) => c.tab === parsed.clientTab && c.name.toLowerCase() === parsed.clientName.toLowerCase(),
      )?.id ??
      clients.find((c) => c.name.toLowerCase() === parsed.clientName.toLowerCase())?.id;
    if (!clientId) continue;
    if (clientApps.some((app) => app.client_id === clientId && app.app === parsed.app)) continue;
    clientApps.push({
      id: parsed.id ?? uid(),
      client_id: clientId,
      app: parsed.app,
      mac: parsed.mac,
      app_key: parsed.app_key,
      principal: parsed.principal,
      notes: parsed.notes,
      created_at: now,
    });
  }

  const payments: Payment[] = mode === "replace" ? [] : [...db.payments];
  if (importPayments) {
    const seen = new Set(payments.map((p) => `${p.client_id}::${p.month}`));
    for (const parsed of book.payments) {
      const clientId =
        clients.find((c) => c.id === parsed.client_id)?.id ??
        clients.find(
          (c) => c.tab === parsed.client_tab && c.name.toLowerCase() === parsed.client_name.toLowerCase(),
        )?.id ??
        null;
      const key = `${clientId}::${parsed.month}`;
      if (seen.has(key)) continue;
      seen.add(key);
      payments.push({
        ...parsed,
        id: uid(),
        client_id: clientId,
        paid_at: parsed.paid_at || new Date().toISOString(),
        recorded_by: "Importação",
      });
    }
  }

  const serverNames = new Set([...db.servers.map((s) => s.name), ...book.serverNames]);
  const appNames = new Set([...db.apps.map((a) => a.name), ...book.appNames]);
  clients.forEach((client) => {
    if (client.app) appNames.add(client.app);
    [client.server1, client.server2, client.server3, client.server4].forEach((value) => {
      if (value) serverNames.add(value);
    });
  });
  book.apps.forEach((app) => {
    if (app.app) appNames.add(app.app);
  });
  const existingAccounts = db.accounts.map((account) => account.name);
  const accountNames =
    mode === "replace"
      ? book.accountNames.length
        ? book.accountNames
        : existingAccounts
      : [...new Set([...existingAccounts, ...book.accountNames])];

  return {
    ...db,
    clients,
    clientApps,
    payments,
    apps: [...appNames].map(
      (name) => db.apps.find((a) => a.name === name) ?? { id: uid(), name, created_at: now },
    ),
    servers: [...serverNames].map(
      (name) => db.servers.find((s) => s.name === name) ?? { id: uid(), name, created_at: now },
    ),
    accounts: accountNames.map((name) => ({ name })),
    settings: { ...db.settings, lastPullAt: now, lastSavedAt: now },
  } satisfies Database;
}

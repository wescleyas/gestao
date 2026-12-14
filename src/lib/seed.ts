import type { Client, ClientApp, Database, Payment } from "./types";
import { ACCOUNTS } from "./derive";
import { shiftMonth, currentMonth } from "./format";

let counter = 0;
const id = (prefix: string) => {
  counter++;
  return `${prefix}-${String(counter).padStart(4, "0")}-${Math.random().toString(16).slice(2, 8)}`;
};

/** PRNG determinístico para a demonstração ter sempre o mesmo formato. */
function rng(seed: number) {
  let value = seed;
  return () => {
    value = (value * 9301 + 49297) % 233280;
    return value / 233280;
  };
}

const NAMES = [
  "Ana Beatriz Souza",
  "Carlos Eduardo Lima",
  "Mariana Alves",
  "João Pedro Martins",
  "Fernanda Rocha",
  "Rafael Nogueira",
  "Juliana Castro",
  "Bruno Carvalho",
  "Patrícia Mendes",
  "Thiago Ferreira",
  "Camila Duarte",
  "Marcos Vinícius",
  "Larissa Prado",
  "Diego Ramos",
  "Aline Barreto",
  "Gustavo Pinheiro",
  "Renata Lopes",
  "Felipe Andrade",
  "Vanessa Teixeira",
  "Leandro Costa",
  "Bianca Freitas",
  "Rodrigo Sampaio",
  "Sabrina Melo",
  "André Luiz Barbosa",
  "Débora Nunes",
  "Vitor Hugo Cardoso",
  "Tatiane Ribeiro",
  "Eduardo Farias",
  "Simone Vieira",
  "Wagner Batista",
  "Priscila Amorim",
  "Márcio Tavares",
];

const APPS = [
  "IPTV Play",
  "Netflix",
  "Disney+",
  "Spotify",
  "Max",
  "Prime Video",
  "Globoplay",
  "Telecine",
  "YouTube Premium",
];

const SERVERS = ["Servidor 01", "Servidor 02", "Servidor 03", "Servidor 04", "Servidor 05", "Nuvem Plus"];

const NOTES = [
  "Renovação automática combinada por WhatsApp.",
  "Cliente prefere contato após as 18h.",
  "Paga sempre no dia 5 por Pix.",
  "Indicação da carteira Victor 2.",
  "Acesso compartilhado com a família.",
  null,
  null,
  null,
];

/**
 * Carteira zerada: conta nova começa sem clientes nem pagamentos.
 * O catálogo de apps, servidores e contas fica pronto para uso.
 */
export function createEmptyDatabase(): Database {
  const now = new Date().toISOString();
  return {
    version: 1,
    clients: [],
    clientApps: [],
    payments: [],
    apps: APPS.map((name) => ({ id: id("cat"), name, created_at: now })),
    servers: SERVERS.map((name) => ({ id: id("srv"), name, created_at: now })),
    accounts: ACCOUNTS.map((name) => ({ name })),
    settings: {
      autoSync: true,
      lastPullAt: null,
      lastPushAt: null,
      fileName: "Gestão — base local",
      lastSavedAt: now,
    },
    audit: [],
    createdAt: now,
  };
}

/**
 * Reconhece a carteira de exemplo do painel. Serve para não levar a
 * demonstração para dentro de uma conta real quando o navegador já tinha a
 * base antiga gravada.
 *
 * Critério: a mesma quantidade de clientes do exemplo e todos os pagamentos
 * registrados pela demonstração — combinação que não existe num uso real.
 */
export function isSampleWallet(db: Pick<Database, "clients" | "payments">): boolean {
  if (db.clients.length !== NAMES.length) return false;
  if (db.payments.length === 0) return false;
  return db.payments.every((payment) => /demonstra/i.test(payment.recorded_by ?? ""));
}

export function createSeedDatabase(): Database {
  const random = rng(73191);
  const now = new Date();
  const clients: Client[] = [];
  const clientApps: ClientApp[] = [];
  const payments: Payment[] = [];

  NAMES.forEach((name, index) => {
    const tab = index % 5 === 0 ? "Victor 2" : "Clientes";
    const active = index % 9 !== 4;
    const dueDay = active ? ((index * 3) % 28) + 1 : null;
    const value = [35, 40, 45, 50, 55, 60, 70, 80][index % 8] ?? 45;
    const serverCount = 1 + (index % 4);
    const servers = Array.from({ length: serverCount }, (_, i) => SERVERS[(index + i * 2) % SERVERS.length]!);
    const clientId = id("cli");
    const createdAt = new Date(now.getTime() - (150 + index * 3) * 86400000).toISOString();
    const app = APPS[index % APPS.length]!;
    const mac = `A4:${String(10 + (index % 80)).padStart(2, "0")}:5E:${String(20 + (index % 70)).padStart(2, "0")}:${String(30 + (index % 60)).padStart(2, "0")}:C${index % 10}`;
    const key = `KEY-${String(1000 + index * 7)}-${String.fromCharCode(65 + (index % 26))}${index % 10}`;

    clients.push({
      id: clientId,
      name,
      tab,
      due_day: dueDay,
      app,
      mac,
      app_key: key,
      server1: servers[0] ?? null,
      server2: servers[1] ?? null,
      server3: servers[2] ?? null,
      server4: servers[3] ?? null,
      value,
      notes: NOTES[index % NOTES.length] ?? null,
      created_at: createdAt,
      updated_at: createdAt,
    });

    clientApps.push({
      id: id("app"),
      client_id: clientId,
      app,
      mac,
      app_key: key,
      principal: true,
      notes: null,
      created_at: createdAt,
    });

    if (index % 4 === 1) {
      clientApps.push({
        id: id("app"),
        client_id: clientId,
        app: APPS[(index + 3) % APPS.length]!,
        mac: null,
        app_key: `EXTRA-${index}${index * 3}`,
        principal: false,
        notes: "Segundo acesso",
        created_at: createdAt,
      });
    }
  });

  // Seis meses de histórico com adimplência decrescente nos meses mais antigos.
  const masks = [0.62, 0.68, 0.72, 0.78, 0.84, 0.55];
  const monthNow = currentMonth();
  for (let back = 5; back >= 0; back--) {
    const month = shiftMonth(monthNow, -back);
    const rate = masks[5 - back] ?? 0.7;
    clients.forEach((client, index) => {
      if (client.due_day == null) return;
      if (back === 0) {
        // No mês corrente, paga apenas quem venceu até dois dias atrás.
        const referenceDay = new Date().getDate() - 2;
        if ((client.due_day ?? 0) > referenceDay) return;
      }
      if (random() > rate) return;
      const offset = (index * 13 + back * 7) % 12;
      const day = Math.min(28, (client.due_day ?? 1) + (offset % 3));
      const paidAt = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, day, 14, 20));
      payments.push({
        id: id("pay"),
        client_id: client.id,
        client_name: client.name,
        client_tab: client.tab,
        due_day: client.due_day,
        month: `${month}-01`,
        amount: client.value,
        account: ACCOUNTS[(index + back) % ACCOUNTS.length]!,
        paid_at: paidAt.toISOString(),
        received_on: paidAt.toISOString().slice(0, 10),
        recorded_by: "Demonstração",
      });
    });
  }

  // Uma antecipação para mostrar meses futuros no histórico.
  const first = clients.find((client) => client.due_day != null);
  if (first) {
    const future = shiftMonth(monthNow, 1);
    payments.push({
      id: id("pay"),
      client_id: first.id,
      client_name: first.name,
      client_tab: first.tab,
      due_day: first.due_day,
      month: `${future}-01`,
      amount: first.value,
      account: ACCOUNTS[0]!,
      paid_at: new Date().toISOString(),
      received_on: new Date().toISOString().slice(0, 10),
      recorded_by: "Demonstração",
    });
  }

  return {
    version: 1,
    clients,
    clientApps,
    payments,
    apps: APPS.map((name) => ({ id: id("cat"), name, created_at: now.toISOString() })),
    servers: SERVERS.map((name) => ({ id: id("srv"), name, created_at: now.toISOString() })),
    accounts: ACCOUNTS.map((name) => ({ name })),
    settings: {
      autoSync: true,
      lastPullAt: new Date().toISOString(),
      lastPushAt: new Date().toISOString(),
      fileName: "Gestão — base local",
      lastSavedAt: new Date().toISOString(),
    },
    audit: [],
    createdAt: now.toISOString(),
  };
}

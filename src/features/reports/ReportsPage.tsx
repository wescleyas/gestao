import { useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import {
  ArrowRight,
  CalendarRange,
  ChartNoAxesCombined,
  Clock3,
  Download,
  FileText,
  Landmark,
  ListOrdered,
  TrendingUp,
  TriangleAlert,
  Users,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Badge, Button, Card, InputSelect, PageHeader } from "@/components/ui";
import { ResellerDialog } from "@/features/reports/ResellerDialog";
import { PaymentDialog } from "@/features/payments/PaymentDialog";
import { useDatabase } from "@/lib/store";
import { CLIENT_TABS, dueDate, indexMonth, paymentInsights } from "@/lib/derive";
import { brl, currentMonth, monthLabel, monthShort, shiftMonth, todayISO, toneClasses } from "@/lib/format";
import { monthlyComparison } from "@/lib/derive";
import { downloadBlob } from "@/lib/utils";
import { reportFilename, reportPdf } from "@/lib/pdf";
import { cn } from "@/lib/utils";
import type { Client } from "@/lib/types";

type OverdueBand = "all" | "1-7" | "8-15" | "16-30" | "31+";

function overdueDays(client: Client, month: string) {
  const date = dueDate(client, month);
  if (!date) return 0;
  const diff = Date.parse(`${todayISO()}T12:00:00Z`) - Date.parse(`${date}T12:00:00Z`);
  return diff > 0 ? Math.floor(diff / 86_400_000) : 0;
}

function inBand(days: number, band: OverdueBand) {
  if (band === "all") return true;
  if (band === "1-7") return days >= 1 && days <= 7;
  if (band === "8-15") return days >= 8 && days <= 15;
  if (band === "16-30") return days >= 16 && days <= 30;
  return days >= 31;
}

export function ReportsPage() {
  const db = useDatabase();
  const [params, setParams] = useSearchParams();
  const month = params.get("month") ?? currentMonth();
  const tab = params.get("tab") ?? "all";
  const from = params.get("from") ?? month;
  const [band, setBand] = useState<OverdueBand>("all");
  const [reseller, setReseller] = useState(false);
  const [paying, setPaying] = useState<Client | null>(null);
  const payScroll = useRef(0);

  /** Abre o pagamento sobre o relatório e guarda onde a tela estava. */
  function openPayment(client: Client) {
    payScroll.current = window.scrollY;
    setPaying(client);
  }

  /** Fecha o pagamento e devolve a tela ao mesmo ponto do relatório. */
  function closePayment() {
    setPaying(null);
    const target = payScroll.current;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => window.scrollTo({ top: target, left: 0, behavior: "auto" }));
    });
  }

  const report = useMemo(
    () => paymentInsights(db.clients, db.payments, month, tab, from),
    [db.clients, db.payments, month, tab, from],
  );
  const comparison = monthlyComparison(report.monthly);
  const overdue = report.overdueClients
    .map((client) => ({ client, days: overdueDays(client, month) }))
    .filter((row) => inBand(row.days, band))
    .sort((a, b) => b.days - a.days);

  const status = useMemo(() => indexMonth(db.payments, month), [db.payments, month]);
  const accounts = db.accounts.map((account) => account.name);

  const setParam = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([key, value]) => {
      if (value === null) next.delete(key);
      else next.set(key, value);
    });
    setParams(next, { replace: true });
  };

  function exportPdf() {
    const blob = reportPdf(report, month, tab);
    downloadBlob(blob, reportFilename(month, tab, "pdf"));
    toast.success("PDF do relatório gerado.");
  }

  const maxAmount = Math.max(...report.monthly.map((point) => point.amount), 1);

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow={`Visão financeira · ${monthLabel(month)}${from !== month ? ` — desde ${monthLabel(from)}` : ""}`}
        title="Relatórios"
        description="Recebimentos, inadimplência e evolução por carteira e conta."
        icon={<ChartNoAxesCombined className="h-5 w-5" />}
        actionsClassName="w-full flex-nowrap gap-1.5 sm:w-auto sm:flex-wrap sm:gap-2"
        actions={
          <>
            <div className="min-w-0 flex-1 sm:w-36 sm:flex-none">
              <InputSelect
                aria-label="Carteira"
                className="report-wallet h-8 w-full pl-1.5 pr-5 sm:h-9 sm:pl-3 sm:pr-8 sm:text-xs"
                value={tab}
                onChange={(event) => setParam({ tab: event.target.value })}
              >
                <option value="all">Todas as carteiras</option>
                {CLIENT_TABS.map((wallet) => (
                  <option key={wallet} value={wallet}>
                    {wallet}
                  </option>
                ))}
              </InputSelect>
            </div>
            <div className="flex h-8 shrink-0 items-center rounded-lg border bg-surface shadow-sm sm:h-9">
              <Button
                variant="ghost"
                size="icon-sm"
                className="h-7 w-7 sm:h-8 sm:w-8"
                onClick={() => setParam({ month: shiftMonth(month, -1) })}
                aria-label="Mês anterior"
              >
                <ArrowRight className="h-3.5 w-3.5 rotate-180 sm:h-4 sm:w-4" />
              </Button>
              <div className="relative h-full w-[3.75rem] sm:w-36">
                <span className="report-month pointer-events-none flex h-full items-center justify-center font-semibold tabular-nums sm:hidden">
                  {monthShort(month)}/{month.slice(0, 4)}
                </span>
                <input
                  type="month"
                  aria-label="Mês do relatório"
                  value={month}
                  onChange={(event) => event.target.value && setParam({ month: event.target.value, from: from > event.target.value ? event.target.value : from })}
                  className="absolute inset-0 h-full w-full cursor-pointer border-0 bg-transparent px-1 text-center text-xs font-semibold outline-none opacity-0 sm:static sm:w-36 sm:cursor-default sm:opacity-100"
                />
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                className="h-7 w-7 sm:h-8 sm:w-8"
                onClick={() => setParam({ month: shiftMonth(month, 1) })}
                aria-label="Próximo mês"
              >
                <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </Button>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-8 shrink-0 px-0 sm:h-9 sm:w-auto sm:px-2.5"
              onClick={() => setReseller(true)}
              aria-label="Lista de clientes"
              title="Lista de clientes"
            >
              <ListOrdered className="h-4 w-4" />
              <span className="hidden sm:inline">Lista de clientes</span>
            </Button>
            <Button
              size="sm"
              className="h-8 w-8 shrink-0 px-0 sm:h-9 sm:w-auto sm:px-2.5"
              onClick={exportPdf}
              aria-label="Gerar PDF"
              title="PDF"
            >
              <Download className="h-4 w-4" />
              <span className="hidden sm:inline">PDF</span>
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-2 sm:gap-2.5 lg:grid-cols-4">
        <Kpi
          label="Recebido no mês"
          value={brl(report.received)}
          detail={
            comparison.percent == null
              ? "sem base no mês anterior"
              : `${comparison.percent > 0 ? "+" : ""}${comparison.percent.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% vs. anterior`
          }
          icon={<TrendingUp className="h-4 w-4" />}
          tone={comparison.delta >= 0 ? "success" : "danger"}
        />
        <Kpi
          label="A receber"
          value={brl(report.pending)}
          detail={`${report.pendingCount} mensalidades pendentes`}
          icon={<Clock3 className="h-4 w-4" />}
          tone="warning"
        />
        <Kpi
          label="Inadimplência"
          value={brl(report.overdue)}
          detail={`${report.overdueCount} de ${report.activeCount} ativos`}
          icon={<TriangleAlert className="h-4 w-4" />}
          tone="danger"
        />
        <Kpi
          label="Clientes ativos"
          value={String(report.activeCount)}
          detail={`${db.clients.length} cadastrados`}
          icon={<Users className="h-4 w-4" />}
          tone="primary"
        />
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold">Previsto × recebido no período</h2>
            <p className="text-[11px] text-muted-foreground">
              {monthLabel(from)}
              {from !== month && ` — ${monthLabel(month)}`} · {report.period.months} {report.period.months === 1 ? "mês" : "meses"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <CalendarRange className="h-3.5 w-3.5" /> De
              <input
                type="month"
                max={month}
                value={from}
                onChange={(event) => event.target.value && setParam({ from: event.target.value })}
                className="h-8 rounded-md border border-input bg-surface px-2 text-xs text-foreground"
              />
            </label>
            {from !== month && (
              <Button variant="ghost" size="sm" className="h-8 text-[11px]" onClick={() => setParam({ from: null })}>
                Somente o mês
              </Button>
            )}
            <Badge tone="neutral">{tab === "all" ? "Todas as carteiras" : tab}</Badge>
          </div>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <PeriodStat label="Previsto pelo cadastro" value={brl(report.period.expected)} detail="clientes ativos × meses do período" />
          <PeriodStat label="Recebido pelas referências" value={brl(report.period.referenceReceived)} detail="mensalidades dos meses escolhidos" />
          <PeriodStat label="Recebido pela data" value={brl(report.period.received)} detail="entradas com data dentro do período" />
        </div>
        <p className="mt-3 border-t pt-2 text-[10px] leading-relaxed text-muted-foreground">
          O previsto usa o cadastro atual. Os recebimentos usam o valor, a carteira e a referência gravados em
          cada pagamento; pendências e atrasos consideram os clientes atuais.
        </p>
      </Card>

      <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-bold">Receita por mês</h2>
              <p className="text-[11px] text-muted-foreground">Clique em um mês para abrir o relatório</p>
            </div>
            <span className="text-[10px] text-muted-foreground">12 meses</span>
          </div>
          <div className="h-56 sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={report.monthly} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barCategoryGap="22%">
                <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                <XAxis
                  dataKey="month"
                  tickFormatter={(value) => monthShort(String(value))}
                  tickLine={false}
                  axisLine={false}
                  fontSize={10}
                  stroke="var(--muted-foreground)"
                />
                <YAxis
                  tickFormatter={(value) => (Number(value) >= 1000 ? `${Math.round(Number(value) / 1000)}k` : String(value))}
                  tickLine={false}
                  axisLine={false}
                  fontSize={10}
                  width={34}
                  stroke="var(--muted-foreground)"
                />
                <RTooltip
                  cursor={{ fill: "var(--muted)", opacity: 0.5 }}
                  contentStyle={{
                    background: "var(--surface)",
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    fontSize: 11,
                    color: "var(--foreground)",
                  }}
                  formatter={(value) => [brl(Number(value)), "Recebido"]}
                  labelFormatter={(label) => monthLabel(String(label))}
                />
                <Bar
                  dataKey="amount"
                  radius={[5, 5, 0, 0]}
                  cursor="pointer"
                  onClick={(entry: unknown) => {
                    const payload = (entry as { payload?: { month?: string } })?.payload;
                    if (payload?.month) setParam({ month: payload.month });
                  }}
                >
                  {report.monthly.map((point) => (
                    <Cell
                      key={point.month}
                      fill={point.month === month ? "var(--chart-1)" : point.month === currentMonth() ? "var(--chart-2)" : "color-mix(in oklab, var(--chart-1) 42%, transparent)"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
          <Breakdown title="Receita por carteira" icon={<Wallet className="h-4 w-4" />} rows={report.wallets} />
          <Breakdown title="Receita por conta" icon={<Landmark className="h-4 w-4" />} rows={report.accounts} />
        </div>
      </div>

      <Card id="atraso" className="scroll-mt-24 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3">
          <div>
            <h2 className="flex items-center gap-1.5 font-display text-sm font-bold">
              <TriangleAlert className="h-4 w-4 text-danger" /> Clientes em atraso
            </h2>
            <p className="text-[11px] text-muted-foreground">
              {report.overdueCount} clientes · {brl(report.overdue)} em {monthLabel(month)}
            </p>
          </div>
          <div className="flex w-full flex-nowrap items-center gap-1 overflow-x-auto sm:w-auto sm:justify-end">
            {(
              [
                ["all", "Todos"],
                ["1-7", "1–7 dias"],
                ["8-15", "8–15 dias"],
                ["16-30", "16–30 dias"],
                ["31+", "31+ dias"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setBand(key)}
                className={cn(
                  "shrink-0 rounded-md px-1.5 py-1 text-[10px] font-semibold transition-colors",
                  band === key ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {overdue.length === 0 ? (
          <p className="p-6 text-center text-xs text-muted-foreground">Nenhum cliente em atraso neste recorte.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table compact w-full table-fixed text-[11px] sm:text-xs">
              <colgroup>
                <col className="w-[34%]" />
                <col className="w-[17%]" />
                <col className="w-[14%]" />
                <col className="w-[19%]" />
                <col className="w-[16%]" />
              </colgroup>
              <thead className="bg-muted/60 text-[9px] uppercase tracking-wider sm:text-[10px]">
                <tr>
                  <th className="px-2 py-1.5 text-left sm:px-3">Cliente</th>
                  <th className="px-1 py-1.5 text-center">Carteira</th>
                  <th className="px-1 py-1.5 text-center">Data</th>
                  <th className="px-1 py-1.5 text-right">Valor</th>
                  <th className="px-2 py-1.5 text-right sm:px-3">Ação</th>
                </tr>
              </thead>
              <tbody>
                {overdue.map(({ client }) => (
                  <tr key={client.id}>
                    <td className="min-w-0 px-2 py-1.5 sm:px-3">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className={cn("hidden h-6 w-6 shrink-0 place-items-center rounded-md border text-[9px] font-bold sm:grid", toneClasses(client.name))}>
                          {client.name.slice(0, 1)}
                        </span>
                        <span className="truncate font-medium">{client.name}</span>
                      </div>
                    </td>
                    <td className="truncate px-1 py-1.5 text-center text-muted-foreground">{client.tab}</td>
                    <td className="px-1 py-1.5 text-center tabular-nums">{dueDate(client, month)?.slice(8)}/{month.slice(5)}</td>
                    <td className="px-1 py-1.5 text-right font-semibold tabular-nums">{brl(client.value)}</td>
                    <td className="px-2 py-1.5 text-right sm:px-3">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-6 px-1 text-[10px] sm:px-1.5"
                        aria-label={`Receber de ${client.name}`}
                        onClick={() => openPayment(client)}
                      >
                        <span className="hidden sm:inline">Receber</span>
                        <ArrowRight className="h-3 w-3" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="p-4">
          <h2 className="flex items-center gap-1.5 font-display text-sm font-bold">
            <FileText className="h-4 w-4 text-primary" /> Progresso da carteira
          </h2>
          <div className="mt-3 space-y-2">
            {CLIENT_TABS.map((wallet) => {
              const walletClients = db.clients.filter((client) => client.tab === wallet);
              const active = walletClients.filter((client) => client.due_day != null);
              const paid = active.filter((client) => status.status(client) === "paid").length;
              const percent = active.length ? Math.round((paid / active.length) * 100) : 0;
              return (
                <div key={wallet}>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium">{wallet}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {paid}/{active.length} · {percent}%
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <ResellerDialog open={reseller} onOpenChange={setReseller} month={month} />

      {paying && (
        <PaymentDialog
          client={paying}
          month={month}
          payment={status.byClient.get(paying.id)}
          accounts={accounts}
          onClose={closePayment}
        />
      )}
    </div>
  );
}

function Kpi({
  label,
  value,
  detail,
  icon,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  icon: React.ReactNode;
  tone: "primary" | "success" | "warning" | "danger";
}) {
  return (
    <Card className="flex min-w-0 flex-col gap-1 p-2.5 sm:p-3">
      <div className="flex items-start justify-between gap-1">
        <span className="kpi-title min-w-0 text-[9px] font-semibold uppercase leading-tight tracking-[0.05em] text-muted-foreground sm:text-[10px] sm:tracking-[0.12em]">
          {label}
        </span>
        <span
          className={cn(
            "grid h-6 w-6 shrink-0 place-items-center rounded-md sm:h-7 sm:w-7 sm:rounded-lg",
            tone === "primary" && "bg-primary/10 text-primary",
            tone === "success" && "bg-success/10 text-success",
            tone === "warning" && "bg-warning/10 text-warning",
            tone === "danger" && "bg-danger/10 text-danger",
          )}
        >
          {icon}
        </span>
      </div>
      <p className="kpi-value break-words font-display text-[17px] font-extrabold leading-tight tabular-nums sm:text-xl">{value}</p>
      <p className="kpi-detail text-[9px] leading-snug text-muted-foreground sm:text-[10px]">{detail}</p>
    </Card>
  );
}

function PeriodStat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="min-w-0 border-l-2 border-primary/25 pl-3">
      <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 break-words font-display text-lg font-bold tabular-nums">{value}</p>
      <p className="text-[10px] leading-relaxed text-muted-foreground">{detail}</p>
    </div>
  );
}

function Breakdown({
  title,
  icon,
  rows,
}: {
  title: string;
  icon: React.ReactNode;
  rows: { name: string; amount: number; previous: number }[];
}) {
  const max = Math.max(...rows.map((row) => row.amount), 1);
  return (
    <Card className="p-4">
      <h2 className="flex items-center gap-1.5 font-display text-sm font-bold">
        <span className="text-primary">{icon}</span> {title}
      </h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-[11px] text-muted-foreground">Nenhum recebimento no mês.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {rows.map((row) => {
            const percent = row.previous ? ((row.amount - row.previous) / row.previous) * 100 : null;
            return (
              <li key={row.name}>
                <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={cn(
                        "h-2 w-2 shrink-0 rounded-sm",
                        row.name === "Mercado Pago" ? "bg-chart-3" : row.name === "PicPay" ? "bg-success" : "bg-primary",
                      )}
                    />
                    <span className="truncate font-medium">{row.name}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <strong className="block tabular-nums">{brl(row.amount)}</strong>
                    {percent != null && (
                      <span className={cn("block text-[9px]", percent >= 0 ? "text-success" : "text-danger")}>
                        {percent > 0 ? "+" : ""}
                        {percent.toFixed(0)}%
                      </span>
                    )}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn(
                      "h-full rounded-full",
                      row.name === "Mercado Pago" ? "bg-chart-3" : row.name === "PicPay" ? "bg-success" : "bg-primary",
                    )}
                    style={{ width: `${Math.max(4, (row.amount / max) * 100)}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

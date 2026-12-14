import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Area, AreaChart, ResponsiveContainer, Tooltip as RTooltip, XAxis } from "recharts";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  Check,
  Clock3,
  PartyPopper,
  Plus,
  Target,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  EmptyState,
  PageHeader,
  Progress,
} from "@/components/ui";
import { BatchPaymentDialog } from "@/features/payments/BatchPaymentDialog";
import { useDatabase } from "@/lib/store";
import { useSession } from "@/lib/auth";
import {
  CLIENT_TABS,
  dailyDue,
  monthProgress,
  monthlyComparison,
  paymentInsights,
  receiptDate,
} from "@/lib/derive";
import { brl, currentMonth, greeting, monthLabel, monthShort, toneClasses } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Client } from "@/lib/types";
import { rememberOrigin } from "@/lib/origin";

export function HomePage() {
  const db = useDatabase();
  const session = useSession();
  const nav = useNavigate();
  const month = currentMonth();
  const report = useMemo(
    () => paymentInsights(db.clients, db.payments, month),
    [db.clients, db.payments, month],
  );
  const progress = useMemo(
    () => monthProgress(db.clients, db.payments, month),
    [db.clients, db.payments, month],
  );
  const due = useMemo(() => dailyDue(db.clients, db.payments), [db.clients, db.payments]);
  const comparison = monthlyComparison(report.monthly);
  const last6 = report.monthly.slice(-6);
  const recentPayments = useMemo(
    () => [...db.payments].sort((a, b) => b.paid_at.localeCompare(a.paid_at)).slice(0, 6),
    [db.payments],
  );
  const activeClients = db.clients.filter((client) => client.due_day != null);
  const topClients = useMemo(
    () => [...activeClients].sort((a, b) => b.value - a.value).slice(0, 5),
    [activeClients],
  );

  const todayTotal = due.today.reduce((sum, client) => sum + client.value, 0);
  const tomorrowTotal = due.tomorrow.reduce((sum, client) => sum + client.value, 0);
  const receivedLabel = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "America/Fortaleza",
  }).format(new Date());

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        eyebrow={receivedLabel}
        title={
          <span className="flex flex-wrap items-baseline gap-x-2">
            {greeting()}
            {session?.name ? `, ${session.name.trim().split(/\s+/)[0]}` : ""}
          </span>
        }
        description={`Resumo de ${monthLabel(month)} · ${activeClients.length} clientes ativos em ${CLIENT_TABS.length} carteiras`}
        actions={
          <>
            <Link to={`/relatorios?month=${month}`}>
              <Button variant="outline" size="sm" className="h-9 gap-1.5">
                <TrendingUp className="h-4 w-4" /> Relatórios
              </Button>
            </Link>
            <Link to="/clientes?novo=1">
              <Button size="sm" className="h-9 gap-1.5">
                <Plus className="h-4 w-4" /> Novo cliente
              </Button>
            </Link>
          </>
        }
      />

      {/* Hero do mês */}
      <div className="grid gap-3 lg:grid-cols-[1.35fr_1fr]">
        <Card className="relative overflow-hidden border-0 bg-brand p-4 text-white shadow-lift sm:p-5">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(420px_200px_at_95%_-10%,rgba(255,255,255,0.18),transparent)]" />
          <div className="relative z-10 flex items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/65">
                <Wallet className="h-3.5 w-3.5" /> Recebido no mês
              </p>
              <p className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
                {brl(report.received)}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset",
                    comparison.delta >= 0
                      ? "bg-emerald-400/20 text-emerald-100 ring-emerald-200/30"
                      : "bg-rose-400/20 text-rose-100 ring-rose-200/30",
                  )}
                >
                  {comparison.delta >= 0 ? (
                    <ArrowUpRight className="h-3 w-3" />
                  ) : (
                    <TrendingDown className="h-3 w-3" />
                  )}
                  {comparison.percent == null
                    ? "sem base anterior"
                    : `${comparison.percent > 0 ? "+" : ""}${comparison.percent.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}
                </span>
                <span className="text-[11px] text-white/55">vs. {monthLabel(report.monthly.at(-2)?.month ?? month)}</span>
              </div>
            </div>
            <span className="rounded-lg bg-white/10 px-2 py-1 text-[10px] font-semibold ring-1 ring-inset ring-white/20">
              {progress.percent}% do mês
            </span>
          </div>

          <div className="relative z-10 mt-3 h-24">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={last6} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="home-hero" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="rgba(255,255,255,0.45)" />
                    <stop offset="100%" stopColor="rgba(255,255,255,0)" />
                  </linearGradient>
                </defs>
                <XAxis dataKey="month" hide />
                <RTooltip
                  cursor={{ stroke: "rgba(255,255,255,0.3)" }}
                  contentStyle={{
                    background: "rgba(10,25,28,0.92)",
                    border: "1px solid rgba(255,255,255,0.12)",
                    borderRadius: 10,
                    fontSize: 11,
                    color: "#fff",
                  }}
                  formatter={(value) => [brl(Number(value)), "Recebido"]}
                  labelFormatter={(label) => monthLabel(String(label))}
                />
                <Area
                  type="monotone"
                  dataKey="amount"
                  stroke="rgba(255,255,255,0.9)"
                  strokeWidth={2}
                  fill="url(#home-hero)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="relative z-10 mt-1 flex items-center justify-between text-[10px] text-white/55">
            {last6.map((row) => (
              <span key={row.month} className="capitalize">
                {monthShort(row.month)}
              </span>
            ))}
          </div>

          <div className="relative z-10 mt-3 grid grid-cols-2 gap-3 border-t border-white/15 pt-3">
            {report.wallets.length === 0 ? (
              <p className="col-span-2 text-[11px] text-white/60">Nenhum recebimento neste mês ainda.</p>
            ) : (
              report.wallets.map((wallet) => (
                <button
                  key={wallet.name}
                  onClick={() => nav(`/relatorios?month=${month}&tab=${encodeURIComponent(wallet.name)}`)}
                  className="text-left"
                >
                  <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-white/55">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-200" /> {wallet.name}
                  </p>
                  <p className="text-sm font-bold tabular-nums">{brl(wallet.amount)}</p>
                </button>
              ))
            )}
          </div>
        </Card>

        <div className="grid grid-cols-2 gap-3">
          <StatTile
            label="A receber"
            value={brl(report.pending)}
            detail={`${report.pendingCount} mensalidade${report.pendingCount === 1 ? "" : "s"}`}
            icon={<Clock3 className="h-4 w-4" />}
            tone="text-amber-600 dark:text-amber-300 bg-amber-500/10"
            onClick={() => nav(`/pagamentos?month=${month}&status=pending`)}
          />
          <StatTile
            label="Em atraso"
            value={String(report.overdueCount)}
            detail={brl(report.overdue)}
            icon={<TriangleAlert className="h-4 w-4" />}
            tone="text-rose-600 dark:text-rose-300 bg-rose-500/10"
            onClick={() => nav(`/relatorios?month=${month}#atraso`)}
          />
          <StatTile
            label="Vencem hoje"
            value={String(due.today.length)}
            detail={brl(todayTotal)}
            icon={<CalendarClock className="h-4 w-4" />}
            tone="text-primary bg-primary/10"
            onClick={() => nav(`/pagamentos?month=${month}&shortcut=today&date=${due.date}`)}
          />
          <StatTile
            label="Vencem amanhã"
            value={String(due.tomorrow.length)}
            detail={brl(tomorrowTotal)}
            icon={<CalendarClock className="h-4 w-4" />}
            tone="text-sky-600 dark:text-sky-300 bg-sky-500/10"
            onClick={() => nav(`/pagamentos?month=${month}&shortcut=tomorrow&date=${due.tomorrowDate}`)}
          />
        </div>
      </div>

      {/* Evolução + progresso */}
      <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
        <Card className="p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold">Evolução dos recebimentos</h2>
              <p className="text-[11px] text-muted-foreground">Últimos 6 meses · valores por data de recebimento</p>
            </div>
            <Link
              to={`/relatorios?month=${month}`}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
            >
              Ver tudo <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="h-48 sm:h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={last6} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
                <defs>
                  <linearGradient id="home-area" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="month"
                  tickFormatter={(value) => monthShort(String(value))}
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  fontSize={11}
                  stroke="var(--muted-foreground)"
                />
                <RTooltip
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
                <Area
                  type="monotone"
                  dataKey="amount"
                  stroke="var(--chart-1)"
                  strokeWidth={2}
                  fill="url(#home-area)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="flex flex-col gap-3 p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold">Progresso do mês</h2>
            <Link to={`/pagamentos?month=${month}`} className="text-[11px] font-semibold text-primary hover:underline">
              Abrir
            </Link>
          </div>
          <div className="flex items-center gap-4">
            <div className="relative h-24 w-24 shrink-0">
              <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
                <circle cx="50" cy="50" r="42" fill="none" stroke="var(--muted)" strokeWidth="10" />
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  stroke="var(--success)"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={`${(progress.percent / 100) * 263.9} 263.9`}
                />
              </svg>
              <div className="absolute inset-0 grid place-items-center">
                <div className="text-center">
                  <p className="font-display text-xl font-extrabold leading-none">{progress.percent}%</p>
                  <p className="text-[9px] uppercase tracking-wide text-muted-foreground">pagos</p>
                </div>
              </div>
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-xs font-semibold">
                {progress.paid} de {progress.total} clientes
              </p>
              <p className="text-[11px] text-muted-foreground">
                {progress.pending} pendente{progress.pending === 1 ? "" : "s"} · {brl(report.pending)}
              </p>
              <div className="flex flex-wrap gap-1 pt-1">
                {report.accounts.map((account) => (
                  <Badge key={account.name} tone="neutral" className="text-[10px]">
                    {account.name}: {brl(account.amount)}
                  </Badge>
                ))}
              </div>
            </div>
          </div>
          <div className="space-y-1.5 border-t pt-2">
            <div className="flex justify-between text-[11px] text-muted-foreground">
              <span>Meta de recebimento</span>
              <span className="font-semibold text-foreground">
                {progress.total ? brl(activeClients.reduce((sum, client) => sum + client.value, 0)) : "—"}
              </span>
            </div>
            <Progress value={progress.percent} tone="bg-success" />
            <p className="text-[10px] text-muted-foreground">
              Previsto pelo cadastro atual ({activeClients.length} ativos)
            </p>
          </div>
        </Card>
      </div>

      {/* Vencimentos */}
      <div className="grid gap-3 lg:grid-cols-2">
        <DueList
          title="Vencem hoje"
          month={due.date.slice(0, 7)}
          date={due.date}
          list={due.today}
          empty="Nenhum vencimento pendente hoje"
        />
        <DueList
          title="Vencem amanhã"
          month={due.tomorrowDate.slice(0, 7)}
          date={due.tomorrowDate}
          list={due.tomorrow}
          empty="Nenhum vencimento amanhã"
        />
      </div>

      {/* Recentes + top clientes */}
      <div className="grid gap-3 lg:grid-cols-2">
        <Card className="p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-display text-sm font-bold">Recebimentos recentes</h2>
            <Link to={`/pagamentos?month=${month}`} className="text-[11px] font-semibold text-primary hover:underline">
              Pagamentos
            </Link>
          </div>
          <ul className="divide-y divide-border/60">
            {recentPayments.map((payment) => (
              <li key={payment.id} className="flex items-center gap-2.5 py-2">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-success/10 text-success">
                  <Check className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold">{payment.client_name}</p>
                  <p className="text-[10px] text-muted-foreground">
                    {payment.client_tab} · {payment.account}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-bold tabular-nums">{brl(payment.amount)}</p>
                  <p className="text-[10px] text-muted-foreground">{receiptDate(payment).slice(5).split("-").reverse().join("/")}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-display text-sm font-bold">Maiores mensalidades</h2>
            <Link to="/clientes" className="text-[11px] font-semibold text-primary hover:underline">
              Cadastro
            </Link>
          </div>
          <ul className="divide-y divide-border/60">
            {topClients.map((client, index) => (
              <li key={client.id} className="flex items-center gap-2.5 py-2">
                <span className="w-3 text-[10px] font-bold text-muted-foreground">{index + 1}</span>
                <span
                  className={cn(
                    "grid h-7 w-7 shrink-0 place-items-center rounded-lg border text-[10px] font-bold",
                    toneClasses(client.name),
                  )}
                >
                  {client.name.slice(0, 1)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold">{client.name}</p>
                  <p className="text-[10px] text-muted-foreground">
                    {client.tab} · dia {client.due_day}
                  </p>
                </div>
                <p className="text-xs font-bold tabular-nums">{brl(client.value)}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function StatTile({
  label,
  value,
  detail,
  icon,
  tone,
  onClick,
}: {
  label: string;
  value: string;
  detail: string;
  icon: React.ReactNode;
  tone: string;
  onClick?: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="group flex min-w-0 flex-col justify-between rounded-xl border border-border bg-surface p-3 text-left shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-lift"
    >
      <div className="flex items-center justify-between gap-1.5">
        <span className="truncate text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {label}
        </span>
        <span className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-lg", tone)}>{icon}</span>
      </div>
      <p className="mt-2 break-words font-display text-xl font-extrabold leading-tight tabular-nums">
        {value}
      </p>
      <p className="mt-0.5 truncate text-[10px] text-muted-foreground">{detail}</p>
    </button>
  );
}

function DueList({
  title,
  month,
  date,
  list,
  empty,
}: {
  title: string;
  month: string;
  date: string;
  list: Client[];
  empty: string;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const chosen = list.filter((client) => picked.has(client.id));
  const all = list.length > 0 && chosen.length === list.length;

  return (
    <Card className="flex flex-col p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-bold">{title}</h2>
          <p className="text-[11px] text-muted-foreground">
            {date.split("-").reverse().join("/")} · {list.length} cliente{list.length === 1 ? "" : "s"}
          </p>
        </div>
        <Link
          to={`/pagamentos?month=${month}&shortcut=${title.includes("amanhã") ? "tomorrow" : "today"}&date=${date}`}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
        >
          Pagamentos <ArrowRight className="h-3 w-3" />
        </Link>
      </div>

      {list.length > 0 && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-primary/20 bg-primary/5 px-2.5 py-1.5">
          <label className="flex items-center gap-2 text-[11px] font-medium">
            <Checkbox
              checked={all}
              onChange={() => setPicked(all ? new Set() : new Set(list.map((client) => client.id)))}
              aria-label={`Selecionar todos de ${title}`}
            />
            {chosen.length ? `${chosen.length} selecionado${chosen.length === 1 ? "" : "s"}` : "Selecionar todos"}
          </label>
          <Button size="sm" className="h-7 px-2 text-[11px]" disabled={!chosen.length} onClick={() => setConfirming(true)}>
            <Check className="h-3 w-3" /> Receber
          </Button>
        </div>
      )}

      {list.length === 0 ? (
        <EmptyState
          icon={<PartyPopper className="h-5 w-5 text-success" />}
          title={empty}
          description="Aproveite: a carteira está em dia por aqui."
        />
      ) : (
        <ul className="max-h-64 divide-y divide-border/60 overflow-y-auto">
          {list.map((client) => (
            <li key={client.id} className="flex items-center gap-2 py-1.5">
              <Checkbox
                checked={picked.has(client.id)}
                aria-label={`Selecionar ${client.name}`}
                onChange={() =>
                  setPicked((prev) => {
                    const next = new Set(prev);
                    if (!next.delete(client.id)) next.add(client.id);
                    return next;
                  })
                }
              />
              <Link
                to={`/pagamentos?tab=${encodeURIComponent(client.tab)}&month=${month}&focus=${client.id}&from=inicio`}
                onClick={() => rememberOrigin("inicio")}
                className="flex min-w-0 flex-1 items-center gap-2"
              >
                <span
                  className={cn(
                    "grid h-7 w-7 shrink-0 place-items-center rounded-lg border text-[10px] font-bold",
                    toneClasses(client.name),
                  )}
                >
                  {client.name.slice(0, 1)}
                </span>
                <span className="min-w-0 flex-1 truncate text-xs font-medium">{client.name}</span>
                <span className="hidden shrink-0 text-[10px] text-muted-foreground sm:inline">{client.tab}</span>
                <span className="shrink-0 text-xs font-semibold tabular-nums">{brl(client.value)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {confirming && chosen.length > 0 && (
        <BatchPaymentDialog
          clients={chosen}
          month={month}
          onClose={() => setConfirming(false)}
          onDone={() => {
            setPicked(new Set());
            setConfirming(false);
          }}
        />
      )}
    </Card>
  );
}

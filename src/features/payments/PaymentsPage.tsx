import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Search,
  SearchX,
  Wallet,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  EmptyState,
  Input,
  PageHeader,
  Progress,
} from "@/components/ui";
import { PaymentDialog } from "@/features/payments/PaymentDialog";
import { BatchPaymentDialog } from "@/features/payments/BatchPaymentDialog";
import { useDatabase } from "@/lib/store";
import { CLIENT_TABS, dueDate, indexMonth, isPaymentOverdue } from "@/lib/derive";
import {
  brl,
  currentMonth,
  monthLabel,
  shiftMonth,
  todayISO,
  toneClasses,
} from "@/lib/format";
import type { Client, PaymentStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { returnToOrigin } from "@/lib/origin";
import {
  togglePaymentSort,
  updatePaymentFilters,
  usePaymentFilters,
  type PaymentSortKey,
  type PaymentTableState,
} from "@/lib/paymentFilters";

export function PaymentsPage() {
  const db = useDatabase();
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const tab = params.get("tab") ?? "Clientes";
  const month = params.get("month") ?? currentMonth();
  const focus = params.get("focus");
  const from = params.get("from");
  const shortcut = params.get("shortcut") as "pending" | "today" | "tomorrow" | "progress" | null;
  const date = params.get("date") ?? todayISO();
  const { query, status, sort, dir } = usePaymentFilters(tab);

  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const referencePayments = useMemo(
    () => db.payments.filter((payment) => payment.month === `${month}-01`),
    [db.payments, month],
  );
  const index = useMemo(() => indexMonth(db.payments, month), [db.payments, month]);
  const accounts = db.accounts.map((account) => account.name);

  const base = useMemo(() => {
    if (shortcut) return db.clients.filter((client) => client.due_day != null);
    return db.clients.filter((client) => client.tab === tab);
  }, [db.clients, shortcut, tab]);

  const counts = useMemo(() => {
    const result: Record<string, number> = { all: base.length, pending: 0, paid: 0, inactive: 0 };
    for (const client of base) result[index.status(client)] = (result[index.status(client)] ?? 0) + 1;
    return result;
  }, [base, index]);

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    const mult = dir === "desc" ? -1 : 1;
    return base
      .filter((client) => {
        if (term && !client.name.toLowerCase().includes(term)) return false;
        if (!shortcut && status !== "all" && index.status(client) !== status) return false;
        if (shortcut === "pending" && index.status(client) !== "pending") return false;
        if (shortcut === "today" || shortcut === "tomorrow") {
          return dueDate(client, date.slice(0, 7)) === date && index.status(client) === "pending";
        }
        return true;
      })
      .sort((a, b) => {
        if (sort === "name") return a.name.localeCompare(b.name, "pt-BR") * mult;
        if (sort === "value") return (a.value - b.value) * mult;
        if (a.due_day == null) return b.due_day == null ? a.name.localeCompare(b.name, "pt-BR") : 1;
        if (b.due_day == null) return -1;
        return (a.due_day - b.due_day) * mult || a.name.localeCompare(b.name, "pt-BR");
      });
  }, [base, query, status, shortcut, date, index, sort, dir]);

  useEffect(() => {
    if (!focus) return;
    const client = db.clients.find((row) => row.id === focus);
    if (!client) return;
    setSelectedClient(client);
    const next = new URLSearchParams(params);
    next.delete("focus");
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  useEffect(() => setPicked(new Set()), [tab, month, status, shortcut]);

  /**
   * Links rápidos (Início, relatórios) trazem situação/ordenação na URL.
   * O valor entra nos filtros da carteira e sai da URL, para o filtro
   * continuar valendo nas próximas visitas.
   */
  const statusParam = params.get("status");
  const sortParam = params.get("sort");
  const dirParam = params.get("dir");
  useEffect(() => {
    if (!statusParam && !sortParam && !dirParam) return;
    const patch: Partial<PaymentTableState> = {};
    if (statusParam === "pending" || statusParam === "paid" || statusParam === "inactive") patch.status = statusParam;
    if (statusParam === "all") patch.status = "all";
    if (sortParam === "name" || sortParam === "due_day" || sortParam === "value") patch.sort = sortParam;
    if (dirParam === "asc" || dirParam === "desc") patch.dir = dirParam;
    if (Object.keys(patch).length) updatePaymentFilters(tab, patch);
    const next = new URLSearchParams(params);
    ["status", "sort", "dir"].forEach((key) => next.delete(key));
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusParam, sortParam, dirParam]);

  const received = referencePayments
    .filter((payment) => shortcut || payment.client_tab === tab)
    .reduce((sum, payment) => sum + payment.amount, 0);
  const pendingTotal = base.reduce((sum, client) => sum + (index.status(client) === "pending" ? client.value : 0), 0);
  const accountTotals = accounts.map((account) => ({
    account,
    amount: referencePayments
      .filter((payment) => payment.account === account && (shortcut || payment.client_tab === tab))
      .reduce((sum, payment) => sum + payment.amount, 0),
  }));
  const paidCount = counts.paid ?? 0;
  const totalActive = paidCount + (counts.pending ?? 0);
  const percent = totalActive ? Math.round((paidCount / totalActive) * 100) : 0;
  const pendingRows = rows.filter((client) => index.status(client) === "pending");
  const allPicked = pendingRows.length > 0 && pendingRows.every((client) => picked.has(client.id));
  const chosen = rows.filter((client) => picked.has(client.id) && index.status(client) === "pending");

  const setParam = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([key, value]) => {
      if (value === null) next.delete(key);
      else next.set(key, value);
    });
    setParams(next, { replace: true });
  };

  const sortBy = (key: PaymentSortKey) => togglePaymentSort(tab, key);

  /** Fecha o pagamento e, se veio de outro painel, volta para o mesmo ponto. */
  const closeSelectedClient = () => {
    setSelectedClient(null);
    returnToOrigin(nav, from);
  };

  const sortIcon = (key: string, iconClass = "h-3 w-3") =>
    sort !== key ? (
      <ArrowUpDown className={cn(iconClass, "opacity-45")} />
    ) : dir === "asc" ? (
      <ArrowUp className={iconClass} />
    ) : (
      <ArrowDown className={iconClass} />
    );

  const clientHistory = selectedClient
    ? db.payments.filter((payment) => payment.client_id === selectedClient.id)
    : [];

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow={shortcut ? "Visão rápida" : tab}
        title="Pagamentos mensais"
        description="Confirme recebimentos, adiante meses e acompanhe cada conta."
        icon={<Wallet className="h-5 w-5" />}
        actions={
          <>
            <div className="flex items-center rounded-lg border bg-surface shadow-sm">
              <Button variant="ghost" size="icon-sm" onClick={() => setParam({ month: shiftMonth(month, -1) })} aria-label="Mês anterior">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <label className="relative flex min-w-28 items-center justify-center gap-1.5 px-1 text-xs font-semibold capitalize">
                <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
                {monthLabel(month)}
                <input
                  type="month"
                  aria-label="Mês de referência"
                  value={month}
                  onChange={(event) => event.target.value && setParam({ month: event.target.value })}
                  className="absolute inset-0 w-full cursor-pointer opacity-0"
                />
              </label>
              <Button variant="ghost" size="icon-sm" onClick={() => setParam({ month: shiftMonth(month, 1) })} aria-label="Próximo mês">
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
            {!shortcut && (
              <div className="flex rounded-lg border bg-surface p-0.5 shadow-sm">
                {CLIENT_TABS.map((wallet) => (
                  <button
                    key={wallet}
                    onClick={() => setParam({ tab: wallet })}
                    className={cn(
                      "rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors",
                      tab === wallet ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {wallet}
                  </button>
                ))}
              </div>
            )}
          </>
        }
      />

      {shortcut && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-xs">
          <span>
            Filtro rápido:{" "}
            <strong>
              {shortcut === "pending" ? "a receber" : shortcut === "today" ? "vencem hoje" : shortcut === "tomorrow" ? "vencem amanhã" : "progresso"}
            </strong>{" "}
            · todas as carteiras · {rows.length} clientes
          </span>
          <Button variant="outline" size="sm" className="h-7 text-[11px]" onClick={() => setParam({ shortcut: null, date: null })}>
            Voltar aos filtros
          </Button>
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-[1.55fr_1fr]">
        <Card className="relative overflow-hidden border-0 bg-brand p-4 text-white">
          <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/60">
                Recebido na referência · {shortcut ? "todas as carteiras" : tab}
              </p>
              <p className="mt-1.5 font-display text-3xl font-extrabold tracking-tight">{brl(received)}</p>
              <p className="mt-1 text-[11px] text-white/65">
                {paidCount} de {totalActive} clientes ativos já pagaram · {percent}%
              </p>
              <div className="mt-3 h-1.5 w-56 max-w-full overflow-hidden rounded-full bg-white/20">
                <div className="h-full rounded-full bg-amber-200 transition-[width] duration-500" style={{ width: `${percent}%` }} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-2">
              <div className="rounded-lg bg-white/10 px-3 py-2 ring-1 ring-inset ring-white/15">
                <p className="text-[9px] uppercase tracking-wide text-white/55">A receber</p>
                <p className="text-sm font-bold tabular-nums">{brl(pendingTotal)}</p>
              </div>
              <div className="rounded-lg bg-white/10 px-3 py-2 ring-1 ring-inset ring-white/15">
                <p className="text-[9px] uppercase tracking-wide text-white/55">Pendentes</p>
                <p className="text-sm font-bold tabular-nums">{counts.pending ?? 0}</p>
              </div>
            </div>
          </div>
        </Card>
        <div className="grid grid-cols-2 gap-3">
          {accountTotals.map((entry) => (
            <div key={entry.account} className="flex flex-col justify-center rounded-xl border bg-surface p-3 shadow-soft">
              <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                {entry.account}
              </p>
              <p className="mt-1 font-display text-lg font-bold tabular-nums">{brl(entry.amount)}</p>
              <p className="text-[10px] text-muted-foreground">recebido nesta referência</p>
            </div>
          ))}
          <div className="col-span-2 flex items-center gap-3 rounded-xl border bg-surface p-3 shadow-soft">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-success/10 text-success">
              <Clock3 className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Progresso</p>
              <p className="text-sm font-bold">{percent}% do mês</p>
            </div>
            <div className="w-24">
              <Progress value={percent} tone="bg-success" />
            </div>
          </div>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:items-center">
          <div className="relative min-w-0 sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => updatePaymentFilters(tab, { query: event.target.value })}
              placeholder="Buscar cliente por nome…"
              className="h-9 pl-9"
              aria-label="Buscar cliente"
            />
          </div>
          <div className="flex flex-wrap items-center gap-0.5 rounded-lg border bg-surface p-0.5">
            {(
              [
                ["all", "Todos", counts.all],
                ["pending", "Pend", counts.pending],
                ["paid", "Pagos", counts.paid],
                ["inactive", "Inativos", counts.inactive],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                onClick={() => {
                  updatePaymentFilters(tab, { status: key });
                  if (shortcut) setParam({ shortcut: null, date: null });
                }}
                className={cn(
                  "status-toggle flex items-center rounded-md px-1.5 py-1 font-semibold transition-colors",
                  status === key && !shortcut ? "bg-muted text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
                <span className="ml-1 text-[9px] tabular-nums opacity-70">{count ?? 0}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-3 py-1.5 text-[11px] text-muted-foreground">
          <span>
            {rows.length} clientes · total {brl(rows.reduce((sum, client) => sum + client.value, 0))}
          </span>
          {chosen.length > 0 && (
            <div className="flex items-center gap-1.5">
              <span className="font-medium text-foreground">{chosen.length} selecionado{chosen.length === 1 ? "" : "s"}</span>
              <Button variant="ghost" size="sm" className="h-7 text-[11px]" onClick={() => setPicked(new Set())}>
                Limpar
              </Button>
              <Button size="sm" className="h-7 text-[11px]" onClick={() => setBatchOpen(true)}>
                <Check className="h-3 w-3" /> Marcar pagos
              </Button>
            </div>
          )}
        </div>

        <div className="md:hidden">
          <table className="data-table compact w-full table-fixed">
            <colgroup>
              <col className="w-7" />
              <col />
              <col className="w-9" />
              <col className="w-[3.75rem]" />
              <col className="w-[5.75rem]" />
            </colgroup>
            <thead className="bg-muted/60">
              <tr className="h-8 text-[9px] uppercase tracking-wider">
                <th className="text-left">
                  <Checkbox
                    aria-label="Selecionar todos os pendentes"
                    checked={allPicked}
                    disabled={pendingRows.length === 0}
                    onChange={() =>
                      setPicked(allPicked ? new Set() : new Set(pendingRows.map((client) => client.id)))
                    }
                  />
                </th>
                <th className="text-left" aria-sort={sort === "name" ? (dir === "asc" ? "ascending" : "descending") : "none"}>
                  <button
                    type="button"
                    onClick={() => sortBy("name")}
                    className="inline-flex w-full items-center gap-0.5 text-left uppercase hover:text-foreground"
                    title="Ordenar por cliente"
                  >
                    Cliente {sortIcon("name", "h-2.5 w-2.5")}
                  </button>
                </th>
                <th className="text-center" aria-sort={sort === "due_day" ? (dir === "asc" ? "ascending" : "descending") : "none"}>
                  <button
                    type="button"
                    onClick={() => sortBy("due_day")}
                    className="inline-flex w-full items-center justify-center gap-0.5 uppercase hover:text-foreground"
                    title="Ordenar por dia"
                  >
                    Dia {sortIcon("due_day", "h-2.5 w-2.5")}
                  </button>
                </th>
                <th className="text-right">Valor</th>
                <th className="text-right">Situação</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((client) => {
                const state = index.status(client);
                const payment = index.byClient.get(client.id);
                const overdue = isPaymentOverdue(client, month, state);
                return (
                  <tr key={client.id} className="h-10">
                    <td>
                      <Checkbox
                        aria-label={`Selecionar ${client.name}`}
                        disabled={state !== "pending"}
                        checked={picked.has(client.id)}
                        onChange={() =>
                          setPicked((current) => {
                            const next = new Set(current);
                            if (!next.delete(client.id)) next.add(client.id);
                            return next;
                          })
                        }
                      />
                    </td>
                    <td className="min-w-0">
                      <button
                        onClick={() => setSelectedClient(client)}
                        className="block w-full truncate text-left font-semibold"
                        title={client.name}
                      >
                        {client.name}
                      </button>
                      {overdue && <span className="cell-sub block font-medium text-danger">em atraso</span>}
                    </td>
                    <td className="text-center">
                      <span className="inline-grid h-5 min-w-5 place-items-center rounded px-1 font-bold tabular-nums">
                        {client.due_day ?? "—"}
                      </span>
                    </td>
                    <td className="text-right font-semibold tabular-nums">
                      {brl(payment?.amount ?? client.value)}
                    </td>
                    <td>
                      <div className="flex items-center justify-end">
                        <SituationControl state={state} overdue={overdue} onOpen={() => setSelectedClient(client)} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="data-table w-full min-w-[38rem] table-fixed text-sm">
            <colgroup>
              <col className="w-11" />
              <col className="w-[52%]" />
              <col className="w-[12%]" />
              <col className="w-[18%]" />
              <col className="w-[18%]" />
            </colgroup>
            <thead className="bg-muted/80">
              <tr className="h-9 text-[10px] uppercase tracking-wider">
                <th className="text-left">
                  <Checkbox
                    aria-label="Selecionar todos os pendentes"
                    checked={allPicked}
                    disabled={pendingRows.length === 0}
                    onChange={() =>
                      setPicked(allPicked ? new Set() : new Set(pendingRows.map((client) => client.id)))
                    }
                  />
                </th>
                <th className="text-left">
                  <button onClick={() => sortBy("name")} className="inline-flex items-center gap-1 hover:text-foreground">
                    Cliente {sortIcon("name")}
                  </button>
                </th>
                <th className="text-center">
                  <button onClick={() => sortBy("due_day")} className="inline-flex items-center gap-1 hover:text-foreground">
                    Dia {sortIcon("due_day")}
                  </button>
                </th>
                <th className="text-right">
                  <button onClick={() => sortBy("value")} className="inline-flex items-center gap-1 hover:text-foreground">
                    Valor {sortIcon("value")}
                  </button>
                </th>
                <th className="text-right">Situação</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((client) => {
                const state = index.status(client);
                const payment = index.byClient.get(client.id);
                const overdue = isPaymentOverdue(client, month, state);
                return (
                  <tr key={client.id} className="h-12">
                    <td>
                      <Checkbox
                        aria-label={`Selecionar ${client.name}`}
                        disabled={state !== "pending"}
                        checked={picked.has(client.id)}
                        onChange={() =>
                          setPicked((current) => {
                            const next = new Set(current);
                            if (!next.delete(client.id)) next.add(client.id);
                            return next;
                          })
                        }
                      />
                    </td>
                    <td className="min-w-0">
                      <button
                        onClick={() => setSelectedClient(client)}
                        className="flex min-w-0 items-center gap-2 text-left"
                      >
                        <span
                          className={cn(
                            "grid h-8 w-8 shrink-0 place-items-center rounded-lg border text-[10px] font-bold",
                            toneClasses(client.name),
                          )}
                        >
                          {client.name.slice(0, 1).toUpperCase()}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-semibold">{client.name}</span>
                          {overdue && (
                            <span className="block truncate text-[10px] text-danger">em atraso</span>
                          )}
                        </span>
                      </button>
                    </td>
                    <td className="text-center">
                      <span
                        className={cn(
                          "inline-grid h-7 min-w-7 place-items-center rounded-md px-1.5 text-xs font-bold tabular-nums",
                          overdue ? "bg-danger/10 text-danger" : "bg-muted",
                        )}
                      >
                        {client.due_day ?? "—"}
                      </span>
                    </td>
                    <td className="text-right text-xs font-semibold tabular-nums">{brl(payment?.amount ?? client.value)}</td>
                    <td>
                      <div className="flex items-center justify-end">
                        <SituationControl state={state} overdue={overdue} onOpen={() => setSelectedClient(client)} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {rows.length === 0 && (
          <EmptyState
            icon={<SearchX className="h-5 w-5" />}
            title="Nenhum cliente encontrado"
            description={query || status !== "all" ? "Ajuste a busca ou a situação escolhida." : "Esta carteira ainda não tem clientes."}
            action={
              (query || status !== "all") && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    updatePaymentFilters(tab, { query: "", status: "all" });
                  }}
                >
                  Limpar filtros
                </Button>
              )
            }
          />
        )}
      </Card>

      {selectedClient && (
        <div className="fixed inset-x-0 bottom-20 z-30 mx-auto hidden w-fit rounded-full border bg-surface px-3 py-1.5 text-[11px] text-muted-foreground shadow-soft sm:block">
          {selectedClient.name} · histórico {clientHistory.length} pagamentos
        </div>
      )}

      {selectedClient && (
        <PaymentDialog
          client={selectedClient}
          month={month}
          payment={index.byClient.get(selectedClient.id)}
          accounts={accounts}
          onClose={closeSelectedClient}
        />
      )}

      {batchOpen && chosen.length > 0 && (
        <BatchPaymentDialog
          clients={chosen}
          month={month}
          onClose={() => setBatchOpen(false)}
          onDone={() => {
            setPicked(new Set());
            setBatchOpen(false);
          }}
        />
      )}
    </div>
  );
}

/** Situação na tabela: Pago, Pend. (abre o pagamento) ou Inativo. */
function SituationControl({
  state,
  overdue,
  onOpen,
}: {
  state: PaymentStatus;
  overdue: boolean;
  onOpen: () => void;
}) {
  if (state === "inactive") return <Badge tone="neutral" className="situation-chip">Inativo</Badge>;
  if (state === "paid") {
    return (
      <button
        onClick={onOpen}
        title="Pagamento registrado"
        className="situation-chip inline-flex items-center gap-1 rounded-md bg-success/10 px-2 py-1 text-[11px] font-semibold text-success ring-1 ring-inset ring-success/25 transition-colors hover:bg-success/15"
      >
        <Check className="h-3 w-3" /> Pago
      </button>
    );
  }
  return (
    <button
      onClick={onOpen}
      title={overdue ? "Em atraso · registrar pagamento" : "Registrar pagamento"}
      className={cn(
        "situation-chip inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold ring-1 ring-inset transition-colors",
        overdue
          ? "bg-warning/15 text-warning ring-warning/30 hover:bg-warning/25"
          : "bg-muted text-muted-foreground ring-border hover:bg-muted/70 hover:text-foreground",
      )}
    >
      <Clock3 className="h-3 w-3" /> Pend.
    </button>
  );
}

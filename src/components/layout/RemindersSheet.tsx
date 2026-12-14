import { Link } from "react-router-dom";
import { CalendarClock, CheckCheck, ChevronRight, Clock3 } from "lucide-react";
import { Badge, Sheet } from "@/components/ui";
import { CLIENT_TABS, dailyDue } from "@/lib/derive";
import { brl, formatDateBR, toneClasses } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Client } from "@/lib/types";
import { rememberOrigin } from "@/lib/origin";

export function RemindersSheet({
  open,
  onOpenChange,
  due,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  due: ReturnType<typeof dailyDue>;
}) {
  const wallets = CLIENT_TABS.map((tab) => ({
    tab,
    today: due.today.filter((client) => client.tab === tab),
    tomorrow: due.tomorrow.filter((client) => client.tab === tab),
  })).filter((group) => group.today.length + group.tomorrow.length > 0);

  const total = [...due.today, ...due.tomorrow].reduce((sum, client) => sum + client.value, 0);

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      side="right"
      title="Vencimentos do dia"
      description={`${formatDateBR(due.date)} · horário de Brasília`}
      className="sm:max-w-md"
    >
      <div className="space-y-4 p-4">
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-warning/30 bg-warning/10 p-2.5">
            <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              <Clock3 className="h-3 w-3 text-warning" /> Hoje
            </p>
            <p className="mt-1 text-xl font-bold tabular-nums">{due.today.length}</p>
          </div>
          <div className="rounded-xl border border-primary/20 bg-primary/5 p-2.5">
            <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              <CalendarClock className="h-3 w-3 text-primary" /> Amanhã
            </p>
            <p className="mt-1 text-xl font-bold tabular-nums">{due.tomorrow.length}</p>
          </div>
          <div className="rounded-xl border bg-surface p-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Total</p>
            <p className="mt-1 break-words text-sm font-bold tabular-nums">{brl(total)}</p>
          </div>
        </div>

        {wallets.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-center">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-success/10">
              <CheckCheck className="h-5 w-5 text-success" />
            </span>
            <p className="text-sm font-medium">Nada vence hoje nem amanhã</p>
            <p className="text-xs text-muted-foreground">A carteira está em dia por aqui.</p>
          </div>
        ) : (
          wallets.map((group) => (
            <section key={group.tab} className="overflow-hidden rounded-xl border bg-surface">
              <header className="flex items-center gap-2 border-b bg-muted/40 px-3 py-2.5">
                <span
                  className={cn(
                    "h-7 w-1.5 rounded-full",
                    group.tab === "Clientes" ? "bg-emerald-500" : "bg-sky-500",
                  )}
                />
                <h3 className="flex-1 truncate text-xs font-bold">{group.tab}</h3>
                <Badge tone="neutral">
                  {group.today.length + group.tomorrow.length}{" "}
                  {group.today.length + group.tomorrow.length === 1 ? "cliente" : "clientes"}
                </Badge>
              </header>
              {[
                ["Hoje", group.today, due.date],
                ["Amanhã", group.tomorrow, due.tomorrowDate],
              ].map(([label, rows, date]) => (
                <div key={String(label)} className="px-3 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {label as string} · {formatDateBR(date as string)}
                  </p>
                  {(rows as Client[]).length === 0 ? (
                    <p className="py-1.5 text-[11px] text-muted-foreground">Nenhum vencimento.</p>
                  ) : (
                    <ul className="mt-1 divide-y divide-border/60">
                      {(rows as Client[]).map((client) => (
                        <li key={client.id}>
                          <Link
                            to={`/pagamentos?tab=${encodeURIComponent(client.tab)}&month=${(date as string).slice(0, 7)}&focus=${client.id}&from=vencimentos`}
                            onClick={() => {
                              rememberOrigin("vencimentos");
                              onOpenChange(false);
                            }}
                            className="group flex items-center gap-2.5 py-2"
                          >
                            <span
                              className={cn(
                                "grid h-8 w-8 shrink-0 place-items-center rounded-lg border text-[10px] font-bold",
                                toneClasses(client.name),
                              )}
                            >
                              {client.name.slice(0, 1).toUpperCase()}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-xs font-semibold">{client.name}</span>
                              <span className="text-[10px] text-muted-foreground">Dia {client.due_day}</span>
                            </span>
                            <span className="shrink-0 text-xs font-semibold tabular-nums">
                              {brl(client.value)}
                            </span>
                            <ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </section>
          ))
        )}

        <Link
          to="/pagamentos?shortcut=today"
          onClick={() => onOpenChange(false)}
          className="block rounded-xl bg-primary/5 p-3 text-center text-xs font-semibold text-primary ring-1 ring-inset ring-primary/15"
        >
          Abrir painel de pagamentos de hoje
        </Link>
      </div>
    </Sheet>
  );
}

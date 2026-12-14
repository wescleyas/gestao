import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ClipboardList,
  Pencil,
  Plus,
  Receipt,
  Search,
  SearchX,
  Trash2,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
} from "@/components/ui";
import { PaymentHistory } from "@/features/payments/PaymentHistory";
import { PaymentDialog } from "@/features/payments/PaymentDialog";
import { ClientDialog } from "@/features/clients/ClientDialog";
import { useDatabase, deleteClients, restoreClients, addCatalogItem } from "@/lib/store";
import { clientAppRows, clientServers, indexMonth } from "@/lib/derive";
import { brl, currentMonth, formatDateBR, monthLabel, toneClasses } from "@/lib/format";
import type { Client } from "@/lib/types";
import { cn } from "@/lib/utils";
import { searchSuggestion, selectSearchClient, setSearchQuery, useSearchState } from "@/lib/searchState";
import { rememberOrigin } from "@/lib/origin";

export function SearchPage() {
  const db = useDatabase();
  const month = currentMonth();
  const { query, selectedId } = useSearchState();
  const [paying, setPaying] = useState<Client | null>(null);
  const [editing, setEditing] = useState<Client | null>(null);
  const [deleting, setDeleting] = useState<Client | null>(null);

  const status = useMemo(() => indexMonth(db.payments, month), [db.payments, month]);

  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return [];
    return db.clients
      .filter((client) => {
        const haystack = [
          client.name,
          client.tab,
          client.app,
          client.server1,
          client.server2,
          client.server3,
          client.server4,
          client.notes,
          client.mac,
          client.app_key,
        ];
        return haystack.some((value) => (value ?? "").toLowerCase().includes(term));
      })
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }, [db.clients, query]);

  const selected = results.find((client) => client.id === selectedId) ?? results[0] ?? null;
  const apps = selected ? clientAppRows(selected, db.clientApps.filter((app) => app.client_id === selected.id)) : [];
  const servers = selected ? clientServers(selected) : [];
  const history = selected ? db.payments.filter((payment) => payment.client_id === selected.id) : [];

  function remove(client: Client) {
    const snapshotClients = db.clients.filter((row) => row.id === client.id);
    const snapshotApps = db.clientApps.filter((row) => row.client_id === client.id);
    deleteClients([client.id]);
    selectSearchClient(null);
    toast.success(`${client.name} excluído.`, {
      duration: 6000,
      action: {
        label: "Desfazer",
        onClick: () => {
          restoreClients(snapshotClients, snapshotApps);
          toast.success("Exclusão desfeita.");
        },
      },
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Pesquisa global"
        title="Encontre qualquer cliente"
        description="Cadastro, servidores, apps e histórico de pagamentos nas duas carteiras."
        icon={<Search className="h-5 w-5" />}
        actions={
          <Link to="/clientes?novo=1">
            <Button size="sm" className="h-9">
              <Plus className="h-4 w-4" /> Novo cliente
            </Button>
          </Link>
        }
      />

      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          autoFocus={!query}
          value={query}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Nome, carteira, app, servidor, MAC, chave ou observação…"
          aria-label="Pesquisar cliente"
          className="h-12 pl-10 text-base shadow-soft"
        />
      </div>

      {!query.trim() ? (
        <Card className="p-6">
          <EmptyState
            icon={<Search className="h-5 w-5" />}
            title="Digite para localizar um cliente"
            description="A busca cobre nome, apelido do app, servidores, MAC, chaves e observações em todas as carteiras."
          />
          <div className="mt-2 flex flex-wrap justify-center gap-1.5">
            {db.clients.slice(0, 6).map((client) => (
              <button
                key={client.id}
                onClick={() => searchSuggestion(client.name, client.id)}
                className="rounded-full border bg-surface px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/30 hover:text-foreground"
              >
                {client.name}
              </button>
            ))}
          </div>
        </Card>
      ) : results.length === 0 ? (
        <Card>
          <EmptyState
            icon={<SearchX className="h-5 w-5" />}
            title="Nenhum cliente encontrado"
            description="Confira a grafia ou tente apenas o primeiro nome."
          />
        </Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-[minmax(16rem,0.32fr)_minmax(0,1fr)]">
          <Card className="max-h-[60dvh] overflow-y-auto p-1.5 lg:max-h-[75dvh]">
            <p className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {results.length} resultado{results.length === 1 ? "" : "s"}
            </p>
            <ul className="space-y-0.5">
              {results.map((client) => {
                const cls = status.status(client);
                return (
                  <li key={client.id}>
                    <button
                      onClick={() => selectSearchClient(client.id)}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left transition-colors",
                        selected?.id === client.id ? "bg-primary/8 ring-1 ring-inset ring-primary/20" : "hover:bg-muted",
                      )}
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
                        <span className="block truncate text-[10px] text-muted-foreground">
                          {client.tab}
                          {client.due_day ? ` · dia ${client.due_day}` : " · inativo"}
                        </span>
                      </span>
                      <Badge tone={cls === "paid" ? "success" : cls === "pending" ? "warning" : "neutral"}>
                        {cls === "paid" ? "pago" : cls === "pending" ? "pend" : "inativo"}
                      </Badge>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>

          {selected && (
            <Card className="overflow-hidden">
              <header className="flex flex-wrap items-center gap-3 border-b bg-muted/25 p-4">
                <span
                  className={cn(
                    "grid h-11 w-11 place-items-center rounded-xl border text-sm font-bold",
                    toneClasses(selected.name),
                  )}
                >
                  {selected.name
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((part) => part[0])
                    .join("")}
                </span>
                <div className="min-w-0 flex-1 basis-48">
                  <h2 className="break-words font-display text-base font-bold leading-tight sm:text-lg">
                    {selected.name}
                  </h2>
                  <p className="text-[11px] text-muted-foreground">
                    {selected.tab} · {selected.due_day ? `vencimento dia ${selected.due_day}` : "sem vencimento"} · desde{" "}
                    {formatDateBR(selected.created_at)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge tone="primary" className="capitalize">
                    {monthLabel(month)}
                  </Badge>
                  <Badge tone={status.status(selected) === "paid" ? "success" : status.status(selected) === "pending" ? "warning" : "neutral"}>
                    {status.status(selected) === "paid" ? "Pago" : status.status(selected) === "pending" ? "Pendente" : "Inativo"}
                  </Badge>
                </div>
              </header>

              <div className="grid md:grid-cols-2 md:divide-x">
                <section className="space-y-4 p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 text-xs font-bold">
                      <ClipboardList className="h-4 w-4 text-primary" /> Cadastro
                    </h3>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="text-danger hover:bg-danger/10 hover:text-danger"
                        onClick={() => setDeleting(selected)}
                        aria-label="Excluir cadastro"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="sm" className="h-8 text-[11px]" onClick={() => setEditing(selected)}>
                        <Pencil className="h-3.5 w-3.5" /> Editar
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg bg-muted/50 p-2.5">
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Mensalidade</p>
                      <p className="mt-0.5 text-sm font-bold tabular-nums">{brl(selected.value)}</p>
                    </div>
                    <div className="rounded-lg bg-muted/50 p-2.5">
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Vencimento</p>
                      <p className="mt-0.5 text-sm font-bold">{selected.due_day ? `Dia ${selected.due_day}` : "—"}</p>
                    </div>
                  </div>

                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Servidores</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {servers.length ? (
                        servers.map((server) => (
                          <span key={server} className={cn("rounded-full border px-2 py-0.5 text-[10px] font-medium", toneClasses(server))}>
                            {server}
                          </span>
                        ))
                      ) : (
                        <span className="text-[11px] text-muted-foreground">Nenhum</span>
                      )}
                    </div>
                  </div>

                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Aplicativos</p>
                    <ul className="mt-1 space-y-1.5">
                      {apps.length ? (
                        apps.map((app, index) => (
                          <li key={app.id ?? index} className="rounded-lg border p-2">
                            <div className="flex items-center gap-1.5">
                              <p className="min-w-0 flex-1 truncate text-xs font-semibold">{app.app ?? "—"}</p>
                              {app.principal && <Badge tone="accent">principal</Badge>}
                            </div>
                            <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                              MAC {app.mac ?? "—"} · Chave {app.app_key ?? "—"}
                            </p>
                          </li>
                        ))
                      ) : (
                        <li className="text-[11px] text-muted-foreground">Nenhum aplicativo</li>
                      )}
                    </ul>
                  </div>

                  {selected.notes && (
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Observação</p>
                      <p className="mt-1 whitespace-pre-wrap rounded-lg bg-muted/50 p-2.5 text-[11px] leading-relaxed">
                        {selected.notes}
                      </p>
                    </div>
                  )}
                </section>

                <section className="space-y-3 border-t p-4 md:border-t-0">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 text-xs font-bold">
                      <Wallet className="h-4 w-4 text-primary" /> Pagamentos
                    </h3>
                    <div className="flex gap-1">
                      <Button variant="outline" size="sm" className="h-8 text-[11px]" onClick={() => setPaying(selected)}>
                        <Receipt className="h-3.5 w-3.5" /> Receber
                      </Button>
                      <Link
                        to={`/pagamentos?tab=${encodeURIComponent(selected.tab)}&focus=${selected.id}&from=pesquisa`}
                        onClick={() => rememberOrigin("pesquisa")}
                      >
                        <Button variant="ghost" size="sm" className="h-8 text-[11px]">
                          Abrir painel
                        </Button>
                      </Link>
                    </div>
                  </div>
                  <PaymentHistory payments={history} />
                  <div className="rounded-lg bg-muted/40 p-2.5 text-[10px] leading-relaxed text-muted-foreground">
                    O histórico preserva o valor, a carteira e a referência gravados no momento da confirmação.
                  </div>
                </section>
              </div>
            </Card>
          )}
        </div>
      )}

      {paying && (
        <PaymentDialog
          client={paying}
          month={month}
          payment={status.byClient.get(paying.id)}
          accounts={db.accounts.map((account) => account.name)}
          onClose={() => setPaying(null)}
        />
      )}

      {editing && (
        <ClientDialog client={editing} defaultTab={editing.tab} onClose={() => setEditing(null)} />
      )}

      <AlertDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Excluir cadastro?"
        description={`Remover o cadastro de ${deleting?.name ?? ""}? O histórico de pagamentos é preservado.`}
        confirmLabel="Excluir cadastro"
        destructive
        onConfirm={() => {
          if (deleting) remove(deleting);
          setDeleting(null);
        }}
      />
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  Filter,
  MoreVertical,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SearchX,
  Settings2,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  Input,
  InputSelect,
  PageHeader,
  Popover,
} from "@/components/ui";
import { ClientDialog } from "@/features/clients/ClientDialog";
import { ClientDetailSheet } from "@/features/clients/ClientDetailSheet";
import { ServerChip } from "@/components/ServerChip";
import {
  CLIENT_TABS,
  clientServers,
  clientStatusSummary,
  matchesFilters,
  sortClients,
} from "@/lib/derive";
import { brl, formatDateBR, toneClasses } from "@/lib/format";
import { deleteClients, restoreClients, useDatabase } from "@/lib/store";
import { clearClientFilters, toggleClientSort, updateClientFilters, useClientFilters } from "@/lib/clientFilters";
import type { Client, SortKey } from "@/lib/types";
import { cn } from "@/lib/utils";

export function ClientsPage() {
  const db = useDatabase();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") ?? "Clientes";
  const focus = params.get("focus");
  const { query, apps, server, status, sort } = useClientFilters(tab);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Client | "new" | null>(null);
  const [detail, setDetail] = useState<Client | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const rowRef = useRef<HTMLTableRowElement | null>(null);

  useEffect(() => {
    if (params.get("novo") === "1") {
      setEditing("new");
      const next = new URLSearchParams(params);
      next.delete("novo");
      setParams(next, { replace: true });
    }
  }, [params, setParams]);

  useEffect(() => {
    if (!focus) return;
    const client = db.clients.find((row) => row.id === focus);
    if (!client) return;
    setHighlight(focus);
    setDetail(client);
    const next = new URLSearchParams(params);
    next.delete("focus");
    setParams(next, { replace: true });
    const timer = setTimeout(() => setHighlight(null), 2600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  useEffect(() => {
    setSelected(new Set());
  }, [tab]);

  const tabClients = useMemo(() => db.clients.filter((client) => client.tab === tab), [db.clients, tab]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    const rows = tabClients.filter((client) => {
      if (!matchesFilters(client, { apps, server, status })) return false;
      if (!term) return true;
      return [
        client.name,
        client.app,
        client.mac,
        client.app_key,
        client.server1,
        client.server2,
        client.server3,
        client.server4,
        client.notes,
      ]
        .map((value) => (value ?? "").toLowerCase())
        .some((value) => value.includes(term));
    });
    return sortClients(rows, sort.key, sort.dir);
  }, [tabClients, query, apps, server, status, sort]);

  const summary = useMemo(() => clientStatusSummary(db.clients, tab, status), [db.clients, tab, status]);
  const activeCount = tabClients.filter((client) => client.due_day != null).length;
  const inactiveCount = tabClients.length - activeCount;
  const revenue = tabClients.reduce((sum, client) => sum + client.value, 0);

  const appOptions = useMemo(() => {
    const set = new Set<string>();
    tabClients.forEach((client) => client.app && set.add(client.app));
    return [...set].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [tabClients]);

  /** Servidores que realmente aparecem nesta carteira. */
  const walletServers = useMemo(() => {
    const set = new Set<string>();
    tabClients.forEach((client) => clientServers(client).forEach((name) => set.add(name)));
    return [...set].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [tabClients]);

  const toggleSort = (key: SortKey) => toggleClientSort(tab, key);

  const sortIcon = (key: SortKey) =>
    sort.key !== key ? (
      <ArrowUpDown className="h-3 w-3 opacity-45" />
    ) : sort.dir === "asc" ? (
      <ArrowUp className="h-3 w-3" />
    ) : (
      <ArrowDown className="h-3 w-3" />
    );

  function remove(list: Client[]) {
    if (!list.length) return;
    const ids = new Set(list.map((client) => client.id));
    const snapshotClients = db.clients.filter((client) => ids.has(client.id));
    const snapshotApps = db.clientApps.filter((app) => ids.has(app.client_id));
    deleteClients([...ids]);
    setSelected(new Set());
    toast.success(
      list.length === 1 ? `${list[0]!.name} excluído.` : `${list.length} clientes excluídos.`,
      {
        duration: 6000,
        action: {
          label: "Desfazer",
          onClick: () => {
            restoreClients(snapshotClients, snapshotApps);
            toast.success("Exclusão desfeita.");
          },
        },
      },
    );
  }

  const allSelected = filtered.length > 0 && filtered.every((client) => selected.has(client.id));
  const filtersActive = !!query || apps.length > 0 || !!server || status !== "all";

  function clearFilters() {
    clearClientFilters(tab);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Cadastro"
        title={
          <span className="flex items-center gap-2">
            Clientes
            <span className="text-sm font-medium text-muted-foreground">/ {tab}</span>
          </span>
        }
        description="Dados cadastrais, servidores e credenciais de acesso de cada cliente."
        icon={<Users className="h-5 w-5" />}
        actions={
          <>
            <div className="flex rounded-lg border bg-surface p-0.5 shadow-sm">
              {CLIENT_TABS.map((wallet) => {
                const count = db.clients.filter((client) => client.tab === wallet).length;
                const isActive = tab === wallet;
                return (
                  <button
                    key={wallet}
                    onClick={() => setParams({ tab: wallet })}
                    aria-pressed={isActive}
                    aria-label={`${wallet}: ${count} ${count === 1 ? "cliente" : "clientes"}`}
                    className={cn(
                      "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors",
                      isActive
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                    )}
                  >
                    {wallet}
                    <span
                      className={cn(
                        "inline-grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full px-1 text-[10px] font-bold leading-none tabular-nums",
                        isActive
                          ? "bg-primary-foreground/25 text-primary-foreground"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
            <Button size="sm" className="h-9" onClick={() => setEditing("new")}>
              <Plus className="h-4 w-4" /> Novo cliente
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <MiniStat label="Clientes" value={String(summary.total)} detail={`${tabClients.length} na carteira`} icon={<Users className="h-4 w-4" />} />
        <MiniStat label="Receita mensal" value={brl(revenue)} detail={`${activeCount} ativos`} icon={<Wallet className="h-4 w-4" />} tone="success" />
        <MiniStat label="Ativos" value={String(activeCount)} detail="com dia de vencimento" icon={<Check className="h-4 w-4" />} tone="primary" />
        <MiniStat label="Inativos" value={String(inactiveCount)} detail="sem vencimento" icon={<RotateCcw className="h-4 w-4" />} tone="muted" />
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-2 border-b p-3">
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(event) => updateClientFilters(tab, { query: event.target.value })}
                placeholder="Buscar por nome, app, MAC, chave ou servidor…"
                className="h-9 pl-9"
                aria-label="Buscar clientes"
              />
            </div>
            <div className="flex shrink-0 rounded-lg border bg-surface p-0.5">
              {(
                [
                  ["all", "Todos"],
                  ["active", "Ativos"],
                  ["inactive", "Inativos"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => updateClientFilters(tab, { status: key })}
                  className={cn(
                    "rounded-md px-2 py-1 text-[11px] font-semibold transition-colors",
                    status === key ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Popover
              align="end"
              trigger={
                <Button variant="outline" size="sm" className="h-9 gap-1.5 px-2.5">
                  <Filter className="h-3.5 w-3.5" />
                  Apps
                  {apps.length > 0 && <Badge tone="primary">{apps.length}</Badge>}
                  <ChevronDown className="h-3 w-3 opacity-60" />
                </Button>
              }
            >
              <div className="max-h-64 space-y-0.5 overflow-y-auto">
                {appOptions.length === 0 && <p className="px-1 py-2 text-xs text-muted-foreground">Nenhum app cadastrado.</p>}
                {appOptions.map((app) => (
                  <label
                    key={app}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 text-xs hover:bg-muted"
                  >
                    <Checkbox
                      checked={apps.includes(app)}
                      onChange={() =>
                        updateClientFilters(tab, {
                          apps: apps.includes(app)
                            ? apps.filter((item) => item !== app)
                            : [...apps, app],
                        })
                      }
                    />
                    <span className="truncate">{app}</span>
                    <span className="ml-auto text-[10px] text-muted-foreground">
                      {tabClients.filter((client) => client.app === app).length}
                    </span>
                  </label>
                ))}
              </div>
            </Popover>

            <InputSelect
              aria-label="Filtrar por servidor"
              className="h-9 w-32 text-xs"
              value={server}
              onChange={(event) => updateClientFilters(tab, { server: event.target.value })}
            >
              <option value="">Servidores</option>
              {walletServers.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </InputSelect>

            {filtersActive && (
              <Button variant="ghost" size="sm" className="ml-auto h-9" onClick={clearFilters}>
                <RotateCcw className="h-3.5 w-3.5" /> Limpar
              </Button>
            )}
          </div>
        </div>

        {selected.size > 0 && (
          <div className="flex items-center justify-end gap-2 border-b bg-muted/30 px-3 py-1.5 text-[11px] text-muted-foreground">
            <span>{selected.size} selecionado{selected.size === 1 ? "" : "s"}</span>
            <Button
              variant="danger"
              size="sm"
              className="h-7 text-[11px]"
              onClick={() => remove(db.clients.filter((client) => selected.has(client.id)))}
            >
              <Trash2 className="h-3 w-3" /> Excluir ({selected.size})
            </Button>
          </div>
        )}

        <div className="md:hidden">
          <table className="data-table compact w-full table-fixed">
            <colgroup>
              <col className="w-7" />
              <col />
              <col className="w-7" />
              <col className="w-[3.25rem]" />
              <col className="w-[3.75rem]" />
              <col className="w-[3.25rem]" />
              <col className="w-8" />
            </colgroup>
            <thead className="bg-muted/60">
              <tr className="h-8 text-[9px] uppercase tracking-normal">
                <th className="text-left">
                  <Checkbox
                    aria-label="Selecionar todos"
                    checked={allSelected}
                    onChange={() =>
                      setSelected(allSelected ? new Set() : new Set(filtered.map((client) => client.id)))
                    }
                  />
                </th>
                <th className="text-left">Cliente</th>
                <th className="text-center">Dia</th>
                <th className="text-left">Aplicativo</th>
                <th className="text-left">Servidor</th>
                <th className="text-right">Valor</th>
                <th className="text-right">
                  <span className="sr-only">Ações rápidas</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((client) => {
                const servers = clientServers(client);
                return (
                  <tr key={client.id} className="h-10">
                    <td>
                      <Checkbox
                        aria-label={`Selecionar ${client.name}`}
                        checked={selected.has(client.id)}
                        onChange={() =>
                          setSelected((current) => {
                            const next = new Set(current);
                            if (!next.delete(client.id)) next.add(client.id);
                            return next;
                          })
                        }
                      />
                    </td>
                    <td className="min-w-0">
                      <button
                        onClick={() => setDetail(client)}
                        className="block w-full truncate text-left text-[11px] font-semibold"
                        title={client.name}
                      >
                        {client.name}
                      </button>
                    </td>
                    <td className="text-center">
                      {client.due_day ? (
                        <span className="inline-grid h-5 min-w-5 place-items-center rounded bg-muted px-1 text-[10px] font-bold tabular-nums">
                          {client.due_day}
                        </span>
                      ) : (
                        <span className="text-[10px] text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="min-w-0">
                      <button
                        onClick={() => setDetail(client)}
                        className="block w-full truncate text-left text-[10px] font-medium"
                        title={client.app ?? ""}
                      >
                        {client.app ?? "—"}
                      </button>
                    </td>
                    <td>
                      <div className="flex flex-nowrap items-center gap-0.5 overflow-hidden">
                        {servers.length ? (
                          servers.slice(0, 2).map((item) => (
                            <ServerChip key={item} name={item} className="h-4 w-4 px-0.5 text-[8px]" />
                          ))
                        ) : (
                          <span className="text-[10px] text-muted-foreground">—</span>
                        )}
                        {servers.length > 2 && (
                          <span className="shrink-0 text-[9px] font-semibold text-muted-foreground">
                            +{servers.length - 2}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="text-right text-[11px] font-semibold tabular-nums">{brl(client.value)}</td>
                    <td>
                      <div className="flex items-center justify-end">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              className="h-6 w-6"
                              aria-label={`Ações rápidas de ${client.name}`}
                            >
                              <MoreVertical className="h-3.5 w-3.5" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent>
                            <DropdownMenuItem onSelect={() => setEditing(client)}>
                              <Pencil className="h-3.5 w-3.5 text-muted-foreground" /> Editar
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => remove([client])}
                              className="text-danger data-[highlighted]:bg-danger/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" /> Excluir
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="data-table pairs w-full min-w-[42rem] table-fixed text-sm">
            <colgroup>
              <col className="w-11" />
              <col className="w-[27%]" />
              <col className="w-[7%]" />
              <col className="w-[22%]" />
              <col className="w-[17%]" />
              <col className="w-[14%]" />
              <col className="w-12" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-muted/80 backdrop-blur">
              <tr className="h-9 text-[10px] uppercase tracking-wider">
                <th className="text-left">
                  <Checkbox
                    aria-label="Selecionar todos"
                    checked={allSelected}
                    onChange={() =>
                      setSelected(allSelected ? new Set() : new Set(filtered.map((client) => client.id)))
                    }
                  />
                </th>
                <th className="text-left">
                  <button onClick={() => toggleSort("name")} className="inline-flex items-center gap-1 hover:text-foreground">
                    Cliente {sortIcon("name")}
                  </button>
                </th>
                <th className="text-center">
                  <button onClick={() => toggleSort("due_day")} className="inline-flex items-center gap-1 hover:text-foreground">
                    Dia {sortIcon("due_day")}
                  </button>
                </th>
                <th className="text-left">Aplicativo</th>
                <th className="text-left">Servidor</th>
                <th className="text-right">Valor</th>
                <th className="text-right">
                  <span className="sr-only">Ações rápidas</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((client) => {
                const servers = clientServers(client);
                return (
                  <tr
                    key={client.id}
                    ref={highlight === client.id ? rowRef : undefined}
                    data-active={highlight === client.id}
                    className="h-12 scroll-mt-24"
                  >
                    <td>
                      <Checkbox
                        aria-label={`Selecionar ${client.name}`}
                        checked={selected.has(client.id)}
                        onChange={() =>
                          setSelected((current) => {
                            const next = new Set(current);
                            if (!next.delete(client.id)) next.add(client.id);
                            return next;
                          })
                        }
                      />
                    </td>
                    <td className="min-w-0">
                      <button
                        onClick={() => setDetail(client)}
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
                          <span className="block truncate text-[10px] text-muted-foreground">
                            {client.notes ? client.notes : `Criado em ${formatDateBR(client.created_at)}`}
                          </span>
                        </span>
                      </button>
                    </td>
                    <td className="text-center">
                      {client.due_day ? (
                        <span className="inline-grid h-7 min-w-7 place-items-center rounded-md bg-muted px-1.5 text-xs font-bold tabular-nums">
                          {client.due_day}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="min-w-0">
                      {client.app ? (
                        <button
                          onClick={() => setDetail(client)}
                          className="block w-full truncate text-left text-xs font-medium"
                          title={client.app}
                        >
                          {client.app}
                        </button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center gap-1">
                        {servers.length ? (
                          servers.map((item) => <ServerChip key={item} name={item} />)
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </div>
                    </td>
                    <td className="text-right text-xs font-semibold tabular-nums">{brl(client.value)}</td>
                    <td>
                      <div className="flex items-center justify-end">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Ações rápidas de ${client.name}`}
                            >
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent>
                            <DropdownMenuItem onSelect={() => setEditing(client)}>
                              <Pencil className="h-3.5 w-3.5 text-muted-foreground" /> Editar
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => remove([client])}
                              className="text-danger data-[highlighted]:bg-danger/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" /> Excluir
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filtered.length === 0 && (
          <EmptyState
            icon={filtersActive ? <SearchX className="h-5 w-5" /> : <Users className="h-5 w-5" />}
            title={filtersActive ? "Nenhum cliente encontrado" : "Carteira vazia"}
            description={
              filtersActive
                ? "Ajuste a busca ou os filtros para ver outros resultados."
                : "Cadastre o primeiro cliente para começar a controlar mensalidades."
            }
            action={
              filtersActive ? (
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  <RotateCcw className="h-3.5 w-3.5" /> Limpar filtros
                </Button>
              ) : (
                <Button size="sm" onClick={() => setEditing("new")}>
                  <Plus className="h-3.5 w-3.5" /> Novo cliente
                </Button>
              )
            }
          />
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 text-[11px] text-muted-foreground">
          <span>
            Receita filtrada: <strong className="text-foreground">{brl(filtered.reduce((sum, client) => sum + client.value, 0))}</strong>
          </span>
          <span className="flex items-center gap-1.5">
            <Settings2 className="h-3 w-3" /> Clique na linha para abrir o cadastro completo
          </span>
        </div>
      </Card>

      {editing && (
        <ClientDialog
          client={editing === "new" ? null : editing}
          defaultTab={tab}
          onClose={() => setEditing(null)}
          onSaved={(savedTab) => {
            if (savedTab !== tab) setParams({ tab: savedTab });
          }}
        />
      )}

      <ClientDetailSheet
        client={detail}
        onClose={() => setDetail(null)}
        onEdit={(client) => {
          setDetail(null);
          setEditing(client);
        }}
      />

      {detail && (
        <Link to={`/clientes?tab=${encodeURIComponent(detail.tab)}`} className="hidden" aria-hidden>
          {detail.name}
        </Link>
      )}
    </div>
  );
}

function MiniStat({
  label,
  value,
  detail,
  icon,
  tone = "primary",
}: {
  label: string;
  value: string;
  detail: string;
  icon: React.ReactNode;
  tone?: "primary" | "success" | "muted";
}) {
  return (
    <Card className="flex min-w-0 items-start gap-2.5 p-3">
      <span
        className={cn(
          "grid h-8 w-8 shrink-0 place-items-center rounded-lg",
          tone === "success" && "bg-success/10 text-success",
          tone === "primary" && "bg-primary/10 text-primary",
          tone === "muted" && "bg-muted text-muted-foreground",
        )}
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-semibold uppercase leading-tight tracking-wide text-muted-foreground">
          {label}
        </p>
        <p className="font-display text-[15px] font-bold leading-tight tabular-nums sm:text-base">{value}</p>
        <p className="text-[10px] leading-snug text-muted-foreground">{detail}</p>
      </div>
    </Card>
  );
}

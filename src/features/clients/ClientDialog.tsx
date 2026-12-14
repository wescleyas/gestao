import { useMemo, useState } from "react";
import {
  Check,
  CircleAlert,
  ClipboardList,
  Pencil,
  Plus,
  Server,
  Star,
  Trash2,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  InputSelect,
  Textarea,
  Badge,
  Popover,
} from "@/components/ui";
import type { AppRowDraft, Client } from "@/lib/types";
import { CLIENT_TABS, clientAppRows, ensurePrincipal, reconcileClientApps, serverOptions } from "@/lib/derive";
import { addCatalogItem, removeCatalogItem, saveClient, useDatabase } from "@/lib/store";
import { parseMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

export function ClientDialog({
  client,
  defaultTab,
  onClose,
  onSaved,
}: {
  client: Client | null;
  defaultTab: string;
  onClose: () => void;
  onSaved?: (tab: string) => void;
}) {
  const db = useDatabase();
  const apps = useMemo(
    () => (client ? db.clientApps.filter((app) => app.client_id === client.id) : []),
    [db.clientApps, client],
  );
  const [form, setForm] = useState({
    name: client?.name ?? "",
    tab: client?.tab ?? defaultTab,
    due_day: client?.due_day?.toString() ?? "",
    value: String(client?.value ?? "").replace(".", ","),
    server1: client?.server1 ?? "",
    server2: client?.server2 ?? "",
    server3: client?.server3 ?? "",
    server4: client?.server4 ?? "",
    notes: client?.notes ?? "",
  });
  const [rows, setRows] = useState<AppRowDraft[]>(() => clientAppRows(client, apps));
  const [error, setError] = useState("");

  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const warnings = useMemo(() => {
    const list: string[] = [];
    const name = form.name.trim().toLowerCase();
    if (name && db.clients.some((row) => row.tab === form.tab && row.name.toLowerCase() === name && row.id !== client?.id))
      list.push("Já existe um cliente com esse nome nesta carteira.");
    if (!form.due_day) list.push("Sem dia de vencimento o cliente fica marcado como inativo.");
    if (!form.value.trim()) list.push("Informe a mensalidade para os relatórios ficarem completos.");
    if (![form.server1, form.server2, form.server3, form.server4].some(Boolean))
      list.push("Nenhum servidor vinculado.");
    return list;
  }, [form, db.clients, client?.id]);

  function submit(event?: React.FormEvent) {
    event?.preventDefault();
    setError("");
    if (!form.name.trim()) return setError("Informe o nome do cliente.");
    const day = form.due_day ? Number(form.due_day) : null;
    if (day != null && (!Number.isInteger(day) || day < 1 || day > 31))
      return setError("O dia de vencimento deve estar entre 1 e 31.");
    const value = form.value.trim() ? parseMoney(form.value) : 0;
    if (value === null) return setError("Informe um valor de mensalidade válido.");
    saveClient(
      {
        ...(client ? { id: client.id } : {}),
        name: form.name,
        tab: form.tab,
        due_day: day,
        value,
        server1: form.server1 || null,
        server2: form.server2 || null,
        server3: form.server3 || null,
        server4: form.server4 || null,
        notes: form.notes || null,
      },
      reconcileClientApps(rows),
    );
    toast.success(client ? "Cliente atualizado." : "Cliente cadastrado.");
    onSaved?.(form.tab);
    onClose();
  }

  const updateRow = (index: number, patch: Partial<AppRowDraft>) =>
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary/10 text-primary">
              <UserRound className="h-4 w-4" />
            </span>
            {client ? "Editar cliente" : "Novo cliente"}
          </DialogTitle>
          <p className="text-xs text-muted-foreground">
            Dados cadastrais, servidores e aplicativos com códigos de acesso.
          </p>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-2.5 sm:grid-cols-[1fr_9rem]">
            <div className="space-y-1">
              <Label htmlFor="client-name">Nome</Label>
              <Input
                id="client-name"
                required
                maxLength={100}
                value={form.name}
                onChange={set("name")}
                placeholder="Nome completo do cliente"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="client-tab">Carteira</Label>
              <InputSelect id="client-tab" value={form.tab} onChange={set("tab")}>
                {CLIENT_TABS.map((tab) => (
                  <option key={tab} value={tab}>
                    {tab}
                  </option>
                ))}
              </InputSelect>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="client-day">Dia</Label>
              <Input
                id="client-day"
                type="number"
                min={1}
                max={31}
                value={form.due_day}
                onChange={set("due_day")}
                placeholder="—"
              />
            </div>
            <div className="col-span-1 space-y-1 sm:col-span-2">
              <Label htmlFor="client-value">Mensalidade (R$)</Label>
              <Input
                id="client-value"
                inputMode="decimal"
                value={form.value}
                onChange={set("value")}
                placeholder="0,00"
              />
            </div>
            <div className="space-y-1">
              <Label>Situação</Label>
              <div className="flex h-10 items-center">
                <Badge tone={form.due_day ? "success" : "neutral"}>
                  {form.due_day ? "Ativo" : "Inativo"}
                </Badge>
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <Label className="flex items-center gap-1.5">
                <Server className="h-3.5 w-3.5" /> Servidores
              </Label>
              <CatalogPopover kind="servers" label="Servidores" />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(["server1", "server2", "server3", "server4"] as const).map((key, index) => {
                const others = (["server1", "server2", "server3", "server4"] as const)
                  .filter((other) => other !== key)
                  .map((other) => form[other]);
                const options = serverOptions(db.servers, others, form[key]);
                return (
                  <div key={key} className="min-w-0 space-y-1">
                    <span className="block text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Servidor {index + 1}
                    </span>
                    <InputSelect
                      aria-label={`Servidor ${index + 1}`}
                      value={form[key]}
                      onChange={set(key)}
                      className="w-full"
                    >
                      <option value="">—</option>
                      {form[key] && !options.includes(form[key]) && <option value={form[key]}>{form[key]}</option>}
                      {options.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </InputSelect>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="client-notes">Observação</Label>
            <Textarea
              id="client-notes"
              rows={2}
              maxLength={500}
              value={form.notes}
              onChange={set("notes")}
              placeholder="Combinações, preferências de contato…"
            />
          </div>

          <section className="space-y-2 rounded-xl border bg-muted/20 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <h3 className="font-display text-sm font-bold">Apps e códigos</h3>
                <CatalogPopover kind="apps" label="Aplicativos" />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setRows((current) => [
                    ...current,
                    { app: null, mac: null, app_key: null, principal: current.length === 0 },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Adicionar
              </Button>
            </div>

            {rows.length === 0 ? (
              <p className="py-2 text-xs text-muted-foreground">
                Nenhum aplicativo. Adicione para guardar MAC e chave de acesso.
              </p>
            ) : (
              <div className="space-y-2">
                {rows.map((row, index) => (
                  <div
                    key={row.id ?? `new-${index}`}
                    className={cn(
                      "rounded-lg border bg-surface p-2.5 transition-colors",
                      row.principal ? "border-accent/60 ring-1 ring-accent/20" : "",
                    )}
                  >
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setRows((current) => current.map((item, i) => ({ ...item, principal: i === index })))
                        }
                        className="grid h-7 w-7 shrink-0 place-items-center rounded-md transition-colors hover:bg-muted"
                        aria-label={row.principal ? "Aplicativo principal" : "Marcar como principal"}
                        title={row.principal ? "Principal" : "Marcar como principal"}
                      >
                        <Star
                          className={cn(
                            "h-4 w-4",
                            row.principal ? "fill-accent text-accent" : "text-muted-foreground",
                          )}
                        />
                      </button>
                      <InputSelect
                        aria-label="Aplicativo"
                        className="h-8 flex-1 text-xs"
                        value={row.app ?? ""}
                        onChange={(event) => updateRow(index, { app: event.target.value })}
                      >
                        <option value="">Sem aplicativo</option>
                        {row.app && !db.apps.some((app) => app.name === row.app) && (
                          <option value={row.app}>{row.app}</option>
                        )}
                        {db.apps.map((app) => (
                          <option key={app.id} value={app.name}>
                            {app.name}
                          </option>
                        ))}
                      </InputSelect>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Remover aplicativo"
                        onClick={() => setRows((current) => ensurePrincipal(current.filter((_, i) => i !== index)))}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-danger" />
                      </Button>
                    </div>
                    <div className="mt-1.5 grid gap-1.5 pl-8 sm:grid-cols-2">
                      <div className="flex items-center gap-1.5">
                        <span className="w-8 shrink-0 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                          MAC
                        </span>
                        <Input
                          aria-label="MAC"
                          className="h-8 font-mono text-xs"
                          placeholder="00:00:00:00:00:00"
                          value={row.mac ?? ""}
                          onChange={(event) => updateRow(index, { mac: event.target.value })}
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-8 shrink-0 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Chave
                        </span>
                        <Input
                          aria-label="Chave"
                          className="h-8 font-mono text-xs"
                          placeholder="Chave de acesso"
                          value={row.app_key ?? ""}
                          onChange={(event) => updateRow(index, { app_key: event.target.value })}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {warnings.length > 0 && form.name.trim() && (
            <div className="rounded-lg border border-warning/30 bg-warning/5 p-2.5">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-warning">
                <CircleAlert className="h-3.5 w-3.5" /> Vale conferir antes de salvar
              </p>
              <ul className="mt-1 list-inside list-disc text-[11px] leading-relaxed text-muted-foreground">
                {warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-xs font-medium text-danger">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit">
              <Check className="h-4 w-4" /> Salvar cliente
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CatalogPopover({ kind, label }: { kind: "apps" | "servers"; label: string }) {
  const db = useDatabase();
  const [name, setName] = useState("");
  const [open, setOpen] = useState(false);
  const items = db[kind];

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger={
        <button
          type="button"
          className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary hover:underline"
        >
          <ClipboardList className="h-3 w-3" /> Gerenciar
        </button>
      }
    >
      <div className="space-y-2">
        <p className="text-[11px] font-semibold">{label}</p>
        <div className="flex gap-1.5">
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Novo item"
            className="h-8 text-xs"
            maxLength={60}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              if (addCatalogItem(kind, name)) setName("");
              else toast.error("Informe um nome diferente dos existentes.");
            }}
          />
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            onClick={() => {
              if (addCatalogItem(kind, name)) setName("");
              else toast.error("Informe um nome diferente dos existentes.");
            }}
            aria-label="Adicionar"
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
        </div>
        <ul className="max-h-40 space-y-0.5 overflow-y-auto">
          {items.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-2 rounded-md px-1.5 py-1 text-xs hover:bg-muted">
              <span className="truncate">{item.name}</span>
              <button
                type="button"
                onClick={() => removeCatalogItem(kind, item.id)}
                className="shrink-0 text-danger/80 hover:text-danger"
                aria-label={`Excluir ${item.name}`}
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
        <p className="text-[10px] text-muted-foreground">
          <Pencil className="mr-1 inline h-2.5 w-2.5" />
          Alterações aqui refletem nos próximos cadastros.
        </p>
      </div>
    </Popover>
  );
}

import { useMemo, useState } from "react";
import { Boxes, Plus, Search, Server, Trash2 } from "lucide-react";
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
import { addCatalogItem, removeCatalogItem, usageOf, useDatabase } from "@/lib/store";
import { cn } from "@/lib/utils";

export function CatalogPage() {
  const db = useDatabase();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"apps" | "servers">("apps");
  const [name, setName] = useState("");
  const [removing, setRemoving] = useState<{ kind: "apps" | "servers"; id: string; name: string; usage: number } | null>(null);

  const items = db[kind];
  const filtered = useMemo(
    () => items.filter((item) => item.name.toLowerCase().includes(query.trim().toLowerCase())),
    [items, query],
  );

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    if (!addCatalogItem(kind, name)) {
      toast.error("Já existe um item com esse nome.");
      return;
    }
    toast.success(kind === "apps" ? "Aplicativo adicionado." : "Servidor adicionado.");
    setName("");
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Sistema"
        title="Aplicativos & servidores"
        description="Listas usadas no cadastro de clientes — adicione, renomeie removendo e recriando, e veja o uso."
        icon={<Boxes className="h-5 w-5" />}
        actions={
          <div className="flex rounded-lg border bg-surface p-0.5 shadow-sm">
            {(
              [
                ["apps", "Aplicativos", db.apps.length],
                ["servers", "Servidores", db.servers.length],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                onClick={() => {
                  setKind(key);
                  setName("");
                }}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
                  kind === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label} <span className="text-[10px] opacity-70">{count}</span>
              </button>
            ))}
          </div>
        }
      />

      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <Card className="overflow-hidden">
          <div className="flex items-center gap-2 border-b p-3">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={kind === "apps" ? "Buscar aplicativo…" : "Buscar servidor…"}
                className="h-9 pl-9"
              />
            </div>
            <Badge tone="neutral">{filtered.length}</Badge>
          </div>
          <ul className="divide-y divide-border/60">
            {filtered.map((item) => {
              const usage = usageOf(kind, item.name, db);
              return (
                <li key={item.id} className="flex items-center gap-2.5 px-3 py-2.5">
                  <span
                    className={cn(
                      "grid h-8 w-8 shrink-0 place-items-center rounded-lg",
                      kind === "apps" ? "bg-primary/10 text-primary" : "bg-sky-500/10 text-sky-600 dark:text-sky-300",
                    )}
                  >
                    {kind === "apps" ? <Boxes className="h-4 w-4" /> : <Server className="h-4 w-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold">{item.name}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {usage === 0 ? "sem clientes" : `${usage} cliente${usage === 1 ? "" : "s"}`}
                    </p>
                  </div>
                  <div className="hidden w-24 sm:block">
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${Math.min(100, (usage / Math.max(1, db.clients.length)) * 100)}%` }}
                      />
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="text-danger hover:bg-danger/10 hover:text-danger"
                    aria-label={`Excluir ${item.name}`}
                    onClick={() => setRemoving({ kind, id: item.id, name: item.name, usage })}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </li>
              );
            })}
          </ul>
          {filtered.length === 0 && (
            <EmptyState
              icon={kind === "apps" ? <Boxes className="h-5 w-5" /> : <Server className="h-5 w-5" />}
              title="Nada por aqui"
              description={query ? "Nenhum item corresponde à busca." : "Adicione o primeiro item ao lado."}
            />
          )}
        </Card>

        <div className="space-y-3">
          <Card className="p-4">
            <h2 className="font-display text-sm font-bold">
              Novo {kind === "apps" ? "aplicativo" : "servidor"}
            </h2>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Fica disponível imediatamente nos cadastros de clientes.
            </p>
            <form onSubmit={submit} className="mt-3 space-y-2">
              <Input
                value={name}
                maxLength={60}
                onChange={(event) => setName(event.target.value)}
                placeholder={kind === "apps" ? "Ex.: IPTV Play" : "Ex.: Servidor 06"}
                aria-label="Nome do item"
              />
              <Button type="submit" className="w-full" disabled={!name.trim()}>
                <Plus className="h-4 w-4" /> Adicionar {kind === "apps" ? "aplicativo" : "servidor"}
              </Button>
            </form>
          </Card>

          <Card className="p-4">
            <h2 className="font-display text-sm font-bold">Resumo do catálogo</h2>
            <dl className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-muted/40 p-2.5">
                <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Aplicativos</dt>
                <dd className="font-display text-lg font-bold">{db.apps.length}</dd>
              </div>
              <div className="rounded-lg bg-muted/40 p-2.5">
                <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Servidores</dt>
                <dd className="font-display text-lg font-bold">{db.servers.length}</dd>
              </div>
            </dl>
            <p className="mt-3 text-[10px] leading-relaxed text-muted-foreground">
              Remover um item não altera os clientes que já o utilizam — o valor gravado permanece no cadastro
              até ser editado.
            </p>
          </Card>
        </div>
      </div>

      <AlertDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Excluir ${removing?.name ?? ""}?`}
        description={
          removing?.usage
            ? `Este item é usado por ${removing.usage} cliente${removing.usage === 1 ? "" : "s"}. Os cadastros existentes mantêm o valor até serem editados.`
            : "O item será removido das listas de cadastro."
        }
        confirmLabel="Excluir"
        destructive
        onConfirm={() => {
          if (removing) {
            removeCatalogItem(removing.kind, removing.id);
            toast.success("Item removido.");
          }
          setRemoving(null);
        }}
      />
    </div>
  );
}

import { useState } from "react";
import { Link } from "react-router-dom";
import { Copy, KeyRound, Pencil, Server, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Badge, Button, Sheet } from "@/components/ui";
import type { Client } from "@/lib/types";
import { brl, formatDateBR, toneClasses } from "@/lib/format";
import { clientAppRows, clientServers } from "@/lib/derive";
import { useDatabase } from "@/lib/store";
import { cn } from "@/lib/utils";

export function ClientDetailSheet({
  client,
  onClose,
  onEdit,
}: {
  client: Client | null;
  onClose: () => void;
  onEdit: (client: Client) => void;
}) {
  const db = useDatabase();
  const [copied, setCopied] = useState<string | null>(null);

  if (!client) return null;
  const apps = clientAppRows(
    client,
    db.clientApps.filter((app) => app.client_id === client.id),
  );
  const servers = clientServers(client);

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(value);
      setTimeout(() => setCopied(null), 1500);
      toast.success("Copiado.");
    } catch {
      toast.error("Não foi possível copiar.");
    }
  }

  return (
    <Sheet
      open={!!client}
      onOpenChange={(open) => !open && onClose()}
      title={client.name}
      description={`${client.tab} · ${client.due_day ? `vencimento dia ${client.due_day}` : "sem vencimento"} · criado em ${formatDateBR(client.created_at)}`}
      className="sm:max-w-md"
    >
      <div className="space-y-5 p-5">
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "grid h-12 w-12 place-items-center rounded-xl border text-base font-bold",
              toneClasses(client.name),
            )}
          >
            {client.name
              .split(/\s+/)
              .slice(0, 2)
              .map((part) => part[0])
              .join("")
              .toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <p className="break-words font-display text-lg font-bold leading-tight">{client.name}</p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <Badge tone={client.due_day ? "success" : "neutral"}>
                {client.due_day ? "Ativo" : "Inativo"}
              </Badge>
              <Badge tone="primary">{client.tab}</Badge>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl border bg-muted/30 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Mensalidade</p>
            <p className="mt-1 font-display text-xl font-bold tabular-nums">{brl(client.value)}</p>
          </div>
          <div className="rounded-xl border bg-muted/30 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Vencimento</p>
            <p className="mt-1 font-display text-xl font-bold tabular-nums">
              {client.due_day ? `Dia ${client.due_day}` : "—"}
            </p>
          </div>
        </div>

        <section>
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <Server className="h-3.5 w-3.5" /> Servidores
          </h3>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {servers.length ? (
              servers.map((server) => (
                <span key={server} className={cn("rounded-full border px-2.5 py-1 text-[11px] font-medium", toneClasses(server))}>
                  {server}
                </span>
              ))
            ) : (
              <span className="text-xs text-muted-foreground">Nenhum servidor vinculado.</span>
            )}
          </div>
        </section>

        <section>
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <KeyRound className="h-3.5 w-3.5" /> Apps e códigos
          </h3>
          <div className="mt-1.5 space-y-2">
            {apps.length ? (
              apps.map((app, index) => (
                <div key={app.id ?? index} className="rounded-lg border bg-surface p-2.5">
                  <div className="flex items-center gap-1.5">
                    <p className="min-w-0 flex-1 truncate text-sm font-semibold">{app.app ?? "Sem aplicativo"}</p>
                    {app.principal && <Badge tone="accent">principal</Badge>}
                  </div>
                  <dl className="mt-1.5 grid gap-1 text-[11px] sm:grid-cols-2">
                    {[
                      ["MAC", app.mac],
                      ["Chave", app.app_key],
                    ].map(([label, value]) => (
                      <div key={label} className="flex min-w-0 items-center gap-1.5">
                        <dt className="shrink-0 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                          {label}
                        </dt>
                        <dd className="min-w-0 flex-1 truncate font-mono">{value ?? "—"}</dd>
                        {value && (
                          <button
                            type="button"
                            onClick={() => void copy(value)}
                            className="shrink-0 text-muted-foreground hover:text-primary"
                            aria-label={`Copiar ${label}`}
                          >
                            <Copy className={cn("h-3 w-3", copied === value && "text-success")} />
                          </button>
                        )}
                      </div>
                    ))}
                  </dl>
                </div>
              ))
            ) : (
              <p className="text-xs text-muted-foreground">Nenhum aplicativo cadastrado.</p>
            )}
          </div>
        </section>

        {client.notes && (
          <section>
            <h3 className="text-xs font-semibold text-muted-foreground">Observação</h3>
            <p className="mt-1.5 whitespace-pre-wrap rounded-lg bg-muted/50 p-2.5 text-xs leading-relaxed">
              {client.notes}
            </p>
          </section>
        )}

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button className="flex-1" onClick={() => onEdit(client)}>
            <Pencil className="h-4 w-4" /> Editar cliente
          </Button>
          <Link to={`/pagamentos?tab=${encodeURIComponent(client.tab)}&focus=${client.id}`} className="flex-1">
            <Button variant="outline" className="w-full">
              <Wallet className="h-4 w-4" /> Pagamentos
            </Button>
          </Link>
        </div>
      </div>
    </Sheet>
  );
}

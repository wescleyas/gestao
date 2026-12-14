import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Command } from "cmdk";
import {
  Boxes,
  ChartNoAxesCombined,
  CloudDownload,
  CloudUpload,
  LayoutDashboard,
  Moon,
  Plus,
  Search,
  Settings,
  Users,
  Wallet,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui";
import { useDatabase } from "@/lib/store";
import { brl } from "@/lib/format";
import { toggleTheme } from "@/lib/theme";
import { downloadBlob } from "@/lib/utils";
import { exportWorkbook } from "@/lib/excel";

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const db = useDatabase();
  const nav = useNavigate();
  const [query, setQuery] = useState("");

  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return [];
    return db.clients
      .filter((client) => client.name.toLowerCase().includes(term) || client.tab.toLowerCase().includes(term))
      .slice(0, 6);
  }, [db.clients, query]);

  const go = (to: string) => {
    onOpenChange(false);
    setQuery("");
    nav(to);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showClose={false} className="top-[12%] max-w-xl translate-y-0 gap-0 overflow-hidden p-0">
        <DialogTitle className="sr-only">Busca rápida</DialogTitle>
        <Command shouldFilter={false} className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-muted-foreground">
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <Command.Input
              value={query}
              onValueChange={setQuery}
              autoFocus
              placeholder="Buscar clientes ou ir para…"
              className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground/70"
            />
            <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
              esc
            </kbd>
          </div>
          <Command.List className="max-h-[22rem] overflow-y-auto p-2">
            <Command.Empty className="px-3 py-8 text-center text-xs text-muted-foreground">
              Nada encontrado para “{query}”.
            </Command.Empty>

            {matches.length > 0 && (
              <Command.Group heading="Clientes">
                {matches.map((client) => (
                  <Command.Item
                    key={client.id}
                    value={client.id}
                    onSelect={() =>
                      go(
                        `/clientes?tab=${encodeURIComponent(client.tab)}&focus=${client.id}`,
                      )
                    }
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm data-[selected=true]:bg-muted"
                  >
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-primary/10 text-[10px] font-bold text-primary">
                      {client.name.slice(0, 2).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{client.name}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      {client.tab} · {brl(client.value)}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            <Command.Group heading="Navegar">
              {[
                ["/inicio", "Início", LayoutDashboard],
                ["/clientes", "Cadastro de clientes", Users],
                ["/pagamentos", "Pagamentos", Wallet],
                ["/relatorios", "Relatórios", ChartNoAxesCombined],
                ["/pesquisa", "Pesquisa", Search],
                ["/catalogo", "Catálogo", Boxes],
                ["/backup", "Nuvem", CloudUpload],
                ["/ajustes", "Ajustes", Settings],
              ].map(([to, label, Icon]) => {
                const IconComponent = Icon as React.ComponentType<{ className?: string }>;
                return (
                  <Command.Item
                    key={String(to)}
                    value={`nav-${label}`}
                    onSelect={() => go(String(to))}
                    className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm data-[selected=true]:bg-muted"
                  >
                    <IconComponent className="h-4 w-4 text-muted-foreground" />
                    {label as string}
                  </Command.Item>
                );
              })}
            </Command.Group>

            <Command.Group heading="Ações">
              <Command.Item
                value="novo-cliente"
                onSelect={() => go("/clientes?novo=1")}
                className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm data-[selected=true]:bg-muted"
              >
                <Plus className="h-4 w-4 text-primary" />
                Cadastrar novo cliente
              </Command.Item>
              <Command.Item
                value="backup"
                onSelect={() => {
                  downloadBlob(exportWorkbook(db), `Gestao_${new Date().toISOString().slice(0, 10)}.xlsx`);
                  onOpenChange(false);
                }}
                className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm data-[selected=true]:bg-muted"
              >
                <CloudDownload className="h-4 w-4 text-muted-foreground" />
                Exportar planilha Excel
              </Command.Item>
              <Command.Item
                value="tema"
                onSelect={() => {
                  toggleTheme();
                  onOpenChange(false);
                }}
                className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm data-[selected=true]:bg-muted"
              >
                <Moon className="h-4 w-4 text-muted-foreground" />
                Alternar tema claro/escuro
              </Command.Item>
            </Command.Group>
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}

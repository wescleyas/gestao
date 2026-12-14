import { useMemo, useState } from "react";
import { Copy, Download, ListOrdered } from "lucide-react";
import { toast } from "sonner";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { Button, Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui";
import { CLIENT_TABS, indexMonth } from "@/lib/derive";
import { brl, monthLabel } from "@/lib/format";
import { downloadBlob } from "@/lib/utils";
import { useDatabase } from "@/lib/store";
import { cn } from "@/lib/utils";

export function ResellerDialog({
  open,
  onOpenChange,
  month,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  month: string;
}) {
  const db = useDatabase();
  const [category, setCategory] = useState<"active" | "pending">("active");
  const index = useMemo(() => indexMonth(db.payments, month), [db.payments, month]);

  const groups = CLIENT_TABS.map((tab) => ({
    tab,
    rows: db.clients
      .filter((client) => client.tab === tab && client.due_day != null)
      .filter((client) => (category === "pending" ? index.status(client) === "pending" : true))
      .sort((a, b) => (a.due_day ?? 0) - (b.due_day ?? 0) || a.name.localeCompare(b.name, "pt-BR")),
  })).filter((group) => group.rows.length > 0);

  const title = `Clientes ${category === "pending" ? "pendentes" : "ativos"} — ${monthLabel(month)}`;

  function exportPdf() {
    const doc = new jsPDF();
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.text(title, 14, 18);
    let start = 26;
    groups.forEach((group) => {
      autoTable(doc, {
        startY: start,
        head: [[group.tab, "Dia", "Valor"]],
        body: group.rows.map((client) => [client.name, String(client.due_day), brl(client.value)]),
        theme: "grid",
        headStyles: { fillColor: [18, 107, 96], fontSize: 9 },
        styles: { fontSize: 9, cellPadding: 2 },
        columnStyles: { 1: { halign: "center", cellWidth: 16 }, 2: { halign: "right", cellWidth: 28 } },
      });
      start = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
    });
    downloadBlob(doc.output("blob"), `gestao-lista-${month}-${category}.pdf`);
    toast.success("Lista em PDF gerada.");
  }

  async function copyText() {
    const lines = groups.flatMap((group) => [
      `${group.tab}:`,
      ...group.rows.map((client) => `Dia ${client.due_day} — ${client.name} · ${brl(client.value)}`),
      "",
    ]);
    try {
      await navigator.clipboard.writeText(`${title}\n\n${lines.join("\n")}`);
      toast.success("Lista copiada.");
    } catch {
      toast.error("Não foi possível copiar.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary/10 text-primary">
              <ListOrdered className="h-4 w-4" />
            </span>
            Lista de clientes
          </DialogTitle>
          <p className="text-xs text-muted-foreground">
            Ordenada por carteira e dia de vencimento — pronta para cobrança.
          </p>
        </DialogHeader>

        <div className="flex items-center justify-between gap-2">
          <div className="flex rounded-lg border bg-surface p-0.5">
            {(
              [
                ["active", "Ativos"],
                ["pending", "Pendentes"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setCategory(key)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors",
                  category === key ? "bg-muted text-foreground" : "text-muted-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5">
            <Button variant="outline" size="sm" onClick={() => void copyText()} className="h-8">
              <Copy className="h-3.5 w-3.5" /> Copiar
            </Button>
            <Button size="sm" onClick={exportPdf} className="h-8">
              <Download className="h-3.5 w-3.5" /> PDF
            </Button>
          </div>
        </div>

        <div className="max-h-[55dvh] space-y-4 overflow-y-auto">
          {groups.length === 0 && <p className="py-6 text-center text-xs text-muted-foreground">Nenhum cliente nesta lista.</p>}
          {groups.map((group) => (
            <section key={group.tab}>
              <div className="mb-1 flex items-center justify-between">
                <h3 className="text-xs font-bold">{group.tab}</h3>
                <span className="text-[10px] text-muted-foreground">
                  {group.rows.length} clientes · {brl(group.rows.reduce((sum, client) => sum + client.value, 0))}
                </span>
              </div>
              <ul className="divide-y divide-border/60 rounded-lg border">
                {group.rows.map((client) => (
                  <li key={client.id} className="flex items-center gap-2 px-2.5 py-1.5 text-xs">
                    <span className="w-7 shrink-0 text-center font-bold tabular-nums text-primary">{client.due_day}</span>
                    <span className="min-w-0 flex-1 truncate">{client.name}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{brl(client.value)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

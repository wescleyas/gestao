import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Database as DatabaseIcon,
  FileSpreadsheet,
  HardDrive,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  Badge,
  Button,
  Card,
  Checkbox,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  PageHeader,
} from "@/components/ui";
import {
  clearAllData,
  markPulled,
  replaceDatabase,
  resetDemoData,
  useDatabase,
} from "@/lib/store";
import { applyImport, exportWorkbook, parseWorkbook, type ParsedBook } from "@/lib/excel";
import { useSession } from "@/lib/auth";
import { OneDrivePanel } from "@/features/sync/OneDrivePanel";
import { CloudPanel } from "@/features/sync/CloudPanel";
import { brl, formatDateTime, monthLabel } from "@/lib/format";
import { downloadBlob } from "@/lib/utils";
import { cn } from "@/lib/utils";

export function BackupPage() {
  const db = useDatabase();
  const session = useSession();
  const excelRef = useRef<HTMLInputElement>(null);
  const jsonRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ book: ParsedBook; fileName: string } | null>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [importPayments, setImportPayments] = useState(true);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const storageKb = useMemo(() => {
    try {
      return Math.round(new Blob([JSON.stringify(db)]).size / 1024);
    } catch {
      return 0;
    }
  }, [db]);

  const totals = useMemo(
    () => ({
      paid: db.payments.reduce((sum, payment) => sum + payment.amount, 0),
      months: new Set(db.payments.map((payment) => payment.month)).size,
    }),
    [db.payments],
  );

  async function readExcel(file: File) {
    try {
      const book = parseWorkbook(await file.arrayBuffer());
      if (!book.clients.length) {
        toast.error("Nenhum cliente reconhecido na planilha.");
        return;
      }
      setPreview({ book, fileName: file.name });
    } catch {
      toast.error("Não foi possível ler a planilha. Use um .xlsx exportado pelo Gestão.");
    }
  }

  async function readJson(file: File) {
    try {
      const raw = JSON.parse(await file.text()) as { database?: typeof db } & typeof db;
      const database = raw.database ?? raw;
      if (!database || !Array.isArray(database.clients)) throw new Error("formato");
      replaceDatabase(database);
      toast.success("Backup restaurado.");
    } catch {
      toast.error("Arquivo de backup inválido.");
    }
  }

  function applyPreview() {
    if (!preview) return;
    const next = applyImport(db, preview.book, mode, importPayments);
    replaceDatabase(next);
    markPulled(preview.fileName);
    toast.success(
      `${preview.book.clients.length} clientes importados${preview.book.payments.length && importPayments ? ` e ${preview.book.payments.length} pagamentos` : ""}.`,
    );
    setPreview(null);
    if (excelRef.current) excelRef.current.value = "";
  }

  function exportExcel() {
    downloadBlob(exportWorkbook(db), `Gestao_${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast.success("Planilha exportada.");
  }

  function exportJson() {
    const payload = {
      app: "Gestão",
      version: db.version,
      exportedAt: new Date().toISOString(),
      database: db,
    };
    downloadBlob(
      new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
      `gestao-backup-${new Date().toISOString().slice(0, 10)}.json`,
    );
    toast.success("Backup JSON gerado.");
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Sistema"
        title="Nuvem"
        description="Conta na nuvem, cópia local e backups em Excel ou JSON."
        icon={<CloudUpload className="h-5 w-5" />}
        actions={
          <>
            <Button variant="outline" size="sm" className="h-9" onClick={exportJson}>
              <CloudDownload className="h-4 w-4" /> Backup JSON
            </Button>
            <Button size="sm" className="h-9" onClick={exportExcel}>
              <FileSpreadsheet className="h-4 w-4" /> Exportar Excel
            </Button>
          </>
        }
      />

      <CloudPanel />

      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <Card className="overflow-hidden">
          <div className="relative overflow-hidden bg-brand p-5 text-white">
            <div className="relative z-10 flex flex-wrap items-center gap-4">
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-white/12 ring-1 ring-inset ring-white/20">
                <DatabaseIcon className="h-6 w-6" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/60">
                  Base local
                </p>
                <p className="mt-0.5 font-display text-lg font-bold leading-tight sm:text-xl">
                  {db.clients.length} clientes · {db.payments.length} pagamentos
                </p>
                <p className="mt-1 text-[11px] leading-snug text-white/60">
                  {db.settings.fileName ? `${db.settings.fileName} · ` : ""}
                  Última gravação {formatDateTime(db.settings.lastSavedAt)} · {storageKb} KB
                </p>
              </div>
              <Badge tone="success" className="bg-emerald-400/15 text-emerald-100 ring-emerald-200/25">
                <CheckCircle2 className="h-3 w-3" /> salvo
              </Badge>
            </div>
          </div>
          <div className="grid gap-px bg-border sm:grid-cols-3">
            <Metric label="Histórico" value={brl(totals.paid)} detail="total registrado" />
            <Metric label="Referências" value={String(totals.months)} detail="meses com recebimento" />
            <Metric label="Consulta" value={<span className="capitalize">{monthLabel(db.payments[0]?.month.slice(0, 7) ?? new Date().toISOString().slice(0, 7))}</span>} detail="pagamento mais recente" />
          </div>
        </Card>

        <Card className="space-y-3 p-4">
          <h2 className="font-display text-sm font-bold">Comportamento</h2>
          <div className="flex items-center justify-between gap-3 rounded-lg border p-2.5">
            <span>
              <span className="block text-xs font-semibold">Gravação automática</span>
              <span className="block text-[10px] text-muted-foreground">Cada alteração é salva neste dispositivo.</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-success/10 px-2 py-1 text-[10px] font-semibold text-success ring-1 ring-inset ring-success/20">
              <span className="h-1.5 w-1.5 rounded-full bg-success" /> ativa
            </span>
          </div>
          <div className="rounded-lg bg-muted/40 p-2.5 text-[10px] leading-relaxed text-muted-foreground">
            <ShieldCheck className="mr-1 inline h-3 w-3 text-primary" />
            A base vive neste navegador e sobe para a conta na nuvem a cada alteração. O backup em
            Excel mantém o mesmo layout de abas, então continua portátil entre máquinas.
          </div>
        </Card>
      </div>

      <div className="space-y-1 pt-1">
        <h2 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          Opcional
        </h2>
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Para quem também quer o .xlsx atualizado na conta Microsoft. A sincronização entre
          dispositivos acima não depende disto.
        </p>
      </div>
      <OneDrivePanel />

      <div className="grid gap-3 lg:grid-cols-2">
        <Card className="space-y-3 p-4">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-success/10 text-success">
              <ArrowDownToLine className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-sm font-bold">Importar planilha Excel</h2>
              <p className="text-[10px] text-muted-foreground">.xlsx no layout do Gestão — clientes, apps, códigos e pagamentos.</p>
            </div>
          </div>
          <input
            ref={excelRef}
            type="file"
            accept=".xlsx,.xls"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void readExcel(file);
            }}
          />
          <Button variant="outline" className="w-full" onClick={() => excelRef.current?.click()}>
            <FileSpreadsheet className="h-4 w-4" /> Selecionar planilha
          </Button>
          <p className="text-[10px] leading-relaxed text-muted-foreground">
            Abas reconhecidas: uma por carteira (com coluna <strong>Nome</strong>), “Apps e Codigos”,
            “Apoio”, “Pagamento Mensal” e “Historico de Pagamentos”.
          </p>
        </Card>

        <Card className="space-y-3 p-4">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary/10 text-primary">
              <ArrowUpFromLine className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-sm font-bold">Restaurar backup JSON</h2>
              <p className="text-[10px] text-muted-foreground">Cópia completa, incluindo preferências e histórico.</p>
            </div>
          </div>
          <input
            ref={jsonRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void readJson(file);
            }}
          />
          <Button variant="outline" className="w-full" onClick={() => jsonRef.current?.click()}>
            <HardDrive className="h-4 w-4" /> Selecionar backup
          </Button>
          <p className="text-[10px] leading-relaxed text-muted-foreground">
            Restaurar substitui a base atual. Gere um backup antes de importar de outro dispositivo.
          </p>
        </Card>
      </div>

      <Card className="border-danger/25 p-4">
        <div className="flex items-start gap-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-danger/10 text-danger">
            <AlertTriangle className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-sm font-bold">Zona de manutenção</h2>
            <p className="text-[10px] text-muted-foreground">Ações irreversíveis para testes e recomeços.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {session?.cloud ? (
                <p className="text-[10px] leading-relaxed text-muted-foreground">
                  A base de exemplo fica no modo demonstração, fora da conta. Saia da conta para
                  explorá-la sem mexer nos dados reais.
                </p>
              ) : (
                <Button variant="outline" size="sm" onClick={() => setConfirmReset(true)}>
                  <RotateCcw className="h-3.5 w-3.5" /> Restaurar demonstração
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                className="text-danger hover:bg-danger/10 hover:text-danger"
                onClick={() => setConfirmClear(true)}
              >
                <RefreshCw className="h-3.5 w-3.5" /> Limpar toda a base
              </Button>
            </div>
          </div>
        </div>
      </Card>

      <Dialog open={!!preview} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Importar planilha</DialogTitle>
            <p className="text-xs text-muted-foreground">{preview?.fileName}</p>
          </DialogHeader>
          {preview && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <PreviewStat label="Clientes" value={preview.book.clients.length} />
                <PreviewStat label="Apps" value={preview.book.apps.length} />
                <PreviewStat label="Pagamentos" value={preview.book.payments.length} />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {preview.book.serverNames.slice(0, 8).map((server) => (
                  <Badge key={server} tone="neutral">
                    {server}
                  </Badge>
                ))}
              </div>
              <div className="space-y-2 rounded-lg border p-3">
                <p className="text-[11px] font-semibold">Como aplicar</p>
                {(
                  [
                    ["merge", "Mesclar", "Atualiza pelo nome + carteira e adiciona novos clientes."],
                    ["replace", "Substituir", "Remove os clientes atuais antes de importar."],
                  ] as const
                ).map(([key, label, detail]) => (
                  <label key={key} className="flex items-start gap-2 text-[11px]">
                    <input
                      type="radio"
                      name="import-mode"
                      checked={mode === key}
                      onChange={() => setMode(key)}
                      className="mt-0.5 accent-primary"
                    />
                    <span>
                      <span className="font-semibold">{label}</span>
                      <span className="block text-muted-foreground">{detail}</span>
                    </span>
                  </label>
                ))}
                <label className="flex items-center gap-2 border-t pt-2 text-[11px]">
                  <Checkbox checked={importPayments} onChange={() => setImportPayments(!importPayments)} />
                  Importar também os pagamentos da planilha
                </label>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreview(null)}>
              Cancelar
            </Button>
            <Button onClick={applyPreview}>Aplicar importação</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Restaurar demonstração?"
        description="Você perde os dados atuais e volta para a base de exemplo."
        confirmLabel="Restaurar"
        destructive
        onConfirm={() => {
          resetDemoData();
          toast.success("Base de demonstração restaurada.");
        }}
      />
      <AlertDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title="Limpar toda a base?"
        description="Clientes, apps, códigos e pagamentos serão removidos deste dispositivo."
        confirmLabel="Limpar tudo"
        destructive
        onConfirm={() => {
          clearAllData();
          toast.success("Base limpa.");
        }}
      />
    </div>
  );
}

function Metric({ label, value, detail }: { label: string; value: React.ReactNode; detail: string }) {
  return (
    <div className="bg-surface px-4 py-3">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 font-display text-base font-bold tabular-nums">{value}</p>
      <p className="text-[10px] text-muted-foreground">{detail}</p>
    </div>
  );
}

function PreviewStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-muted/50 p-2.5 text-center">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn("font-display text-lg font-bold", value === 0 && "text-muted-foreground")}>{value}</p>
    </div>
  );
}

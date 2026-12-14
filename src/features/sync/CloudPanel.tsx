import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  Cloud,
  CloudOff,
  LogOut,
  MonitorSmartphone,
  RefreshCw,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { AlertDialog, Badge, Button, Card } from "@/components/ui";
import { authMode, setAuthMode, signOut, useSession } from "@/lib/auth";
import { importAccountWallet, syncNow, useCloudStatus } from "@/lib/cloudSync";
import { isPristine, useDatabase } from "@/lib/store";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Conta e sincronização: o mesmo documento da carteira em todo dispositivo
 * que entrar com este e-mail. Sem planilha, sem configuração.
 */
export function CloudPanel() {
  const db = useDatabase();
  const session = useSession();
  const status = useCloudStatus();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [confirmImport, setConfirmImport] = useState(false);

  const online = session?.cloud === true;
  const label =
    status.phase === "error"
      ? "Sem conexão"
      : status.pending || status.phase === "syncing"
        ? "Sincronizando"
        : status.phase === "connecting"
          ? "Conectando"
          : "Em dia";
  const tone: "success" | "warning" | "danger" | "neutral" =
    status.phase === "error"
      ? "danger"
      : status.pending || status.phase === "syncing" || status.phase === "connecting"
        ? "warning"
        : online
          ? "success"
          : "neutral";

  async function run(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    try {
      await action();
      toast.success(message);
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "Não foi possível concluir.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b border-border/70 p-4">
        <span
          className={cn(
            "grid h-10 w-10 shrink-0 place-items-center rounded-xl ring-1 ring-inset",
            online ? "bg-primary/10 text-primary ring-primary/20" : "bg-muted text-muted-foreground ring-border",
          )}
        >
          {online ? <Cloud className="h-5 w-5" /> : <CloudOff className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-sm font-bold">Conta e sincronização</h2>
          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
            {online
              ? "A carteira desta conta é a mesma no computador, no navegador e no celular."
              : "A carteira está só neste aparelho. Entre com a conta para levar os dados a todos os dispositivos."}
          </p>
        </div>
        <Badge tone={tone}>
          <span className="h-1.5 w-1.5 rounded-full bg-current" /> {online ? label.toLowerCase() : "somente local"}
        </Badge>
      </div>

      {online ? (
        <div className="space-y-3 p-4">
          <div className="grid gap-2 sm:grid-cols-3">
            <Info label="Conta" value={session?.email ?? ""} detail={session?.name ?? ""} />
            <Info
              label="Última sincronização"
              value={formatDateTime(status.lastSyncAt)}
              detail={status.pending ? "alterações a caminho" : "tudo enviado"}
            />
            <Info
              label="Carteira"
              value={`${db.clients.length} clientes`}
              detail={`${db.payments.length} pagamentos`}
            />
          </div>

          {status.error && (
            <p className="rounded-lg bg-danger/10 px-3 py-2 text-[11px] font-medium text-danger">
              {status.error} {status.phase === "error" && "Vamos tentar de novo automaticamente."}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-9"
              disabled={busy}
              onClick={() => void run(syncNow, "Carteira sincronizada.")}
            >
              <RefreshCw className={cn("h-3.5 w-3.5", (busy || status.phase === "syncing") && "animate-spin")} />
              Sincronizar agora
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-9 text-muted-foreground"
              disabled={busy}
              onClick={() => setConfirmImport(true)}
            >
              <Sparkles className="h-3.5 w-3.5" /> Trazer carteira antiga da conta
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto h-9 text-muted-foreground"
              onClick={() => {
                void signOut();
                nav("/login");
              }}
            >
              <LogOut className="h-3.5 w-3.5" /> Sair
            </Button>
          </div>

          <p className="flex items-center gap-1.5 text-[10px] leading-relaxed text-muted-foreground">
            <CheckCircle2 className="h-3 w-3 text-success" />
            Cada aparelho guarda uma cópia local, então o app abre mesmo sem internet e sincroniza quando
            volta a conectar.
          </p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Conta na nuvem: entre com e-mail e senha em qualquer celular ou computador e a carteira
              aparece igual, atualizada em tempo real. Nada de planilha ou fonte de dados para configurar.
            </p>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <MonitorSmartphone className="h-3 w-3" /> computador
              </span>
              <span className="inline-flex items-center gap-1">
                <Smartphone className="h-3 w-3" /> celular
              </span>
              <span className="inline-flex items-center gap-1">
                <RefreshCw className="h-3 w-3" /> tempo real
              </span>
            </p>
          </div>
          <Button
            className="h-9"
            size="sm"
            onClick={() => {
              setAuthMode("cloud");
              if (authMode() === "cloud" && session) void signOut();
              nav("/login");
            }}
          >
            Entrar com a conta <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      <AlertDialog
        open={confirmImport}
        onOpenChange={setConfirmImport}
        title="Trazer a carteira antiga?"
        description={
          isPristine()
            ? "Vamos copiar clientes, códigos e pagamentos que esta conta já tinha e enviar para a nuvem."
            : "A carteira antiga desta conta substitui os clientes, códigos e pagamentos deste aparelho. Gere um backup antes se quiser guardar o que está aqui."
        }
        confirmLabel="Trazer carteira"
        onConfirm={() => {
          void run(async () => {
            const result = await importAccountWallet();
            toast.success(`${result.clients} clientes e ${result.payments} pagamentos importados.`);
          }, "Carteira da conta aplicada.");
        }}
      />
    </Card>
  );
}

function Info({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-muted/40 px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 truncate text-xs font-semibold">{value}</p>
      <p className="truncate text-[10px] text-muted-foreground">{detail}</p>
    </div>
  );
}

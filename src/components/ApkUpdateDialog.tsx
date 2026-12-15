import { Download, Loader2, RefreshCw, ShieldCheck, TriangleAlert } from "lucide-react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Progress,
} from "@/components/ui";
import {
  cancelApkUpdate,
  openApkInstallPermission,
  retryApkUpdate,
  useApkUpdate,
} from "@/lib/apkUpdate";

function formatMb(bytes: number) {
  if (!bytes || bytes <= 0) return "";
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

/** Diálogo global do download/instalação do APK pelo próprio app. */
export function ApkUpdateDialog() {
  const upd = useApkUpdate();
  const open = upd.phase !== "idle";

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) void cancelApkUpdate();
      }}
    >
      <DialogContent showClose={false} className="max-w-sm gap-3">
        {upd.phase === "permission" && (
          <>
            <DialogHeader>
              <span className="mb-1 grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <DialogTitle>Permitir instalação</DialogTitle>
              <DialogDescription className="text-[13px] leading-relaxed">
                O Android pede uma autorização única para atualizar pelo próprio app: permita que o
                Gestão instale apps desta fonte. Ao voltar, o download começa sozinho.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="mt-1">
              <Button variant="outline" className="h-9 text-xs" onClick={() => void cancelApkUpdate()}>
                Cancelar
              </Button>
              <Button className="h-9 text-xs" onClick={() => void openApkInstallPermission()}>
                <ShieldCheck className="h-4 w-4" /> Abrir permissão
              </Button>
            </DialogFooter>
          </>
        )}

        {upd.phase === "downloading" && (
          <>
            <DialogHeader>
              <span className="mb-1 grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary">
                <Loader2 className="h-5 w-5 animate-spin" />
              </span>
              <DialogTitle>Baixando versão {upd.version}</DialogTitle>
              <DialogDescription className="text-[13px] leading-relaxed">
                O download continua dentro do app. Não feche o Gestão.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Progress value={upd.percent} className="h-2" />
              <div className="flex items-center justify-between text-[11px] font-medium tabular-nums text-muted-foreground">
                <span>{upd.percent}%</span>
                <span>
                  {upd.downloaded > 0 ? formatMb(upd.downloaded) : ""}
                  {upd.total > 0 ? `${upd.downloaded > 0 ? " de " : ""}${formatMb(upd.total)}` : ""}
                </span>
              </div>
            </div>
            <DialogFooter className="mt-1">
              <Button variant="outline" className="h-9 text-xs" onClick={() => void cancelApkUpdate()}>
                Cancelar download
              </Button>
            </DialogFooter>
          </>
        )}

        {upd.phase === "installing" && (
          <>
            <DialogHeader>
              <span className="mb-1 grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary">
                <Download className="h-5 w-5" />
              </span>
              <DialogTitle>Instalador aberto</DialogTitle>
              <DialogDescription className="text-[13px] leading-relaxed">
                Confirme em Atualizar na janela do Android. Seus dados locais são preservados. Se a
                janela fechar sem atualizar, toque em Atualizar app novamente.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="mt-1">
              <Button className="h-9 text-xs" onClick={() => void cancelApkUpdate()}>
                Fechar
              </Button>
            </DialogFooter>
          </>
        )}

        {upd.phase === "error" && (
          <>
            <DialogHeader>
              <span className="mb-1 grid h-10 w-10 place-items-center rounded-xl bg-danger/10 text-danger">
                <TriangleAlert className="h-5 w-5" />
              </span>
              <DialogTitle>Não foi possível atualizar</DialogTitle>
              <DialogDescription className="text-[13px] leading-relaxed">
                {upd.message ?? "Falha ao baixar a atualização."}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="mt-1">
              <Button variant="outline" className="h-9 text-xs" onClick={() => void cancelApkUpdate()}>
                Fechar
              </Button>
              <Button className="h-9 text-xs" onClick={retryApkUpdate}>
                <RefreshCw className="h-4 w-4" /> Tentar novamente
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

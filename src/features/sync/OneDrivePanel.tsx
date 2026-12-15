import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Cloud,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  Unlink,
} from "lucide-react";
import { toast } from "sonner";
import {
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Switch,
} from "@/components/ui";
import {
  ONEDRIVE_REDIRECT_URI,
  checkOneDriveConnection,
  clearOneDriveError,
  completeOneDriveAuth,
  disconnectOneDrive,
  downloadUrlForLink,
  isValidOneDriveClientId,
  linkOneDriveFile,
  pullNow,
  pushNow,
  resolveOneDriveLink,
  searchOneDriveWorkbooks,
  setAutoSync,
  setOneDriveClientId,
  startOneDriveAuth,
  useOneDrive,
  type OneDriveFile,
} from "@/lib/onedrive";
import { useSession } from "@/lib/auth";
import { resetWallet } from "@/lib/store";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export function OneDrivePanel() {
  const state = useOneDrive();
  const session = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const [clientId, setClientId] = useState(state.config.clientId);
  const [query, setQuery] = useState("");
  const [shareUrl, setShareUrl] = useState("");
  const [results, setResults] = useState<OneDriveFile[]>([]);
  const [searching, setSearching] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unlinkOpen, setUnlinkOpen] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const handled = useRef(false);

  const linked = !!state.config.file;
  const configured = !!state.config.clientId;
  const native = Capacitor.isNativePlatform();

  /* Retorno do OAuth: /backup?code=…&state=… */
  useEffect(() => {
    if (handled.current) return;
    const params = new URLSearchParams(location.search);
    if (!params.get("code") && !params.get("error")) return;
    handled.current = true;
    setAuthBusy(true);
    void completeOneDriveAuth(params)
      .then((ok) => {
        if (ok) toast.success("OneDrive conectado.");
        navigate("/backup", { replace: true });
      })
      .catch((caught: unknown) => {
        setError(caught instanceof Error ? caught.message : "Falha ao concluir a conexão.");
      })
      .finally(() => setAuthBusy(false));
  }, [location.search, navigate]);

  const refreshList = useCallback(async (term: string) => {
    setSearching(true);
    setError(null);
    try {
      setResults(await searchOneDriveWorkbooks(term));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível listar as planilhas.");
    } finally {
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    if (state.connected && !linked) void refreshList("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.connected, linked]);

  async function run(action: () => Promise<unknown>, success: string) {
    setError(null);
    try {
      await action();
      toast.success(success);
    } catch (caught) {
      const text = caught instanceof Error ? caught.message : "Falha na sincronização.";
      setError(text);
      toast.error(text);
    }
  }

  async function connect() {
    const id = clientId.trim();
    if (!id) {
      setError("Informe o client ID do aplicativo registrado no Microsoft Entra ID.");
      return;
    }
    if (!isValidOneDriveClientId(id)) {
      setError(
        "O client ID está incompleto. Ele tem o formato 00000000-0000-0000-0000-000000000000 — copie de novo na visão geral do aplicativo no Entra.",
      );
      return;
    }
    setOneDriveClientId(id);
    setAuthBusy(true);
    try {
      await startOneDriveAuth();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível conectar.");
      setAuthBusy(false);
    }
  }

  async function link(file: OneDriveFile) {
    await run(
      () => linkOneDriveFile(file),
      "Planilha vinculada. O app agora sincroniza com este arquivo.",
    );
  }

  /**
   * Desvincular a planilha devolve o app ao estado inicial: sem vínculo e sem
   * dados de clientes/pagamentos. O arquivo no OneDrive não é tocado.
   */
  function unlinkSheet() {
    disconnectOneDrive(false);
    resetWallet();
    setUnlinkOpen(false);
    toast.success("Planilha desvinculada. A carteira está vazia.");
  }

  /**
   * Caminho sem login: o navegador abre o link com ?download=1, o OneDrive cria
   * a sessão de convidado e entrega o .xlsx. O app não pode ler esses bytes
   * (CORS), mas o usuário importa o arquivo baixado no bloco abaixo.
   */
  function downloadSheet() {
    setError(null);
    try {
      const url = downloadUrlForLink(shareUrl);
      if (native) {
        void navigator.clipboard
          .writeText(url)
          .then(() => toast.success("Link copiado. Abra no Chrome, baixe e importe a planilha abaixo."))
          .catch(() => toast.error("Não foi possível copiar o link."));
        return;
      }
      window.open(url, "_blank", "noopener,noreferrer");
      setDownloaded(true);
      toast.success("Download aberto. Importe a planilha abaixo para usar os dados.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Link inválido.");
    }
  }

  async function testConnection() {
    try {
      const account = await checkOneDriveConnection();
      toast.success(`Conectado como ${account}.`);
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "Falha ao consultar a conta.");
    }
  }

  return (
    <Card className="overflow-hidden">
      <div className="relative overflow-hidden bg-brand p-4 text-white sm:p-5">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(420px_200px_at_92%_-20%,rgba(255,255,255,0.18),transparent)]" />
        <div className="relative z-10 flex flex-wrap items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/12 ring-1 ring-inset ring-white/20">
            <Cloud className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/60">
              Sincronização em tempo real
            </p>
            <h2 className="font-display text-base font-bold">Planilha do OneDrive</h2>
            <p className="mt-0.5 text-[11px] leading-relaxed text-white/65">
              O .xlsx escolhido passa a ser a base do app: cada alteração é enviada para o mesmo
              arquivo e edições feitas nele voltam automaticamente.
            </p>
          </div>
          <StatusChip linked={linked} state={state} />
        </div>
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        {state.lastError && state.lastError !== error && (
          <div className="rounded-xl border border-danger/30 bg-danger/5 p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-danger">
              <TriangleAlert className="h-3.5 w-3.5" /> Último erro do OneDrive
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-danger/90">{state.lastError}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {!state.connected && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8"
                  onClick={() => void connect()}
                  disabled={authBusy || !configured}
                >
                  <Cloud className="h-3.5 w-3.5" /> Tentar conectar
                </Button>
              )}
              <button
                type="button"
                onClick={() => {
                  clearOneDriveError();
                  setError(null);
                }}
                className="text-[10px] font-medium text-muted-foreground hover:text-foreground"
              >
                Limpar aviso
              </button>
            </div>
          </div>
        )}

        {!configured && (
          <div className="grid gap-3 lg:grid-cols-[1.2fr_1fr]">
            <div className="space-y-2.5">
              <div className="space-y-1">
                <Label htmlFor="onedrive-client-id">Client ID do aplicativo (Microsoft Entra ID)</Label>
                <div className="flex flex-col gap-1.5 sm:flex-row">
                  <Input
                    id="onedrive-client-id"
                    value={clientId}
                    onChange={(event) => setClientId(event.target.value)}
                    placeholder="00000000-0000-0000-0000-000000000000"
                    className="font-mono text-xs"
                  />
                  <Button
                    variant="outline"
                    onClick={() => {
                      if (!isValidOneDriveClientId(clientId)) {
                        setError(
                          "O client ID está incompleto. Ele tem o formato 00000000-0000-0000-0000-000000000000.",
                        );
                        return;
                      }
                      setError(null);
                      setOneDriveClientId(clientId);
                      toast.success("Client ID salvo.");
                    }}
                    disabled={!clientId.trim()}
                  >
                    Salvar
                  </Button>
                </div>
              </div>
              <Button onClick={() => void connect()} disabled={authBusy || !clientId.trim()} className="w-full sm:w-auto">
                {authBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Cloud className="h-4 w-4" />}
                Conectar OneDrive
              </Button>
            </div>

            <div className="rounded-xl border bg-muted/30 p-3 text-[11px] leading-relaxed text-muted-foreground">
              <p className="flex items-center gap-1.5 font-semibold text-foreground">
                <ShieldCheck className="h-3.5 w-3.5 text-primary" /> Configuração única no Azure
              </p>
              <ol className="mt-1.5 list-inside list-decimal space-y-1">
                <li>
                  Registre um app em{" "}
                  <a
                    href="https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-primary underline-offset-2 hover:underline"
                  >
                    Microsoft Entra ID → Registros de aplicativo
                  </a>
                  .
                </li>
                <li>
                  Em “Autenticação”, adicione a plataforma <strong>Aplicativo de página única (SPA)</strong> com{" "}
                  <strong>as duas</strong> URIs abaixo (com e sem barra final).
                </li>
                <li>Em “Permissões da API”, adicione a permissão delegada <strong>Files.ReadWrite</strong>.</li>
                <li>Copie o “ID do aplicativo (cliente)” da visão geral, cole acima e conecte.</li>
              </ol>
              <div className="mt-2 space-y-1.5">
                {[ONEDRIVE_REDIRECT_URI, alternateRedirectUri(ONEDRIVE_REDIRECT_URI)].map((uri) => (
                  <div key={uri} className="flex items-center gap-1.5 rounded-lg border bg-surface p-2">
                    <code className="min-w-0 flex-1 truncate text-[10px] text-foreground">{uri}</code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard
                          .writeText(uri)
                          .then(() => toast.success("URI copiada."))
                          .catch(() => toast.error("Não foi possível copiar."));
                      }}
                      className="shrink-0 text-muted-foreground hover:text-primary"
                      aria-label={`Copiar URI ${uri}`}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[10px] leading-relaxed">
                No aplicativo Android a URI é <code className="text-foreground">https://localhost/</code> — cadastre
                essa também se for conectar por lá.
              </p>
            </div>
          </div>
        )}

        {configured && !state.connected && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 p-3">
            <div className="min-w-0 text-[11px]">
              <p className="font-semibold text-foreground">Aplicativo configurado</p>
              <p className="truncate font-mono text-[10px] text-muted-foreground">{state.config.clientId}</p>
            </div>
            <div className="flex gap-1.5">
              <Button size="sm" onClick={() => void connect()} disabled={authBusy}>
                {authBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Cloud className="h-3.5 w-3.5" />}
                Conectar OneDrive
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setOneDriveClientId("");
                  setClientId("");
                }}
              >
                Alterar ID
              </Button>
            </div>
          </div>
        )}

        {configured && state.connected && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 p-3">
            <div className="min-w-0 text-[11px]">
              <p className="font-semibold text-foreground">
                {state.config.account ? `Conectado como ${state.config.account}` : "Conta Microsoft conectada"}
              </p>
              <p className="truncate font-mono text-[10px] text-muted-foreground">{state.config.clientId}</p>
            </div>
            <div className="flex gap-1.5">
              <Button size="sm" variant="outline" onClick={() => void testConnection()}>
                <ShieldCheck className="h-3.5 w-3.5" /> Testar conexão
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  disconnectOneDrive(true);
                  toast.success("Conta do OneDrive desconectada.");
                }}
              >
                Trocar conta
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setOneDriveClientId("");
                  setClientId("");
                }}
              >
                Alterar ID
              </Button>
            </div>
          </div>
        )}

        {!state.connected && !linked && (
          <section className="flex flex-col gap-2 rounded-xl border p-3">
            <h3 className="flex items-center gap-1.5 text-xs font-bold">
              <Link2 className="h-3.5 w-3.5 text-primary" /> Link da planilha
            </h3>
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              Cole o link de <strong>Compartilhar → Copiar link</strong>. Sincronizar direto exige a conta
              Microsoft; sem conectar,{" "}
              {native
                ? "copie o link, baixe no navegador do celular e importe abaixo."
                : "o app baixa o arquivo no navegador para importar abaixo."}
            </p>
            <div className="flex flex-col gap-1.5 sm:flex-row">
              <Input
                value={shareUrl}
                onChange={(event) => {
                  setShareUrl(event.target.value);
                  setDownloaded(false);
                }}
                placeholder="https://1drv.ms/x/…"
                className="h-9 text-xs"
                aria-label="Link do OneDrive"
              />
              <Button
                size="sm"
                className="h-9 shrink-0"
                onClick={downloadSheet}
                disabled={!shareUrl.trim()}
              >
                {native ? <Copy className="h-3.5 w-3.5" /> : <ArrowDownToLine className="h-3.5 w-3.5" />}
                {native ? "Copiar link" : "Baixar planilha"}
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-8"
                onClick={() => void connect()}
                disabled={authBusy || !configured}
              >
                {authBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Cloud className="h-3.5 w-3.5" />}
                {configured ? "Conectar e sincronizar" : "Conectar conta Microsoft"}
              </Button>
              {downloaded && (
                <p className="text-[10px] font-medium leading-relaxed text-success">
                  Download aberto. Use <strong>Importar planilha Excel</strong> abaixo para carregar os dados.
                </p>
              )}
            </div>
            {!configured && (
              <p className="text-[10px] leading-relaxed text-muted-foreground">
                O botão de sincronizar precisa do client ID do app no Entra (configuração única, acima). O
                download funciona sem isso.
              </p>
            )}
          </section>
        )}

        {state.connected && !linked && (
          <div className="grid gap-3 lg:grid-cols-2">
            <section className="space-y-2 rounded-xl border p-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold">Escolher planilha no OneDrive</h3>
                <div className="flex items-center gap-1.5">
                  <Badge tone="success">conectado</Badge>
                  <button
                    type="button"
                    onClick={() => {
                      disconnectOneDrive(true);
                      toast.success("Conta do OneDrive desconectada.");
                    }}
                    className="text-[10px] font-medium text-muted-foreground hover:text-danger"
                  >
                    Desconectar conta
                  </button>
                </div>
              </div>
              <div className="flex gap-1.5">
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void refreshList(query);
                      }
                    }}
                    placeholder="Buscar .xlsx no OneDrive…"
                    className="h-9 pl-8 text-xs"
                    aria-label="Buscar planilha no OneDrive"
                  />
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9"
                  onClick={() => void refreshList(query)}
                  disabled={searching}
                >
                  {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Buscar"}
                </Button>
              </div>
              <ul className="max-h-44 divide-y divide-border/60 overflow-y-auto rounded-lg border">
                {results.length === 0 && (
                  <li className="px-3 py-4 text-center text-[11px] text-muted-foreground">
                    {searching ? "Procurando planilhas…" : "Nenhuma planilha .xlsx encontrada."}
                  </li>
                )}
                {results.map((file) => (
                  <li key={file.id}>
                    <button
                      type="button"
                      onClick={() => void link(file)}
                      disabled={state.busy}
                      className="flex w-full items-center gap-2 px-2.5 py-2 text-left transition-colors hover:bg-muted disabled:opacity-60"
                    >
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-success/10 text-success">
                        <ArrowDownToLine className="h-3.5 w-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold">{file.name}</span>
                        <span className="block text-[10px] text-muted-foreground">
                          {file.size ? `${Math.max(1, Math.round(file.size / 1024))} KB` : "planilha"}
                          {file.remoteModifiedAt
                            ? ` · ${new Date(file.remoteModifiedAt).toLocaleDateString("pt-BR")}`
                            : ""}
                        </span>
                      </span>
                      <ArrowDownToLine className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <section className="flex flex-col gap-2 rounded-xl border p-3">
              <h3 className="flex items-center gap-1.5 text-xs font-bold">
                <Link2 className="h-3.5 w-3.5 text-primary" /> Usar link compartilhado
              </h3>
              <p className="text-[10px] leading-relaxed text-muted-foreground">
                No OneDrive, use <strong>Compartilhar → Copiar link</strong> e cole aqui. Aceita links
                privados (1drv.ms/x/…), onedrive.live.com e SharePoint — o arquivo precisa estar
                acessível para a conta conectada.
              </p>
              <Input
                value={shareUrl}
                onChange={(event) => setShareUrl(event.target.value)}
                placeholder="https://1drv.ms/x/…"
                className="h-9 text-xs"
                aria-label="Link compartilhado do OneDrive"
              />
              <Button
                variant="outline"
                size="sm"
                className="h-9"
                disabled={!shareUrl.trim() || state.busy}
                onClick={() =>
                  void run(async () => {
                    const file = await resolveOneDriveLink(shareUrl);
                    await linkOneDriveFile(file);
                    setShareUrl("");
                  }, "Planilha vinculada pelo link.")
                }
              >
                {state.busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
                Vincular planilha
              </Button>
              <p className="mt-auto rounded-lg bg-warning/5 px-2.5 py-1.5 text-[10px] leading-relaxed text-warning ring-1 ring-inset ring-warning/20">
                Ao vincular, o conteúdo da planilha substitui a base deste dispositivo. Exporte um
                backup antes se quiser preservar os dados atuais.
              </p>
            </section>
          </div>
        )}

        {linked && state.config.file && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-muted/25 p-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-success/10 text-success">
                <CheckCircle2 className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate text-xs font-bold">
                  {state.config.file.name}
                  {state.config.file.webUrl && (
                    <a
                      href={state.config.file.webUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-muted-foreground hover:text-primary"
                      aria-label="Abrir no OneDrive"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </p>
                <p className="truncate text-[10px] text-muted-foreground">
                  {state.dirty
                    ? "Alterações locais aguardando envio"
                    : state.config.lastSyncAt
                      ? `Sincronizado em ${formatDateTime(state.config.lastSyncAt)}`
                      : "Aguardando primeira sincronização"}
                  {state.config.lastDirection === "push" ? " · enviado ao OneDrive" : ""}
                  {state.config.lastDirection === "pull" ? " · recebido do OneDrive" : ""}
                </p>
              </div>
              <Badge tone={state.dirty ? "warning" : state.phase === "error" ? "danger" : "success"}>
                {state.busy || state.phase === "syncing"
                  ? "sincronizando"
                  : state.dirty
                    ? "pendente"
                    : "em dia"}
              </Badge>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Button
                size="sm"
                className="h-9"
                onClick={() => void run(pushNow, "Planilha enviada ao OneDrive.")}
                disabled={state.busy}
              >
                {state.busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowUpFromLine className="h-3.5 w-3.5" />}
                Enviar agora
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-9"
                onClick={() => void run(pullNow, "Planilha do OneDrive aplicada.")}
                disabled={state.busy}
              >
                <ArrowDownToLine className="h-3.5 w-3.5" /> Baixar do OneDrive
              </Button>
              <label className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] sm:ml-auto">
                <span className="font-medium">Sincronizar automaticamente</span>
                <Switch
                  checked={state.config.autoSync}
                  onCheckedChange={setAutoSync}
                  aria-label="Sincronizar automaticamente"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 border-t border-border/60 pt-2.5">
              <p className="flex max-w-xl items-start gap-1.5 text-[10px] leading-relaxed text-muted-foreground">
                <RefreshCw className="mt-0.5 h-3 w-3 shrink-0" />
                O envio acontece logo após cada alteração (com pequeno debounce) e o app consulta a
                planilha a cada 20 segundos para trazer edições feitas no OneDrive. Cada envio reescreve o
                arquivo a partir do app: abas, colunas, catálogo (apps, servidores e contas), clientes e
                pagamentos acompanham exatamente o que foi alterado aqui. Mantenha esta aba aberta para a
                sincronização em tempo real.
              </p>
              <button
                type="button"
                onClick={() => setUnlinkOpen(true)}
                className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[10px] font-medium text-muted-foreground/70 transition-colors hover:bg-muted hover:text-foreground"
              >
                <Unlink className="h-3 w-3" /> Desvincular planilha
              </button>
            </div>
          </div>
        )}

        <Dialog open={unlinkOpen} onOpenChange={setUnlinkOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Desvincular planilha?</DialogTitle>
              <DialogDescription>
                {state.config.file?.name ?? "A planilha vinculada"} deixa de ser sincronizada com o
                aplicativo.
              </DialogDescription>
            </DialogHeader>
            <ul className="space-y-2 text-[11px] leading-relaxed text-muted-foreground">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                O arquivo no OneDrive não é alterado nem apagado.
              </li>
              <li className="flex items-start gap-2">
                <Trash2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" />
                Clientes, pagamentos e histórico deste aparelho são apagados — o app volta vazio, como
                recém-instalado.
              </li>
              {session?.cloud && (
                <li className="flex items-start gap-2">
                  <Trash2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" />
                  A carteira da conta na nuvem também é esvaziada, para nenhum outro aparelho recuperar os
                  dados.
                </li>
              )}
              <li className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                A conta Microsoft continua conectada, caso queira vincular outra planilha depois.
              </li>
            </ul>
            <DialogFooter>
              <Button variant="outline" onClick={() => setUnlinkOpen(false)}>
                Cancelar
              </Button>
              <Button variant="danger" onClick={unlinkSheet}>
                <Unlink className="h-3.5 w-3.5" /> Desvincular e limpar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {error && (
          <p
            role="alert"
            className="flex items-start gap-1.5 rounded-lg bg-danger/10 px-3 py-2 text-[11px] font-medium text-danger"
          >
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {error}
          </p>
        )}

        {state.phase === "error" && state.message && state.message !== error && (
          <p className="flex items-start gap-1.5 rounded-lg bg-danger/10 px-3 py-2 text-[11px] text-danger">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {state.message}
          </p>
        )}
      </div>
    </Card>
  );
}

function StatusChip({ linked, state }: { linked: boolean; state: ReturnType<typeof useOneDrive> }) {
  const label = !state.connected
    ? "não conectado"
    : linked
      ? state.busy
        ? "sincronizando"
        : state.dirty
          ? "pendente"
          : "em dia"
      : "conectado";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold ring-1 ring-inset backdrop-blur",
        !state.connected
          ? "bg-white/10 text-white/70 ring-white/20"
          : state.dirty
            ? "bg-amber-400/20 text-amber-100 ring-amber-200/30"
            : "bg-emerald-400/20 text-emerald-50 ring-emerald-200/30",
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          !state.connected ? "bg-white/50" : state.dirty ? "bg-amber-200" : "bg-emerald-300",
        )}
      />
      {label}
    </span>
  );
}

/** A URI registrada pode ter sido copiada com ou sem barra final. */
function alternateRedirectUri(uri: string) {
  return uri.endsWith("/") ? uri.slice(0, -1) : `${uri}/`;
}

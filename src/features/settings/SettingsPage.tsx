import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  Cloud,
  Command,
  Download,
  ExternalLink,
  Github,
  HardDrive,
  Keyboard,
  LogOut,
  Moon,
  PackageCheck,
  Palette,
  RefreshCw,
  ShieldCheck,
  Sun,
  UserRound,
  Users,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Badge, Button, Card, Input, Label, PageHeader, Switch } from "@/components/ui";
import { changePassword, renameAccount, signOut, useSession } from "@/lib/auth";
import { useCloudStatus } from "@/lib/cloudSync";
import { useDatabase } from "@/lib/store";
import { useTheme } from "@/lib/theme";
import { brl, formatDateTime } from "@/lib/format";
import {
  APP_VERSION,
  PAGES_URL,
  REPO_URL,
  checkForUpdate,
  type UpdateInfo,
} from "@/lib/appUpdate";
import { isApkUpdateSupported, startApkUpdate, useApkUpdate } from "@/lib/apkUpdate";
import { cn } from "@/lib/utils";

const COMFORT_KEY = "gestao:reading-comfort";

export function SettingsPage() {
  const db = useDatabase();
  const session = useSession();
  const status = useCloudStatus();
  const { dark, setDark } = useTheme();
  const nav = useNavigate();
  const [name, setName] = useState(session?.name ?? "");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [comfort, setComfort] = useState(() => localStorage.getItem(COMFORT_KEY) === "1");
  const [saving, setSaving] = useState(false);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const apkUpdate = useApkUpdate();

  async function verifyUpdate() {
    setChecking(true);
    try {
      setUpdate(await checkForUpdate());
    } finally {
      setChecking(false);
    }
  }

  useEffect(() => {
    void verifyUpdate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("reading-comfort", comfort);
    localStorage.setItem(COMFORT_KEY, comfort ? "1" : "0");
  }, [comfort]);

  const stats = useMemo(
    () => ({
      clients: db.clients.length,
      apps: db.clientApps.length,
      payments: db.payments.length,
      revenue: db.clients.filter((client) => client.due_day != null).reduce((sum, client) => sum + client.value, 0),
    }),
    [db],
  );

  async function saveProfile() {
    await renameAccount(name);
    toast.success("Nome atualizado.");
  }

  async function savePassword(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    const error = await changePassword(current, next);
    setSaving(false);
    if (error) {
      toast.error(error);
      return;
    }
    setCurrent("");
    setNext("");
    toast.success("Senha alterada.");
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Sistema"
        title="Ajustes"
        description="Conta local, aparência e atalhos do Gestão."
        icon={<Palette className="h-5 w-5" />}
      />

      <div className="grid gap-3 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="flex items-center gap-1.5 font-display text-sm font-bold">
            <UserRound className="h-4 w-4 text-primary" /> Conta
          </h2>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {session?.cloud
              ? "Conta na nuvem — a mesma carteira em qualquer dispositivo, sincronizada em tempo real."
              : "Sessão local — o e-mail identifica a conta neste dispositivo."}
          </p>
          <div className="mt-3 space-y-2.5">
            <div className="space-y-1">
              <Label htmlFor="settings-name">Nome</Label>
              <div className="flex gap-2">
                <Input id="settings-name" value={name} onChange={(event) => setName(event.target.value)} />
                <Button variant="outline" onClick={() => void saveProfile()} disabled={!name.trim()}>
                  Salvar
                </Button>
              </div>
            </div>
            <div className="rounded-lg bg-muted/40 p-2.5 text-[11px]">
              <p className="font-semibold">{session?.email}</p>
              <p className="text-muted-foreground">Sessão iniciada em {formatDateTime(session?.since)}</p>
              <p className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                {session?.cloud ? (
                  <>
                    <Cloud className="h-3 w-3 text-primary" /> dados na nuvem ·{" "}
                    {status.phase === "error" ? "sem conexão" : status.pending ? "sincronizando" : "em dia"}
                  </>
                ) : (
                  <>
                    <HardDrive className="h-3 w-3" /> dados somente neste aparelho
                  </>
                )}
              </p>
            </div>
            <form onSubmit={savePassword} className="space-y-2 border-t pt-2.5">
              <p className="text-[11px] font-semibold">Alterar senha</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  type="password"
                  placeholder="Senha atual"
                  aria-label="Senha atual"
                  value={current}
                  onChange={(event) => setCurrent(event.target.value)}
                />
                <Input
                  type="password"
                  placeholder="Nova senha"
                  aria-label="Nova senha"
                  value={next}
                  onChange={(event) => setNext(event.target.value)}
                />
              </div>
              <Button type="submit" variant="outline" className="w-full" disabled={saving || !current || !next}>
                <ShieldCheck className="h-4 w-4" /> Alterar senha
              </Button>
            </form>
          </div>
        </Card>

        <Card className="p-4">
          <h2 className="flex items-center gap-1.5 font-display text-sm font-bold">
            <Palette className="h-4 w-4 text-primary" /> Aparência
          </h2>
          <div className="mt-3 space-y-2">
            <div className="flex items-center justify-between gap-3 rounded-lg border p-2.5">
              <span className="flex items-center gap-2 text-xs font-medium">
                {dark ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />} Tema {dark ? "escuro" : "claro"}
              </span>
              <Switch checked={dark} onCheckedChange={setDark} aria-label="Alternar tema" />
            </div>
            <label className="flex items-center justify-between gap-3 rounded-lg border p-2.5">
              <span>
                <span className="block text-xs font-medium">Leitura confortável</span>
                <span className="block text-[10px] text-muted-foreground">Textos e áreas de toque maiores.</span>
              </span>
              <Switch checked={comfort} onCheckedChange={setComfort} />
            </label>
            <div className="rounded-lg bg-muted/40 p-2.5 text-[10px] leading-relaxed text-muted-foreground">
              A paleta combina verde-petróleo, dourado e superfícies neutras — contraste alto em ambos os temas.
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <h2 className="flex items-center gap-1.5 font-display text-sm font-bold">
            <Keyboard className="h-4 w-4 text-primary" /> Atalhos
          </h2>
          <ul className="mt-3 divide-y divide-border/60 text-[11px]">
            {[
              ["Ctrl / ⌘ + K", "Busca rápida e comandos"],
              ["Esc", "Fechar janelas e o painel de busca"],
              ["Enter", "Confirmar formulários"],
              ["Tab", "Navegar entre campos"],
            ].map(([keys, label]) => (
              <li key={keys} className="flex items-center justify-between py-1.5">
                <span className="text-muted-foreground">{label}</span>
                <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px]">{keys}</kbd>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-center gap-1.5 rounded-lg bg-primary/5 p-2 text-[10px] text-primary ring-1 ring-inset ring-primary/15">
            <Command className="h-3 w-3" /> A paleta também aceita nome de cliente.
          </div>
        </Card>

        <Card className="p-4">
          <h2 className="flex items-center gap-1.5 font-display text-sm font-bold">
            <Wallet className="h-4 w-4 text-primary" /> Sua base
          </h2>
          <dl className="mt-3 grid grid-cols-2 gap-2">
            {[
              ["Clientes", String(stats.clients), <Users key="u" className="h-3.5 w-3.5" />],
              ["Credenciais", String(stats.apps), <ShieldCheck key="s" className="h-3.5 w-3.5" />],
              ["Pagamentos", String(stats.payments), <Wallet key="w" className="h-3.5 w-3.5" />],
              ["Receita ativa", brl(stats.revenue), <Wallet key="r" className="h-3.5 w-3.5" />],
            ].map(([label, value, icon]) => (
              <div key={String(label)} className="rounded-lg bg-muted/40 p-2.5">
                <dt className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-muted-foreground">
                  {icon} {label as string}
                </dt>
                <dd className="font-display text-base font-bold tabular-nums">{value as string}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <Badge tone="success">local-first</Badge>
            <Badge tone="neutral">Excel-compatível</Badge>
            <Badge tone="primary">v{db.version}.0</Badge>
          </div>
          <Button
            variant="ghost"
            className="mt-3 w-full text-danger hover:bg-danger/10 hover:text-danger"
            onClick={() => {
              signOut();
              nav("/login");
            }}
          >
            <LogOut className="h-4 w-4" /> Encerrar sessão
          </Button>
        </Card>

        <Card className="flex flex-col gap-3 p-4">
          <div className="flex items-start justify-between gap-2">
            <h2 className="flex items-center gap-1.5 font-display text-sm font-bold">
              <PackageCheck className="h-4 w-4 text-primary" /> Atualizações
            </h2>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => void verifyUpdate()}
              disabled={checking}
            >
              <RefreshCw className={cn("h-3.5 w-3.5", checking && "animate-spin")} /> Verificar
            </Button>
          </div>

          <div className="rounded-lg bg-muted/40 p-3">
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Versão instalada</p>
            <p className="font-display text-xl font-bold tabular-nums">v{APP_VERSION}</p>
            {update && (
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                {update.error
                  ? update.error
                  : update.hasUpdate
                    ? `Nova versão ${update.latest} disponível — baixe e instale pelo próprio app.`
                    : `Você está na versão mais recente${update.latest ? ` (${update.latest})` : ""}.`}
              </p>
            )}
            {!update && (
              <p className="mt-1 text-[11px] text-muted-foreground">Consultando o GitHub…</p>
            )}
          </div>

          {update?.hasUpdate && (
            <div className="flex flex-wrap gap-1.5">
              {update.apkUrl &&
                (isApkUpdateSupported() ? (
                  <Button
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => void startApkUpdate(update)}
                    disabled={apkUpdate.phase === "downloading" || apkUpdate.phase === "installing"}
                  >
                    <Download className="h-3.5 w-3.5" />
                    {apkUpdate.phase === "downloading"
                      ? `Baixando ${apkUpdate.percent}%`
                      : apkUpdate.phase === "installing"
                        ? "Instalador aberto"
                        : "Atualizar app"}
                  </Button>
                ) : (
                  <a href={update.apkUrl} target="_blank" rel="noopener noreferrer">
                    <Button size="sm" className="h-8 text-xs">
                      <Download className="h-3.5 w-3.5" /> Baixar APK
                    </Button>
                  </a>
                ))}
              {update.releaseUrl && (
                <a href={update.releaseUrl} target="_blank" rel="noopener noreferrer">
                  <Button variant="outline" size="sm" className="h-8 text-xs">
                    <Github className="h-3.5 w-3.5" /> Ver release
                  </Button>
                </a>
              )}
            </div>
          )}

          {update?.hasUpdate === false && (
            <p className="flex items-center gap-1.5 text-[11px] font-medium text-success">
              <CheckCircle2 className="h-3.5 w-3.5" /> App atualizado.
            </p>
          )}

          <div className="mt-auto grid grid-cols-2 gap-1.5">
            <a
              href={PAGES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Site <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              GitHub <Github className="h-3 w-3" />
            </a>
          </div>

          <p className="text-[10px] leading-relaxed text-muted-foreground">
            No celular, a nova versão é baixada e instalada pelo próprio app: toque em Atualizar app,
            acompanhe o progresso e confirme na janela do Android (na primeira vez o sistema pede para
            permitir instalar apps desta fonte). Os dados locais são preservados. A carteira acompanha
            a conta na nuvem: entre com o mesmo e-mail no computador e no celular para ver tudo igual.
          </p>
        </Card>
      </div>

      <Card className={cn("p-4 text-[11px] leading-relaxed text-muted-foreground")}>
        <strong className="text-foreground">Gestão {APP_VERSION}</strong> — painel de clientes, mensalidades e
        relatórios, com navegação em sidebar, busca global, relatórios em PDF, importação/exportação Excel,
        sincronização com planilha do OneDrive e persistência local. Sempre gere um backup antes de trocar de
        navegador ou limpar os dados do site.
      </Card>
    </div>
  );
}

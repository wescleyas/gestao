import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  Boxes,
  ChartNoAxesCombined,
  ChevronRight,
  Cloud,
  CloudUpload,
  Command as CommandIcon,
  Download,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Moon,
  MoreVertical,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Sun,
  Users,
  Wallet,
  X,
} from "lucide-react";
import {
  Avatar,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  TooltipProvider,
} from "@/components/ui";
import { ApkUpdateDialog } from "@/components/ApkUpdateDialog";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { RemindersSheet } from "@/components/layout/RemindersSheet";
import { toast } from "sonner";
import { useDatabase } from "@/lib/store";
import { useSession, signOut } from "@/lib/auth";
import { syncNow as cloudSyncNow, useCloudStatus, useCloudSync } from "@/lib/cloudSync";
import { syncNow as oneDriveSyncNow, useOneDrive } from "@/lib/onedrive";
import { CLIENT_TABS, dailyDue } from "@/lib/derive";
import { cn } from "@/lib/utils";
import { formatDateTime, currentMonth } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import { isInstalledApp, openDownload, useUpdateNotice } from "@/lib/updates";
import { startApkUpdate } from "@/lib/apkUpdate";
import { takePendingScroll } from "@/lib/origin";

const NAV = [
  { to: "/inicio", label: "Início", icon: LayoutDashboard, hint: "Resumo do mês" },
  { to: "/clientes", label: "Cadastro", icon: Users, hint: "Carteira de clientes" },
  { to: "/pagamentos", label: "Pagamentos", icon: Wallet, hint: "Mensalidades" },
  { to: "/relatorios", label: "Relatórios", icon: ChartNoAxesCombined, hint: "Receita e atrasos" },
  { to: "/pesquisa", label: "Pesquisa", icon: Search, hint: "Buscar em tudo" },
];

const SYSTEM = [
  { to: "/catalogo", label: "Catálogo", icon: Boxes },
  { to: "/backup", label: "Nuvem", icon: CloudUpload },
  { to: "/ajustes", label: "Ajustes", icon: Settings },
];

export function AppShell() {
  const db = useDatabase();
  const session = useSession();
  const cloud = useCloudStatus();
  const oneDrive = useOneDrive();
  useCloudSync(session);
  const nav = useNavigate();
  const loc = useLocation();
  const { dark, toggle } = useTheme();
  const update = useUpdateNotice();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const linkedSheet = !!oneDrive.config.file;

  /** Ação única do menu: planilha vinculada tem prioridade sobre a conta. */
  async function quickSync() {
    if (syncing) return;
    if (!linkedSheet && !session?.cloud) {
      nav("/backup");
      return;
    }
    setSyncing(true);
    try {
      if (linkedSheet) {
        await oneDriveSyncNow();
        toast.success("Planilha sincronizada com o OneDrive.");
      } else {
        await cloudSyncNow();
        toast.success("Carteira sincronizada com a conta.");
      }
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "Não foi possível sincronizar agora.");
    } finally {
      setSyncing(false);
    }
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /** Restaura a rolagem ao voltar de Pagamentos para o painel de origem. */
  useEffect(() => {
    const target = takePendingScroll();
    if (target == null) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => window.scrollTo({ top: target, left: 0, behavior: "auto" }));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [loc.pathname, loc.search]);

  /** No app instalado baixa e abre o instalador dentro do próprio app; no navegador abre o download. */
  function installUpdate() {
    const info = update.info;
    const url = info?.apkUrl ?? info?.releaseUrl;
    if (!url) {
      toast.error("O release novo ainda não tem APK anexado.");
      return;
    }
    if (isInstalledApp() && info?.apkUrl) {
      void startApkUpdate(info);
      update.dismiss();
      return;
    }
    openDownload(url);
    toast.success("Baixando a nova versão", {
      description: "Quando terminar, abra o arquivo e instale por cima. Seus dados continuam iguais.",
    });
    update.dismiss();
  }

  useEffect(() => setMobileMenu(false), [loc.pathname]);

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const tab of CLIENT_TABS) map[tab] = db.clients.filter((c) => c.tab === tab).length;
    return map;
  }, [db.clients]);

  const due = useMemo(() => {
    const month = currentMonth();
    const payments = db.payments.filter((p) => p.month === `${month}-01`);
    return dailyDue(db.clients, payments);
  }, [db.clients, db.payments]);

  const dueCount = due.today.length + due.tomorrow.length;
  const cloudInfo = cloudState(cloud);
  const tab = new URLSearchParams(loc.search).get("tab") ?? "Clientes";
  const savedLabel = db.settings.lastSavedAt
    ? `Salvo ${new Date(db.settings.lastSavedAt).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      })}`
    : "Base local";

  return (
    <TooltipProvider>
      <div className="flex min-h-dvh bg-background app-bg">
        {/* Sidebar — desktop */}
        <aside className="sticky top-0 hidden h-dvh w-[16.5rem] shrink-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:flex">
          <div className="grain relative flex items-center gap-2.5 px-5 pb-4 pt-6">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent text-accent-foreground shadow-sm">
              <span className="font-display text-lg font-extrabold">G</span>
            </span>
            <div className="min-w-0">
              <p className="font-display text-lg font-bold leading-none tracking-tight">Gestão</p>
              <p className="mt-1 text-[10px] font-medium uppercase tracking-[0.18em] text-sidebar-muted">
                Client control
              </p>
            </div>
          </div>

          <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-4 pt-2">
            <div>
              <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-sidebar-muted/80">
                Painel
              </p>
              <div className="space-y-0.5">
                {NAV.slice(0, 1).map((item) => (
                  <SidebarLink key={item.to} {...item} />
                ))}
              </div>
            </div>

            <div>
              <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-sidebar-muted/80">
                Gestão
              </p>
              <div className="space-y-0.5">
                {NAV.slice(1).map((item) => (
                  <SidebarLink key={item.to} {...item} />
                ))}
              </div>
            </div>

            <div>
              <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-sidebar-muted/80">
                Carteiras
              </p>
              <div className="space-y-0.5">
                {CLIENT_TABS.map((wallet) => {
                  const active = (loc.pathname === "/clientes" || loc.pathname === "/pagamentos") && tab === wallet;
                  return (
                    <Link
                      key={wallet}
                      to={`${loc.pathname === "/pagamentos" ? "/pagamentos" : "/clientes"}?tab=${encodeURIComponent(wallet)}`}
                      className={cn(
                        "flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] transition-colors",
                        active
                          ? "bg-sidebar-active font-semibold text-sidebar-foreground"
                          : "text-sidebar-muted hover:bg-white/5 hover:text-sidebar-foreground",
                      )}
                    >
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          wallet === "Clientes" ? "bg-emerald-400" : "bg-sky-400",
                        )}
                      />
                      <span className="flex-1 truncate">{wallet}</span>
                      <span className="text-[10px] tabular-nums text-sidebar-muted">{counts[wallet] ?? 0}</span>
                    </Link>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-sidebar-muted/80">
                Sistema
              </p>
              <div className="space-y-0.5">
                {SYSTEM.map((item) => (
                  <SidebarLink key={item.to} {...item} />
                ))}
              </div>
            </div>
          </nav>

          <div className="border-t border-sidebar-border/70 p-3">
            <div className="flex items-center gap-2.5 rounded-xl bg-white/5 px-2.5 py-2">
              <Avatar name={session?.name ?? "Gestão"} className="border-white/15 bg-white/10 text-sidebar-foreground" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold">{session?.name ?? "Sessão local"}</p>
                <p className="truncate text-[10px] text-sidebar-muted">{session?.email ?? "sem conta"}</p>
              </div>
              <button
                onClick={() => {
                  signOut();
                  nav("/login");
                }}
                className="grid h-7 w-7 place-items-center rounded-md text-sidebar-muted transition-colors hover:bg-white/10 hover:text-sidebar-foreground"
                aria-label="Sair"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-2 flex items-center justify-between px-1 text-[10px] text-sidebar-muted">
              <span>{savedLabel}</span>
              <span className="flex items-center gap-1">
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    !session?.cloud
                      ? "bg-emerald-400"
                      : cloud.phase === "error"
                        ? "bg-rose-400"
                        : cloud.pending || cloud.phase === "syncing"
                          ? "bg-amber-400"
                          : "bg-emerald-400",
                  )}
                />{" "}
                {session?.cloud ? "nuvem" : "local"}
              </span>
            </div>
          </div>
        </aside>

        {/* Main column */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="app-topbar sticky top-0 z-30 flex items-center gap-2 border-b border-border/70 bg-background/85 px-3 backdrop-blur-xl sm:px-5">
            <button
              onClick={() => setMobileMenu(true)}
              className="grid h-9 w-9 place-items-center rounded-lg text-muted-foreground lg:hidden"
              aria-label="Abrir menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link to="/inicio" className="flex items-center gap-2 lg:hidden">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground">
                <span className="font-display text-sm font-extrabold">G</span>
              </span>
              <span className="font-display text-base font-bold">Gestão</span>
            </Link>

            <button
              onClick={() => setPaletteOpen(true)}
              className="ml-auto flex h-9 min-w-0 flex-1 max-w-md items-center gap-2 rounded-lg border border-border bg-surface/80 px-2.5 text-left text-xs text-muted-foreground shadow-sm transition-colors hover:border-primary/30 hover:text-foreground sm:h-10 sm:px-3 sm:text-sm lg:ml-0"
            >
              <Search className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">Buscar cliente, ação ou relatório…</span>
              <kbd className="hidden items-center gap-0.5 rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground sm:flex">
                <CommandIcon className="h-2.5 w-2.5" />K
              </kbd>
            </button>

            <div className="ml-auto flex items-center gap-1.5">
              <Link to="/clientes?novo=1" className="hidden sm:block">
                <Button size="sm" className="h-9 gap-1.5">
                  <Plus className="h-4 w-4" />
                  Novo cliente
                </Button>
              </Link>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    className="relative grid h-9 w-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground data-[state=open]:bg-muted data-[state=open]:text-foreground"
                    aria-label={update.available ? "Ações rápidas · atualização disponível" : "Ações rápidas"}
                  >
                    <MoreVertical className="h-[18px] w-[18px]" />
                    {update.available && (
                      <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-background" />
                    )}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  {session?.cloud && (
                    <>
                      <DropdownMenuItem onSelect={() => nav("/backup")}>
                        <span
                          className={cn(
                            "relative grid h-6 w-6 place-items-center rounded-md ring-1 ring-inset",
                            cloudInfo.tone,
                          )}
                        >
                          <Cloud className="h-3.5 w-3.5" />
                          <span
                            className={cn(
                              "absolute -bottom-0.5 -right-0.5 h-1.5 w-1.5 rounded-full ring-2 ring-surface",
                              cloudInfo.dot,
                            )}
                          />
                        </span>
                        <span className="flex-1">Conta na nuvem</span>
                        <span className="text-[10px] font-normal text-muted-foreground">{cloudInfo.label}</span>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                    </>
                  )}
                  {update.info?.hasUpdate && (
                    <>
                      <DropdownMenuItem onSelect={installUpdate}>
                        <span className="grid h-6 w-6 place-items-center rounded-md bg-primary/10 text-primary">
                          <Download className="h-3.5 w-3.5" />
                        </span>
                        <span className="flex-1">Atualizar app</span>
                        <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                          {update.info.latest}
                        </span>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                    </>
                  )}
                  <DropdownMenuItem onSelect={() => void quickSync()} disabled={syncing}>
                    {syncing ? (
                      <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    ) : (
                      <RefreshCw className="h-4 w-4 text-muted-foreground" />
                    )}
                    <span className="flex-1">{syncing ? "Sincronizando…" : "Sincronizar agora"}</span>
                    <span className="text-[10px] font-normal text-muted-foreground">
                      {linkedSheet ? "OneDrive" : session?.cloud ? "conta" : "local"}
                    </span>
                  </DropdownMenuItem>

                  <DropdownMenuSeparator />

                  <DropdownMenuItem onSelect={() => setRemindersOpen(true)}>
                    <Bell className="h-4 w-4 text-muted-foreground" />
                    <span className="flex-1">Lembretes</span>
                    {dueCount > 0 && (
                      <span className="grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[9px] font-bold text-white">
                        {dueCount}
                      </span>
                    )}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => toggle()}>
                    {dark ? (
                      <Sun className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <Moon className="h-4 w-4 text-muted-foreground" />
                    )}
                    <span className="flex-1">{dark ? "Tema claro" : "Tema escuro"}</span>
                  </DropdownMenuItem>

                  <DropdownMenuSeparator />

                  <DropdownMenuItem onSelect={() => nav("/ajustes")}>
                    <Settings className="h-4 w-4 text-muted-foreground" />
                    <span className="flex-1">Ajustes</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Link to="/pesquisa" className="hidden" aria-hidden>
                <Search />
              </Link>
            </div>
          </header>

          <main className="mx-auto w-full max-w-[100rem] flex-1 px-3 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] pt-4 sm:px-5 sm:pt-6 lg:pb-8">
            <Outlet />
          </main>
        </div>

        {/* Bottom nav — mobile */}
        <nav
          data-bottom-nav
          className="fixed inset-x-0 bottom-0 z-40 border-t border-border/70 bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
          aria-label="Navegação principal"
        >
          <div className="grid grid-cols-5">
            {NAV.map((item) => {
              const active = loc.pathname === item.to || (item.to === "/clientes" && loc.pathname.startsWith("/clientes"));
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    "relative flex flex-col items-center gap-1 py-2 text-[10px] font-medium transition-colors",
                    active ? "text-primary" : "text-muted-foreground",
                  )}
                >
                  {active && <span className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-primary" />}
                  <span
                    className={cn(
                      "grid h-8 w-12 place-items-center rounded-full transition-colors",
                      active ? "bg-primary/10" : "",
                    )}
                  >
                    <item.icon className="h-[19px] w-[19px]" />
                  </span>
                  {item.label}
                </Link>
              );
            })}
          </div>
        </nav>

        {/* Progresso e instalação da atualização (somente no app instalado) */}
        <ApkUpdateDialog />

        {/* Aviso discreto de nova versão (somente no app instalado) */}
        {update.visible && update.info && (
          <div
            role="status"
            aria-live="polite"
            className="fixed inset-x-3 bottom-[calc(4.6rem+env(safe-area-inset-bottom))] z-40 animate-in fade-in-0 slide-in-from-bottom-2 duration-300 sm:inset-x-auto sm:right-4 sm:w-[22rem] lg:bottom-4"
          >
            <div className="flex items-center gap-2.5 rounded-xl border border-primary/25 bg-surface/95 p-2.5 shadow-soft backdrop-blur-xl">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <Sparkles className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-semibold leading-tight">
                  Nova versão {update.info.latest}
                </p>
                <p className="truncate text-[10.5px] leading-snug text-muted-foreground">
                  Baixa e instala pelo app
                </p>
              </div>
              <Button size="sm" className="h-8 shrink-0 gap-1 px-2.5 text-[11px]" onClick={installUpdate}>
                <Download className="h-3.5 w-3.5" /> Atualizar
              </Button>
              <button
                onClick={update.dismiss}
                aria-label="Dispensar aviso de atualização"
                className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Mobile drawer */}
        <Dialog open={mobileMenu} onOpenChange={setMobileMenu}>
          <DialogContent
            showClose={false}
            className="left-0 top-0 h-dvh max-h-dvh w-[17rem] max-w-[85vw] translate-x-0 translate-y-0 gap-0 rounded-none border-0 bg-sidebar p-0 text-sidebar-foreground data-[state=closed]:slide-out-to-left"
          >
            <DialogTitle className="sr-only">Menu</DialogTitle>
            <div className="flex items-center justify-between px-4 pb-2 pt-[calc(1rem+env(safe-area-inset-top))]">
              <span className="font-display text-lg font-bold">Gestão</span>
              <button
                onClick={() => setMobileMenu(false)}
                className="grid h-8 w-8 place-items-center rounded-lg text-sidebar-muted hover:bg-white/10"
                aria-label="Fechar menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1 overflow-y-auto px-3 pb-6">
              {[...NAV, ...SYSTEM].map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm",
                      isActive
                        ? "bg-sidebar-active font-semibold text-sidebar-foreground"
                        : "text-sidebar-muted hover:bg-white/5",
                    )
                  }
                >
                  <item.icon className="h-4 w-4" />
                  {item.label}
                </NavLink>
              ))}
              <div className="mt-3 border-t border-sidebar-border/60 px-3 pt-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-sidebar-muted">Carteiras</p>
                {CLIENT_TABS.map((wallet) => (
                  <Link
                    key={wallet}
                    to={`/clientes?tab=${encodeURIComponent(wallet)}`}
                    className="mt-1 flex items-center gap-2 rounded-lg px-2 py-2 text-sm text-sidebar-muted hover:bg-white/5"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                    {wallet}
                    <Badge tone="neutral" className="ml-auto bg-white/10 text-sidebar-foreground ring-white/10">
                      {counts[wallet] ?? 0}
                    </Badge>
                  </Link>
                ))}
                <div className="mt-4 flex items-center gap-2 text-[10px] text-sidebar-muted">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  {savedLabel} · {formatDateTime(db.settings.lastSavedAt)}
                </div>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
        <RemindersSheet open={remindersOpen} onOpenChange={setRemindersOpen} due={due} />
      </div>
    </TooltipProvider>
  );
}

function SidebarLink({
  to,
  label,
  icon: Icon,
  hint,
}: {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  hint?: string;
}) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn(
          "group flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition-colors",
          isActive
            ? "bg-sidebar-active font-semibold text-sidebar-foreground shadow-sm"
            : "text-sidebar-muted hover:bg-white/5 hover:text-sidebar-foreground",
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon className={cn("h-4 w-4 shrink-0", isActive ? "text-accent" : "")} />
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {hint && (
            <span className="hidden truncate text-[9px] text-sidebar-muted/70 xl:block">{hint}</span>
          )}
          <ChevronRight
            className={cn(
              "h-3 w-3 shrink-0 opacity-0 transition-opacity",
              isActive ? "opacity-60" : "group-hover:opacity-40",
            )}
          />
        </>
      )}
    </NavLink>
  );
}

function cloudState(status: ReturnType<typeof useCloudStatus>) {
  if (status.phase === "error") {
    return {
      label: "sem conexão",
      tone: "bg-danger/10 text-danger ring-danger/20",
      dot: "bg-danger",
    };
  }
  if (status.pending || status.phase === "syncing") {
    return {
      label: "sincronizando",
      tone: "bg-warning/10 text-warning ring-warning/25",
      dot: "bg-warning",
    };
  }
  return {
    label: "em dia",
    tone: "bg-success/10 text-success ring-success/20",
    dot: "bg-success",
  };
}

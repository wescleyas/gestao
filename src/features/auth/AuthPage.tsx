import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, BarChart3, CheckCircle2, Cloud, MonitorSmartphone, ShieldCheck, Sparkles, Users, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button, Input, Label } from "@/components/ui";
import { authMode, demoCredentials, setAuthMode, signIn, signInDemo, signUp, type AuthMode } from "@/lib/auth";
import { cloudDiagnose } from "@/lib/cloud";
import { APP_VERSION } from "@/lib/appUpdate";
import { cn } from "@/lib/utils";
import { useTheme } from "@/lib/theme";

export function AuthPage() {
  const nav = useNavigate();
  const location = useLocation();
  const { dark } = useTheme();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [scope, setScope] = useState<AuthMode>(() => authMode());
  const [name, setName] = useState("");
  const [email, setEmail] = useState(scope === "cloud" ? "" : demoCredentials.email);
  const [password, setPassword] = useState(scope === "cloud" ? "" : demoCredentials.password);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [diag, setDiag] = useState("");
  const [diagOk, setDiagOk] = useState(false);
  const [checking, setChecking] = useState(false);

  const target = (location.state as { from?: string } | null)?.from ?? "/inicio";
  const cloud = scope === "cloud";

  function switchScope(next: AuthMode) {
    setScope(next);
    setAuthMode(next);
    setError("");
    setNotice("");
    if (next === "local") {
      setEmail(demoCredentials.email);
      setPassword(demoCredentials.password);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = mode === "in" ? await signIn(email, password) : await signUp(name, email, password);
      if (result.error) {
        setError(result.error);
        return;
      }
      if (result.notice) {
        setNotice(result.notice);
        return;
      }
      toast.success(mode === "in" ? "Bem-vindo de volta." : "Conta criada.");
      nav(target, { replace: true });
    } finally {
      setBusy(false);
    }
  }

  async function demo() {
    setBusy(true);
    await signInDemo();
    setBusy(false);
    toast.success("Você entrou na demonstração.");
    nav("/inicio", { replace: true });
  }

  async function diagnose() {
    setChecking(true);
    setDiag("");
    try {
      const result = await cloudDiagnose();
      setDiagOk(result.ok);
      setDiag(result.ok ? `conexão ok · ${result.ms} ms` : `${result.host}: ${result.detail}`);
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className={cn("grid min-h-dvh lg:grid-cols-[1.05fr_1fr]", dark && "dark")}>
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-brand p-10 text-white lg:flex">
        <div className="absolute inset-0 bg-[radial-gradient(600px_300px_at_85%_10%,rgba(255,255,255,0.16),transparent),radial-gradient(500px_260px_at_10%_100%,rgba(255,255,255,0.1),transparent)]" />
        <div className="relative z-10 flex items-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/15 ring-1 ring-inset ring-white/25 backdrop-blur">
            <span className="font-display text-xl font-extrabold">G</span>
          </span>
          <div>
            <p className="font-display text-xl font-bold leading-none">Gestão</p>
            <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/60">
              Client control
            </p>
          </div>
        </div>

        <div className="relative z-10 max-w-lg">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-[11px] font-semibold ring-1 ring-inset ring-white/20">
            <Sparkles className="h-3.5 w-3.5 text-amber-200" /> Versão 2.0 · mais rápida e precisa
          </span>
          <h1 className="mt-5 font-display text-4xl font-extrabold leading-[1.1] tracking-tight">
            Toda a sua carteira,
            <br />
            <span className="text-amber-200">mensalidades e CAIXA</span>
            <br />
            em um só lugar.
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-white/70">
            Cadastro completo, controle de vencimentos, histórico de pagamentos por conta e relatórios
            prontos para decidir. Sem planilha quebrada, sem retrabalho.
          </p>

          <ul className="mt-8 grid gap-3 sm:grid-cols-2">
            {[
              [Users, "Carteiras separadas", "Clientes e Victor 2"],
              [Wallet, "Pagamentos por conta", "Mercado Pago e PicPay"],
              [BarChart3, "Relatórios reais", "Receita, atrasos e períodos"],
              [ShieldCheck, "Backup local", "Excel e JSON em um clique"],
            ].map(([Icon, title, detail]) => {
              const IconComponent = Icon as React.ComponentType<{ className?: string }>;
              return (
                <li
                  key={String(title)}
                  className="flex items-start gap-2.5 rounded-xl bg-white/8 p-3 ring-1 ring-inset ring-white/12 backdrop-blur-sm"
                >
                  <IconComponent className="mt-0.5 h-4 w-4 shrink-0 text-amber-200" />
                  <span>
                    <span className="block text-xs font-semibold">{title as string}</span>
                    <span className="mt-0.5 block text-[11px] text-white/60">{detail as string}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="relative z-10 flex items-center gap-4 text-[11px] text-white/55">
          <span>{new Date().getFullYear()} © Gestão</span>
          <span className="h-1 w-1 rounded-full bg-white/30" />
          <span>Conta na nuvem · dados iguais em todo dispositivo · v{APP_VERSION}</span>
        </div>
      </aside>

      <main className="flex items-center justify-center bg-background px-4 py-10 app-bg">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary text-primary-foreground">
              <span className="font-display text-lg font-extrabold">G</span>
            </span>
            <div>
              <p className="font-display text-lg font-bold leading-none">Gestão</p>
              <p className="mt-0.5 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                Client control
              </p>
            </div>
          </div>

          <h2 className="font-display text-2xl font-bold">
            {mode === "in" ? "Entrar na sua conta" : "Criar conta"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {cloud
              ? mode === "in"
                ? "Sua carteira vem da conta e aparece igual em qualquer dispositivo."
                : "A conta começa vazia e sincroniza a carteira em tempo real."
              : mode === "in"
                ? "Acesse a carteira salva somente neste navegador."
                : "Conta local, guardada apenas neste navegador. Começa vazia."}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl border bg-surface p-1 shadow-sm">
            <button
              type="button"
              onClick={() => switchScope("cloud")}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors",
                cloud ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Cloud className="h-3.5 w-3.5" /> Conta na nuvem
            </button>
            <button
              type="button"
              onClick={() => switchScope("local")}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors",
                !cloud ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <MonitorSmartphone className="h-3.5 w-3.5" /> Este dispositivo
            </button>
          </div>

          <form onSubmit={submit} className="mt-5 space-y-4">
            {mode === "up" && (
              <div className="space-y-1.5">
                <Label htmlFor="name">Nome</Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Como devemos chamar você"
                  autoComplete="name"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                placeholder="voce@exemplo.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Senha</Label>
              <Input
                id="password"
                type="password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={mode === "in" ? "current-password" : "new-password"}
                placeholder="••••••••"
              />
            </div>

            {error && (
              <div className="space-y-1.5">
                <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-xs font-medium text-danger">
                  {error}
                </p>
                {cloud && (
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void diagnose()}
                      disabled={checking}
                      className="text-[10px] font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                    >
                      {checking ? "Testando conexão…" : "Testar conexão com a nuvem"}
                    </button>
                    {diag && (
                      <span className={cn("text-right text-[10px]", diagOk ? "text-success" : "text-danger")}>
                        {diag}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
            {notice && (
              <p role="status" className="rounded-lg bg-primary/10 px-3 py-2 text-xs font-medium text-primary">
                {notice}
              </p>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? "Aguarde…" : mode === "in" ? "Entrar" : "Criar conta e entrar"}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          <div className="mt-3 flex items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setMode(mode === "in" ? "up" : "in");
                setError("");
                setNotice("");
              }}
              className="font-medium text-primary hover:underline"
            >
              {mode === "in" ? "Não tem conta? Criar uma" : "Já tem conta? Entrar"}
            </button>
            {mode === "in" && !cloud && (
              <Link to="/recuperar-senha" className="text-muted-foreground hover:text-foreground">
                Esqueci a senha
              </Link>
            )}
            {mode === "in" && cloud && (
              <span className="text-right text-[10px] leading-tight text-muted-foreground">
                Esqueceu a senha? Redefina em Ajustes
                <br /> depois de entrar em outro dispositivo.
              </span>
            )}
          </div>

          <div className="my-6 flex items-center gap-3 text-[10px] uppercase tracking-wider text-muted-foreground">
            <span className="h-px flex-1 bg-border" />ou<span className="h-px flex-1 bg-border" />
          </div>

          <Button variant="outline" size="lg" className="w-full" onClick={demo} disabled={busy}>
            <CheckCircle2 className="h-4 w-4 text-primary" />
            Explorar com dados de demonstração
          </Button>
          <p className="mt-2 text-center text-[11px] text-muted-foreground">
            {cloud
              ? "A demonstração abre uma carteira local, só neste navegador."
              : `Conta demo: ${demoCredentials.email} · ${demoCredentials.password}`}
          </p>
        </div>
      </main>
    </div>
  );
}

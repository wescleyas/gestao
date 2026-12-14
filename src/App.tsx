import { lazy, Suspense, useEffect, useState } from "react";
import { HashRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Toaster } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { authMode, restoreCloudSession, useSession } from "@/lib/auth";
import { AuthPage } from "@/features/auth/AuthPage";
import { ResetPasswordPage } from "@/features/auth/ResetPasswordPage";

const HomePage = lazy(() => import("@/features/home/HomePage").then((m) => ({ default: m.HomePage })));
const ClientsPage = lazy(() =>
  import("@/features/clients/ClientsPage").then((m) => ({ default: m.ClientsPage })),
);
const PaymentsPage = lazy(() =>
  import("@/features/payments/PaymentsPage").then((m) => ({ default: m.PaymentsPage })),
);
const ReportsPage = lazy(() =>
  import("@/features/reports/ReportsPage").then((m) => ({ default: m.ReportsPage })),
);
const SearchPage = lazy(() =>
  import("@/features/search/SearchPage").then((m) => ({ default: m.SearchPage })),
);
const CatalogPage = lazy(() =>
  import("@/features/catalog/CatalogPage").then((m) => ({ default: m.CatalogPage })),
);
const BackupPage = lazy(() =>
  import("@/features/sync/BackupPage").then((m) => ({ default: m.BackupPage })),
);
const SettingsPage = lazy(() =>
  import("@/features/settings/SettingsPage").then((m) => ({ default: m.SettingsPage })),
);

function Protected() {
  const session = useSession();
  const location = useLocation();
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <AppShell />;
}

function RouteFallback() {
  return (
    <div className="space-y-3" aria-busy aria-label="Carregando página">
      <div className="h-6 w-40 animate-pulse rounded-md bg-muted" />
      <div className="h-4 w-64 animate-pulse rounded bg-muted/70" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="h-24 animate-pulse rounded-xl border bg-surface" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-xl border bg-surface" />
    </div>
  );
}

/**
 * O retorno do OAuth do OneDrive chega na URL de verdade (?code=…), fora do
 * hash usado pelo roteador. Sem tratar aqui, o painel nunca veria o código.
 */
function useOneDriveRedirect(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const params = new URLSearchParams(window.location.search);
    if (!params.get("code") && !params.get("error")) return;
    void import("@/lib/onedrive").then(({ completeOneDriveAuth }) =>
      completeOneDriveAuth(params).then(() => {
        window.history.replaceState(null, "", window.location.pathname);
        // Sempre volta para a tela da planilha: em caso de erro, o painel mostra
        // o motivo exato (o código AADSTS) em vez de jogar o usuário no login.
        window.location.hash = "#/backup";
      }),
    );
  }, [ready]);
}

export function App() {
  const [ready, setReady] = useState(() => authMode() !== "cloud");

  useEffect(() => {
    if (ready) return;
    void restoreCloudSession().finally(() => setReady(true));
  }, [ready]);

  useOneDriveRedirect(ready);

  if (!ready) return <RouteFallback />;

  return (
    <HashRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/login" element={<AuthPage />} />
          <Route path="/recuperar-senha" element={<ResetPasswordPage />} />
          <Route element={<Protected />}>
            <Route path="/" element={<Navigate to="/inicio" replace />} />
            <Route path="/inicio" element={<HomePage />} />
            <Route path="/clientes" element={<ClientsPage />} />
            <Route path="/pagamentos" element={<PaymentsPage />} />
            <Route path="/relatorios" element={<ReportsPage />} />
            <Route path="/pesquisa" element={<SearchPage />} />
            <Route path="/catalogo" element={<CatalogPage />} />
            <Route path="/backup" element={<BackupPage />} />
            <Route path="/ajustes" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/inicio" replace />} />
        </Routes>
      </Suspense>
      <Toaster
        position="bottom-right"
        duration={2200}
        toastOptions={{ className: "text-sm" }}
        theme="system"
        data-toaster
      />
    </HashRouter>
  );
}

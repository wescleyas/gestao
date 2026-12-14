import { useSyncExternalStore } from "react";
import { applyImport, exportWorkbook, parseWorkbook } from "./excel";
import { getDatabase, markPulled, replaceDatabase, subscribeDatabase, updateSettings } from "./store";

/**
 * Sincronização com uma planilha do OneDrive via Microsoft Graph.
 *
 * O app roda 100% no navegador: o fluxo OAuth usa PKCE público (sem segredo),
 * e o token fica apenas neste dispositivo. Para funcionar, é preciso registrar
 * um aplicativo no Microsoft Entra ID com a URI de redirecionamento abaixo e
 * a permissão delegada Files.ReadWrite. O ID do aplicativo é informado na tela
 * de Backup e salvo localmente.
 */

const CONFIG_KEY = "gestao:onedrive:config";
const TOKEN_KEY = "gestao:onedrive:token";
const PKCE_KEY = "gestao:onedrive:pkce";

const AUTHORITY = "https://login.microsoftonline.com/common/oauth2/v2.0";
const GRAPH = "https://graph.microsoft.com/v1.0";
const SCOPES = "Files.ReadWrite offline_access";
const POLL_MS = 45_000;
const PUSH_DELAY = 1_500;

export const ONEDRIVE_REDIRECT_URI =
  typeof window === "undefined"
    ? ""
    : new URL(import.meta.env.BASE_URL, window.location.href).href;

export type OneDriveFile = {
  id: string;
  name: string;
  webUrl: string | null;
  size: number | null;
  remoteModifiedAt: string | null;
};

type Config = {
  clientId: string;
  file: OneDriveFile | null;
  autoSync: boolean;
  knownRemoteModifiedAt: string | null;
  lastSyncAt: string | null;
  lastDirection: "pull" | "push" | "link" | null;
};

type Tokens = {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
  account: string | null;
};

export type OneDriveState = {
  config: Config;
  connected: boolean;
  busy: boolean;
  dirty: boolean;
  phase: "unlinked" | "ready" | "syncing" | "error";
  message: string | null;
};

const emptyConfig: Config = {
  clientId: "",
  file: null,
  autoSync: true,
  knownRemoteModifiedAt: null,
  lastSyncAt: null,
  lastDirection: null,
};

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* sem persistência disponível */
  }
}

function loadConfig(): Config {
  const stored = readJson<Partial<Config>>(CONFIG_KEY);
  if (!stored) return { ...emptyConfig };
  return {
    ...emptyConfig,
    ...stored,
    file: stored.file ?? null,
  };
}

function loadTokens(): Tokens | null {
  const tokens = readJson<Tokens>(TOKEN_KEY);
  if (!tokens?.accessToken) return null;
  return tokens;
}

function saveTokens(tokens: Tokens | null) {
  if (!tokens) {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignora */
    }
    return;
  }
  writeJson(TOKEN_KEY, tokens);
}

let config: Config = loadConfig();
let connected = !!loadTokens();
let busy = false;
let dirty = false;
let phase: OneDriveState["phase"] = config.file && connected ? "ready" : "unlinked";
let message: string | null = null;
let applyingRemote = false;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;

const listeners = new Set<() => void>();
let snapshot: OneDriveState = buildSnapshot();

function buildSnapshot(): OneDriveState {
  return { config, connected, busy, dirty, phase, message };
}

function emit() {
  snapshot = buildSnapshot();
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useOneDrive(): OneDriveState {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}

function persistConfig() {
  writeJson(CONFIG_KEY, config);
}

function setPhase(next: OneDriveState["phase"], detail: string | null = null) {
  phase = next;
  message = detail;
  emit();
}

function fail(error: unknown) {
  const text = error instanceof Error ? error.message : "Falha inesperada na sincronização.";
  setPhase("error", text);
  throw error instanceof Error ? error : new Error(text);
}

/* ------------------------------------------------------------------ OAuth */

function base64Url(bytes: Uint8Array) {
  let binary = "";
  bytes.forEach((byte) => (binary += String.fromCharCode(byte)));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function pkce() {
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(48)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: base64Url(new Uint8Array(digest)) };
}

export function setOneDriveClientId(clientId: string) {
  config = { ...config, clientId: clientId.trim() };
  persistConfig();
  emit();
}

export async function startOneDriveAuth() {
  if (!config.clientId) throw new Error("Informe o ID do aplicativo (client ID) antes de conectar.");
  const { verifier, challenge } = await pkce();
  const state = base64Url(crypto.getRandomValues(new Uint8Array(12)));
  writeJson(PKCE_KEY, { verifier, state, createdAt: Date.now() });
  const params = new URLSearchParams({
    client_id: config.clientId,
    response_type: "code",
    redirect_uri: ONEDRIVE_REDIRECT_URI,
    response_mode: "query",
    scope: SCOPES,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  window.location.assign(`${AUTHORITY}/authorize?${params.toString()}`);
}

async function requestToken(body: Record<string, string>) {
  const response = await fetch(`${AUTHORITY}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: config.clientId, ...body }),
  });
  const payload = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  };
  if (!response.ok || !payload.access_token) {
    throw new Error(
      payload.error_description ??
        payload.error ??
        "Não foi possível autenticar no OneDrive. Confira o client ID e a URI de redirecionamento.",
    );
  }
  const tokens: Tokens = {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token ?? null,
    expiresAt: Date.now() + (payload.expires_in ?? 3600) * 1000,
    account: null,
  };
  saveTokens(tokens);
  connected = true;
  return tokens;
}

export async function completeOneDriveAuth(search: URLSearchParams) {
  const error = search.get("error");
  if (error) {
    setPhase("error", search.get("error_description") ?? "Autorização cancelada.");
    return false;
  }
  const code = search.get("code");
  const state = search.get("state");
  if (!code || !state) return false;
  const pending = readJson<{ verifier: string; state: string; createdAt: number }>(PKCE_KEY);
  if (!pending || pending.state !== state || Date.now() - pending.createdAt > 15 * 60_000) {
    setPhase("error", "A autorização expirou. Conecte novamente.");
    return false;
  }
  try {
    busy = true;
    setPhase("syncing", "Concluindo conexão com o OneDrive…");
    await requestToken({
      grant_type: "authorization_code",
      code,
      redirect_uri: ONEDRIVE_REDIRECT_URI,
      code_verifier: pending.verifier,
      scope: SCOPES,
    });
    try {
      localStorage.removeItem(PKCE_KEY);
    } catch {
      /* ignora */
    }
    phase = config.file ? "ready" : "unlinked";
    message = "OneDrive conectado. Escolha a planilha que será a base sincronizada.";
    emit();
    ensurePolling();
    return true;
  } catch (caught) {
    fail(caught);
    return false;
  } finally {
    busy = false;
    emit();
  }
}

async function accessToken(): Promise<string> {
  const tokens = loadTokens();
  if (tokens && Date.now() < tokens.expiresAt - 60_000) return tokens.accessToken;
  if (!tokens?.refreshToken) {
    connected = false;
    throw new Error("Sessão do OneDrive expirada. Clique em conectar novamente.");
  }
  const refreshed = await requestToken({
    grant_type: "refresh_token",
    refresh_token: tokens.refreshToken,
    scope: SCOPES,
  });
  return refreshed.accessToken;
}

async function graph(path: string, init: RequestInit = {}) {
  const token = await accessToken();
  const response = await fetch(`${GRAPH}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    if (response.status === 401) {
      connected = false;
      saveTokens(null);
      throw new Error("Sessão do OneDrive expirada. Conecte novamente.");
    }
    if (response.status === 403)
      throw new Error("O aplicativo não tem permissão Files.ReadWrite para este arquivo.");
    if (response.status === 404) throw new Error("Planilha não encontrada no OneDrive.");
    throw new Error(`OneDrive respondeu ${response.status}.`);
  }
  return response;
}

/* ------------------------------------------------------------ seleção */

type GraphDriveItem = {
  id: string;
  name: string;
  webUrl?: string;
  size?: number;
  lastModifiedDateTime?: string;
  file?: { mimeType?: string };
  folder?: unknown;
};

function toFile(item: GraphDriveItem): OneDriveFile {
  return {
    id: item.id,
    name: item.name,
    webUrl: item.webUrl ?? null,
    size: item.size ?? null,
    remoteModifiedAt: item.lastModifiedDateTime ?? null,
  };
}

export async function searchOneDriveWorkbooks(query: string): Promise<OneDriveFile[]> {
  const term = query.trim();
  const select = "$select=id,name,webUrl,size,lastModifiedDateTime,file,folder";
  const path = term
    ? `/me/drive/root/search(q='${encodeURIComponent(term.replace(/'/g, "''"))}')?${select}&$top=40`
    : `/me/drive/recent?${select}&$top=40`;
  const response = await graph(path);
  const payload = (await response.json()) as { value?: GraphDriveItem[] };
  return (payload.value ?? [])
    .filter(
      (item) =>
        !item.folder &&
        (item.name.toLowerCase().endsWith(".xlsx") || item.file?.mimeType?.includes("spreadsheet")),
    )
    .slice(0, 20)
    .map(toFile);
}

/**
 * Resolve um link compartilhado (1drv.ms, onedrive.live.com ou SharePoint)
 * para o item real do drive. Links compartilhados usam a shares API.
 */
export async function resolveOneDriveLink(url: string): Promise<OneDriveFile> {
  const trimmed = url.trim();
  if (!/^https:\/\/(1drv\.ms\/|onedrive\.live\.com\/|[^\s/]+\.sharepoint\.com\/)/i.test(trimmed)) {
    throw new Error("Cole um link compartilhado válido do OneDrive.");
  }
  const encoded = base64Url(new TextEncoder().encode(trimmed));
  const response = await graph(
    `/shares/u!${encoded}/driveItem?$select=id,name,webUrl,size,lastModifiedDateTime,file`,
  );
  const item = (await response.json()) as GraphDriveItem;
  if (!item?.id) throw new Error("O link não aponta para uma planilha acessível.");
  return toFile(item);
}

/* ------------------------------------------------------------ pull/push */

async function fetchRemoteFile(file: OneDriveFile) {
  const response = await graph(`/me/drive/items/${encodeURIComponent(file.id)}/content`, {
    redirect: "follow",
  });
  const buffer = await response.arrayBuffer();
  return parseWorkbook(buffer);
}

async function pull(reason: "link" | "pull" | "external") {
  if (!config.file) return;
  const file = config.file;
  const book = await fetchRemoteFile(file);
  const next = applyImport(getDatabase(), book, "replace", true);
  applyingRemote = true;
  try {
    replaceDatabase(next);
    markPulled(file.name);
    updateSettings({
      fileName: file.name,
      lastPullAt: new Date().toISOString(),
    });
    config = {
      ...config,
      knownRemoteModifiedAt: file.remoteModifiedAt,
      lastSyncAt: new Date().toISOString(),
      lastDirection: reason === "link" ? "link" : "pull",
    };
    dirty = false;
    persistConfig();
    phase = "ready";
    message =
      reason === "external"
        ? "Alterações da planilha aplicadas neste dispositivo."
        : "Planilha aplicada. O app está usando essa base.";
  } finally {
    applyingRemote = false;
  }
  emit();
}

async function push() {
  if (!config.file) return;
  if (pushTimer) {
    clearTimeout(pushTimer);
    pushTimer = null;
  }
  const file = config.file;
  const blob = exportWorkbook(getDatabase());
  if (blob.size > 4 * 1024 * 1024) {
    fail(new Error("A planilha passou de 4 MB. Gere um backup e reduza o histórico para continuar."));
  }
  busy = true;
  setPhase("syncing", "Enviando alterações para o OneDrive…");
  try {
    const response = await graph(`/me/drive/items/${encodeURIComponent(file.id)}/content`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
      body: blob,
    });
    const item = (await response.json().catch(() => null)) as GraphDriveItem | null;
    config = {
      ...config,
      file: item?.lastModifiedDateTime
        ? { ...file, remoteModifiedAt: item.lastModifiedDateTime }
        : file,
      knownRemoteModifiedAt: item?.lastModifiedDateTime ?? file.remoteModifiedAt,
      lastSyncAt: new Date().toISOString(),
      lastDirection: "push",
    };
    dirty = false;
    persistConfig();
    updateSettings({ fileName: file.name, lastPushAt: new Date().toISOString() });
    setPhase("ready", "Planilha do OneDrive atualizada.");
  } catch (caught) {
    busy = false;
    fail(caught);
  } finally {
    busy = false;
    emit();
  }
}

function schedulePush() {
  if (!config.file || !config.autoSync) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    void push().catch(() => {
      /* estado de erro já publicado */
    });
  }, PUSH_DELAY);
}

/* -------------------------------------------------------------- API */

export async function linkOneDriveFile(file: OneDriveFile) {
  setPhase("syncing", "Baixando planilha do OneDrive…");
  const previous = config;
  config = {
    ...config,
    file,
    knownRemoteModifiedAt: file.remoteModifiedAt,
    lastSyncAt: null,
    lastDirection: null,
  };
  persistConfig();
  try {
    await pull("link");
    ensurePolling();
    schedulePollSoon();
  } catch (caught) {
    config = previous;
    persistConfig();
    fail(caught);
  }
}

export async function pullNow() {
  if (!config.file) throw new Error("Vincule uma planilha antes de baixar.");
  busy = true;
  setPhase("syncing", "Baixando planilha do OneDrive…");
  try {
    await pull("pull");
  } catch (caught) {
    fail(caught);
  } finally {
    busy = false;
    emit();
  }
}

export async function pushNow() {
  if (!config.file) throw new Error("Vincule uma planilha antes de enviar.");
  await push();
}

export async function syncNow() {
  if (!config.file) return;
  if (dirty) await pushNow();
  else await pullNow();
}

export function setAutoSync(enabled: boolean) {
  config = { ...config, autoSync: enabled };
  persistConfig();
  emit();
  if (enabled && dirty) schedulePush();
}

export function disconnectOneDrive(removeTokens = true) {
  config = { ...config, file: null, knownRemoteModifiedAt: null, lastDirection: null };
  persistConfig();
  if (removeTokens) {
    saveTokens(null);
    connected = false;
    phase = "unlinked";
    message = "OneDrive desconectado. A base local continua intacta.";
  } else {
    phase = "unlinked";
    message = "Planilha desvinculada.";
  }
  dirty = false;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = null;
  emit();
}

function ensurePolling() {
  if (typeof window === "undefined" || pollTimer) return;
  pollTimer = setInterval(() => {
    void pollRemote();
  }, POLL_MS);
  window.addEventListener("online", () => {
    if (dirty) schedulePush();
    else void pollRemote();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void pollRemote();
  });
}

function schedulePollSoon() {
  setTimeout(() => void pollRemote(), 5_000);
}

async function pollRemote() {
  if (!config.file || !config.autoSync || busy || document.hidden) return;
  try {
    if (dirty) {
      await push();
      return;
    }
    const response = await graph(
      `/me/drive/items/${encodeURIComponent(config.file.id)}?$select=id,name,webUrl,size,lastModifiedDateTime`,
    );
    const item = (await response.json()) as GraphDriveItem;
    const remote = item.lastModifiedDateTime ?? null;
    if (!remote) return;
    if (config.knownRemoteModifiedAt && remote <= config.knownRemoteModifiedAt) return;
    if (dirty) {
      await push();
      return;
    }
    const file = toFile(item);
    busy = true;
    setPhase("syncing", "A planilha mudou no OneDrive. Aplicando…");
    config = { ...config, file };
    persistConfig();
    await pull("external");
    busy = false;
    emit();
  } catch {
    busy = false;
    emit();
  }
}

/* ------------------------------------------------- mudanças locais */

subscribeDatabase(() => {
  if (applyingRemote || !config.file) return;
  dirty = true;
  emit();
  schedulePush();
});

if (typeof window !== "undefined" && config.file && connected) {
  ensurePolling();
  schedulePollSoon();
}

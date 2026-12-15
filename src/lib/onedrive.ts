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
const POLL_MS = 20_000;
const PUSH_DELAY = 1_000;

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
  /** Drive do item, quando diferente de /me/drive (arquivo compartilhado). */
  driveId?: string | null;
};

type Config = {
  clientId: string;
  file: OneDriveFile | null;
  autoSync: boolean;
  knownRemoteModifiedAt: string | null;
  lastSyncAt: string | null;
  lastDirection: "pull" | "push" | "link" | null;
  /** Há alteração local ainda não enviada (sobrevive a recarregar o app). */
  pendingPush?: boolean;
  /** Conta Microsoft conectada, só para exibição. */
  account: string | null;
  /** Último erro de autenticação/link, guardado para não se perder na navegação. */
  lastError: string | null;
  lastErrorAt: string | null;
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
  lastError: string | null;
};

const emptyConfig: Config = {
  clientId: "",
  file: null,
  autoSync: true,
  knownRemoteModifiedAt: null,
  lastSyncAt: null,
  lastDirection: null,
  pendingPush: false,
  account: null,
  lastError: null,
  lastErrorAt: null,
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
let dirty = !!config.pendingPush;
let phase: OneDriveState["phase"] = config.file && connected ? "ready" : "unlinked";
let message: string | null = null;
let applyingRemote = false;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let pushing = false;
let queuedPush = false;
/** Sobe a cada alteração real nos dados; evita que ajustes internos disparem envio. */
let dataVersion = 0;

type DataRefs = Pick<
  ReturnType<typeof getDatabase>,
  "clients" | "clientApps" | "payments" | "apps" | "servers" | "accounts"
>;

function refsOf(db: ReturnType<typeof getDatabase>): DataRefs {
  return {
    clients: db.clients,
    clientApps: db.clientApps,
    payments: db.payments,
    apps: db.apps,
    servers: db.servers,
    accounts: db.accounts,
  };
}

function sameRefs(a: DataRefs, b: DataRefs) {
  return (
    a.clients === b.clients &&
    a.clientApps === b.clientApps &&
    a.payments === b.payments &&
    a.apps === b.apps &&
    a.servers === b.servers &&
    a.accounts === b.accounts
  );
}

let lastSeen: DataRefs = refsOf(getDatabase());

const listeners = new Set<() => void>();
let snapshot: OneDriveState = buildSnapshot();

function buildSnapshot(): OneDriveState {
  return { config, connected, busy, dirty, phase, message, lastError: config.lastError };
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

/**
 * Mensagens da Microsoft vêm em inglês e com código AADSTS. O código é mapeado
 * para a ação exata que resolve o problema, e o texto original fica no fim
 * para conferência.
 */
const AUTH_HINTS: { test: RegExp; hint: string }[] = [
  {
    test: /AADSTS50011|AADSTS500113|reply address|redirect_?uri/i,
    hint: `A URI de redirecionamento não confere com a cadastrada no Entra. Cadastre exatamente ${ONEDRIVE_REDIRECT_URI} na plataforma “Aplicativo de página única (SPA)”.`,
  },
  {
    test: /AADSTS9002326|cross-origin|single-page/i,
    hint: "O aplicativo no Entra está registrado como “Web”. Abra Autenticação, adicione a plataforma “Aplicativo de página única (SPA)” com a URI mostrada aqui e tente de novo.",
  },
  {
    test: /AADSTS700016|AADSTS7000215|unauthorized_client|invalid_client|does not exist/i,
    hint: "O client ID não foi encontrado no Entra. Copie o “ID do aplicativo (cliente)” na página de visão geral do registro, não o ID do objeto.",
  },
  {
    test: /AADSTS65001|AADSTS90094|consent|insufficient privileges/i,
    hint: "Falta autorizar a permissão Files.ReadWrite. Em “Permissões da API”, adicione a permissão delegada e conceda consentimento.",
  },
  {
    test: /AADSTS50058|AADSTS50078|login_required|interaction_required|expired/i,
    hint: "A sessão da Microsoft expirou. Conecte de novo e escolha a conta que guarda a planilha.",
  },
];

function shorten(text: string) {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > 240 ? `${clean.slice(0, 240)}…` : clean;
}

function authMessage(raw: string) {
  const text = raw.trim() || "A Microsoft não concluiu a conexão.";
  if (/access_denied/i.test(text)) return "Conexão cancelada na janela da Microsoft.";
  const hint = AUTH_HINTS.find((entry) => entry.test.test(text))?.hint;
  return hint ? `${hint} Detalhe: ${shorten(text)}` : shorten(text);
}

function rememberError(text: string | null) {
  config = {
    ...config,
    lastError: text,
    lastErrorAt: text ? new Date().toISOString() : null,
  };
  persistConfig();
  emit();
}

export function clearOneDriveError() {
  rememberError(null);
  message = null;
  if (phase === "error") phase = connected ? "ready" : "unlinked";
  emit();
}

function setPhase(next: OneDriveState["phase"], detail: string | null = null) {
  phase = next;
  message = detail;
  emit();
}

function fail(error: unknown) {
  const text = error instanceof Error ? error.message : "Falha inesperada na sincronização.";
  rememberError(text);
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

/** Um client ID de aplicativo é um GUID; evita salvar valor truncado. */
export function isValidOneDriveClientId(value: string) {
  return GUID.test(value.trim());
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function startOneDriveAuth() {
  const clientId = config.clientId.trim();
  if (!clientId) throw new Error("Informe o ID do aplicativo (client ID) antes de conectar.");
  if (!GUID.test(clientId)) {
    throw new Error(
      "O client ID está incompleto. Ele tem o formato 00000000-0000-0000-0000-000000000000 — copie de novo na visão geral do aplicativo no Entra.",
    );
  }
  if (!ONEDRIVE_REDIRECT_URI) throw new Error("Não foi possível determinar a URI de redirecionamento.");
  clearOneDriveError();
  const { verifier, challenge } = await pkce();
  const state = base64Url(crypto.getRandomValues(new Uint8Array(12)));
  writeJson(PKCE_KEY, { verifier, state, createdAt: Date.now() });
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: ONEDRIVE_REDIRECT_URI,
    response_mode: "query",
    prompt: "select_account",
    scope: SCOPES,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  window.location.assign(`${AUTHORITY}/authorize?${params.toString()}`);
}

/**
 * A URI registrada pode ter ou não a barra final, dependendo de como foi
 * copiada do navegador. A troca do código aceita a variante alternativa, então
 * um cadastro com barra a mais não derruba mais a conexão.
 */
function redirectCandidates() {
  const base = ONEDRIVE_REDIRECT_URI;
  const alternate = base.endsWith("/") ? base.slice(0, -1) : `${base}/`;
  return [base, alternate];
}

function isRedirectMismatch(error: unknown) {
  return /AADSTS50011|AADSTS500113|redirect_?uri|reply address/i.test(
    error instanceof Error ? error.message : "",
  );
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
    const raw = payload.error_description ?? payload.error ?? "";
    const text = raw
      ? authMessage(raw)
      : "Não foi possível autenticar no OneDrive. Confira o client ID e a URI de redirecionamento.";
    rememberError(text);
    throw new Error(text);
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
    const text = authMessage(
      search.get("error_description") || (error === "access_denied" ? "access_denied" : error),
    );
    rememberError(text);
    setPhase("error", text);
    return false;
  }
  const code = search.get("code");
  const state = search.get("state");
  if (!code || !state) return false;
  const pending = readJson<{ verifier: string; state: string; createdAt: number }>(PKCE_KEY);
  if (!pending || pending.state !== state || Date.now() - pending.createdAt > 15 * 60_000) {
    const text = "A autorização expirou. Conecte novamente.";
    rememberError(text);
    setPhase("error", text);
    return false;
  }
  try {
    busy = true;
    setPhase("syncing", "Concluindo conexão com o OneDrive…");
    let failure: unknown = null;
    for (const redirectUri of redirectCandidates()) {
      try {
        await requestToken({
          grant_type: "authorization_code",
          code,
          redirect_uri: redirectUri,
          code_verifier: pending.verifier,
          scope: SCOPES,
        });
        failure = null;
        break;
      } catch (caught) {
        failure = caught;
        if (!isRedirectMismatch(caught)) break;
      }
    }
    if (failure) throw failure;
    try {
      localStorage.removeItem(PKCE_KEY);
    } catch {
      /* ignora */
    }
    rememberError(null);
    phase = config.file ? "ready" : "unlinked";
    message = "OneDrive conectado. Escolha a planilha que será a base sincronizada.";
    emit();
    ensurePolling();
    void loadAccount();
    return true;
  } catch (caught) {
    fail(caught);
    return false;
  } finally {
    busy = false;
    emit();
  }
}

/** Nome da conta conectada, usado só para exibir e confirmar a conexão. */
async function loadAccount() {
  try {
    const response = await graph("/me?$select=displayName,userPrincipalName,mail");
    const me = (await response.json()) as {
      displayName?: string;
      userPrincipalName?: string;
      mail?: string;
    };
    const account = me.displayName || me.mail || me.userPrincipalName || null;
    if (account) {
      config = { ...config, account };
      persistConfig();
      emit();
    }
  } catch {
    /* exibição opcional */
  }
}

/** Confirma a conexão consultando a conta; devolve o nome conectado. */
export async function checkOneDriveConnection() {
  requireConnection();
  try {
    const response = await graph("/me?$select=displayName,userPrincipalName,mail");
    const me = (await response.json()) as {
      displayName?: string;
      userPrincipalName?: string;
      mail?: string;
    };
    const account = me.displayName || me.mail || me.userPrincipalName || "conta Microsoft";
    config = { ...config, account, lastError: null, lastErrorAt: null };
    persistConfig();
    emit();
    return account;
  } catch (caught) {
    const text = caught instanceof Error ? authMessage(caught.message) : "Falha ao consultar a conta.";
    rememberError(text);
    throw new Error(text);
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
  parentReference?: { driveId?: string; driveType?: string };
  remoteItem?: GraphDriveItem;
};

function toFile(item: GraphDriveItem): OneDriveFile {
  const source = item.remoteItem ?? item;
  return {
    id: source.id,
    name: source.name,
    webUrl: source.webUrl ?? item.webUrl ?? null,
    size: source.size ?? null,
    remoteModifiedAt: source.lastModifiedDateTime ?? null,
    driveId: source.parentReference?.driveId ?? item.parentReference?.driveId ?? null,
  };
}

/** Caminho do item levando em conta o drive de origem (link compartilhado). */
function itemPath(file: Pick<OneDriveFile, "id" | "driveId">, suffix = "") {
  return file.driveId
    ? `/drives/${encodeURIComponent(file.driveId)}/items/${encodeURIComponent(file.id)}${suffix}`
    : `/me/drive/items/${encodeURIComponent(file.id)}${suffix}`;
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
 *
 * Arquivos do OneDrive são privados: o Graph só entrega o item para a conta
 * conectada (ou para quem recebeu o compartilhamento). Por isso a conexão com a
 * conta Microsoft é obrigatória antes de vincular por link.
 */
export async function resolveOneDriveLink(url: string): Promise<OneDriveFile> {
  const link = normalizeShareLink(url);
  requireConnection();

  const encoded = base64Url(new TextEncoder().encode(link));
  let item: GraphDriveItem | null = null;
  let failure: unknown = null;

  try {
    const response = await graph(
      `/shares/u!${encoded}/driveItem?$select=id,name,webUrl,size,lastModifiedDateTime,file,parentReference,remoteItem`,
      { headers: { Prefer: "redeemSharingLink" } },
    );
    item = (await response.json()) as GraphDriveItem;
  } catch (caught) {
    failure = caught;
  }

  // Alguns links do OneDrive pessoal expõem resid/cid direto na URL.
  if (!item?.id) {
    const direct = personalIds(link);
    if (direct) {
      try {
        const response = await graph(
          `/drives/${encodeURIComponent(direct.driveId)}/items/${encodeURIComponent(direct.itemId)}` +
            `?$select=id,name,webUrl,size,lastModifiedDateTime,file,parentReference`,
        );
        item = (await response.json()) as GraphDriveItem;
      } catch {
        /* mantém a mensagem do primeiro erro */
      }
    }
  }

  if (!item?.id) {
    const error = linkError(failure);
    rememberError(error.message);
    throw error;
  }

  const file = toFile(item);
  const isWorkbook =
    /\.(xlsx|xlsm)$/i.test(file.name) || (item.file?.mimeType ?? "").includes("spreadsheet");
  if (!isWorkbook) {
    const error = new Error("O link aponta para um arquivo que não é planilha (.xlsx) do Gestão.");
    rememberError(error.message);
    throw error;
  }
  return file;
}

/**
 * Link de download para o navegador. Em compartilhamento público, a própria
 * página do OneDrive cria a sessão de convidado e entrega o arquivo — o app não
 * lê esses bytes (a resposta não tem CORS), mas o usuário baixa em um clique e
 * importa na tela de Backup.
 */
export function downloadUrlForLink(raw: string) {
  const link = normalizeShareLink(raw);
  const parsed = new URL(link);
  parsed.searchParams.set("download", "1");
  return parsed.href;
}

function requireConnection() {  if (!config.clientId) {
    throw new Error(
      "Conecte a conta Microsoft primeiro: os arquivos do OneDrive são privados e o app só abre o link com a sua conta.",
    );
  }
  if (!connected) {
    throw new Error("Conecte a conta Microsoft para abrir links do OneDrive.");
  }
}

/** Aceita qualquer formato de link do OneDrive e devolve a URL canônica. */
function normalizeShareLink(raw: string) {  const text = raw.trim();
  if (!text) throw new Error("Cole o link da planilha do OneDrive.");
  let parsed: URL;
  try {
    parsed = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    throw new Error("Esse link não parece válido. Copie de novo em Compartilhar → Copiar link.");
  }
  const host = parsed.hostname.toLowerCase();
  const allowed =
    host === "1drv.ms" ||
    host === "onedrive.live.com" ||
    host === "onedrive.com" ||
    host.endsWith(".onedrive.com") ||
    host.endsWith(".sharepoint.com");
  if (!allowed) {
    throw new Error("Use o link do OneDrive (1drv.ms, onedrive.live.com ou SharePoint).");
  }
  // Parâmetros que mudam o tipo do link e atrapalham a resolução no Graph.
  parsed.searchParams.delete("download");
  parsed.searchParams.delete("web");
  return parsed.href;
}

/** resid/cid de links pessoais: servem de caminho alternativo quando /shares falha. */
function personalIds(link: string) {
  try {
    const parsed = new URL(link);
    const resid = parsed.searchParams.get("resid");
    const cid =
      parsed.searchParams.get("cid") ?? /\/personal\/([0-9a-f]{16})/i.exec(parsed.pathname)?.[1] ?? null;
    if (!resid || !cid) return null;
    return { driveId: cid.toLowerCase(), itemId: resid };
  } catch {
    return null;
  }
}

function linkError(failure: unknown) {
  const detail = failure instanceof Error ? failure.message : "";
  const base =
    "Não foi possível abrir este link com a conta conectada. Confira se a conta tem acesso ao arquivo e se o link não expirou.";
  if (/404|não encontrad/i.test(detail)) {
    return new Error(
      `${base} Se o arquivo é de outra pessoa, peça um link de “Qualquer pessoa com o link” ou entre com a conta dona dele.`,
    );
  }
  if (/403|permiss/i.test(detail)) {
    return new Error(
      "A conta conectada não tem permissão neste arquivo. Entre com a conta que é dona da planilha ou peça acesso de edição.",
    );
  }
  return new Error(detail || base);
}
/* ------------------------------------------------------------ pull/push */

async function fetchRemoteFile(file: OneDriveFile) {
  const response = await graph(itemPath(file, "/content"), {
    redirect: "follow",
  });
  const buffer = await response.arrayBuffer();
  return parseWorkbook(buffer);
}

async function pull(reason: "link" | "pull" | "external") {
  if (!config.file) return;
  const file = config.file;
  const versionAtStart = dataVersion;
  const book = await fetchRemoteFile(file);
  // Se o app mudou enquanto a planilha era baixada, a alteração local vence
  // e é enviada em seguida — o trabalho do usuário não é sobrescrito.
  if (dataVersion !== versionAtStart) {
    dirty = true;
    config = { ...config, pendingPush: true };
    persistConfig();
    emit();
    schedulePush();
    return;
  }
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
      pendingPush: false,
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
  if (pushing) {
    queuedPush = true;
    return;
  }
  pushing = true;
  const file = config.file;
  const versionAtStart = dataVersion;
  const blob = exportWorkbook(getDatabase());
  if (blob.size > 4 * 1024 * 1024) {
    pushing = false;
    fail(new Error("A planilha passou de 4 MB. Gere um backup e reduza o histórico para continuar."));
  }
  busy = true;
  setPhase("syncing", "Enviando alterações para o OneDrive…");
  try {
    const response = await graph(itemPath(file, "/content"), {
      method: "PUT",
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
      body: blob,
    });
    let item = (await response.json().catch(() => null)) as GraphDriveItem | null;
    if (!item?.lastModifiedDateTime) {
      try {
        const meta = await graph(
          itemPath(file, "?$select=id,name,webUrl,size,lastModifiedDateTime,parentReference"),
        );
        item = (await meta.json()) as GraphDriveItem;
      } catch {
        /* mantém o item anterior; o próximo ciclo confere o arquivo */
      }
    }
    const stillDirty = dataVersion !== versionAtStart;
    dirty = stillDirty;
    config = {
      ...config,
      file: item?.lastModifiedDateTime
        ? { ...file, remoteModifiedAt: item.lastModifiedDateTime }
        : file,
      knownRemoteModifiedAt: item?.lastModifiedDateTime ?? file.remoteModifiedAt,
      lastSyncAt: new Date().toISOString(),
      lastDirection: "push",
      pendingPush: stillDirty,
    };
    persistConfig();
    updateSettings({ fileName: file.name, lastPushAt: new Date().toISOString() });
    setPhase("ready", "Planilha do OneDrive atualizada.");
    if (stillDirty) queuedPush = true;
  } catch (caught) {
    dirty = true;
    config = { ...config, pendingPush: true };
    persistConfig();
    busy = false;
    pushing = false;
    queuedPush = false;
    fail(caught);
  } finally {
    pushing = false;
    busy = false;
    emit();
    if (queuedPush && dirty && config.autoSync) {
      queuedPush = false;
      schedulePush();
    } else {
      queuedPush = false;
    }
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
    lastError: null,
    lastErrorAt: null,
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
  config = {
    ...config,
    file: null,
    knownRemoteModifiedAt: null,
    lastDirection: null,
    lastError: null,
    lastErrorAt: null,
    ...(removeTokens ? { account: null } : {}),
  };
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
  config = { ...config, pendingPush: false };
  persistConfig();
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
  window.addEventListener("focus", () => void pollRemote());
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
      itemPath(config.file, "?$select=id,name,webUrl,size,lastModifiedDateTime,parentReference"),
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
    file.driveId ??= config.file.driveId ?? null;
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
  const db = getDatabase();
  const refs = refsOf(db);
  const changed = !sameRefs(lastSeen, refs);
  lastSeen = refs;
  if (applyingRemote || !config.file) return;
  if (!changed) return;
  dataVersion += 1;
  dirty = true;
  config = { ...config, pendingPush: true };
  persistConfig();
  emit();
  schedulePush();
});

if (typeof window !== "undefined" && config.file && connected) {
  ensurePolling();
  if (dirty) schedulePush();
  else schedulePollSoon();
}

/**
 * Conta na nuvem: autenticação (e-mail e senha) e documento da carteira
 * gravado em `user_preferences`, uma linha por conta.
 *
 * O backend é o mesmo projeto que o sistema original usava; a chave publicável
 * é pública por natureza (vai no bundle) e o acesso é limitado por RLS: cada
 * conta enxerga apenas as próprias linhas.
 *
 * O endereço direto do projeto é o principal. O domínio de preview da Lovable
 * entra como reserva: ele já caiu (timeout) para alguns usuários, e trocar de
 * host sozinho evita login travado por indisponibilidade do proxy.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export const CLOUD_URL = "https://wmwbkahvsrgwvaohmrvj.supabase.co";
const CLOUD_PROXY = "https://c--e2be0a19-dbe9-47cf-ac81-4ad2bb35f6fe-prod.lovable.cloud";
const CLOUD_HOSTS = [CLOUD_URL, CLOUD_PROXY];
const CLOUD_KEY = "sb_publishable_hpAVO5rxXpyr1hu3VshwWg_Fsg8tdbr";
export const CLOUD_DOC_KEY = "gestao.workspace.v1";
const REQUEST_TIMEOUT = 15_000;

export type CloudUser = { id: string; email: string; name: string };

let clientPromise: Promise<SupabaseClient> | null = null;

/** Mesmo caminho, outro host. */
function retarget(url: string, host: string) {
  try {
    const parsed = new URL(url);
    const target = new URL(host);
    parsed.protocol = target.protocol;
    parsed.host = target.host;
    return parsed.href;
  } catch {
    return url;
  }
}

/**
 * A chave publicável nova não é um JWT: mandá-la em `Authorization` faz o
 * PostgREST recusar a requisição. Vale só como `apikey`.
 *
 * Cada requisição tem prazo e, se um host não responder, a mesma chamada é
 * repetida no host reserva — o app nunca fica esperando para sempre.
 */
async function keyedFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input.clone() : null;
  const url = request ? request.url : String(input);
  const headers = new Headers(request?.headers ?? undefined);
  if (init?.headers) new Headers(init.headers).forEach((value, name) => headers.set(name, value));
  if (headers.get("Authorization") === `Bearer ${CLOUD_KEY}`) headers.delete("Authorization");
  headers.set("apikey", CLOUD_KEY);

  let failure: unknown = null;
  for (const host of CLOUD_HOSTS) {
    try {
      const response = await fetch(retarget(url, host), {
        ...init,
        headers,
        signal: init?.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT),
      });
      if (response.status >= 500 && host !== CLOUD_HOSTS[CLOUD_HOSTS.length - 1]) {
        failure = new Error(`A nuvem respondeu ${response.status}.`);
        continue;
      }
      return response;
    } catch (error) {
      failure = error;
    }
  }
  throw failure instanceof Error ? failure : new Error("Sem conexão com a nuvem.");
}

function client(): Promise<SupabaseClient> {
  clientPromise ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(CLOUD_URL, CLOUD_KEY, {
      global: { fetch: keyedFetch },
      auth: {
        storageKey: "gestao:cloud-auth",
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    }),
  );
  return clientPromise;
}

const nameOf = (user: { email?: string | null; user_metadata?: Record<string, unknown> } | null | undefined) =>
  typeof user?.user_metadata?.["name"] === "string" && user.user_metadata["name"].trim()
    ? (user.user_metadata["name"] as string).trim()
    : (user?.email ?? "").split("@")[0] ?? "";

export type AuthOutcome = { user?: CloudUser; error?: string; notice?: string };

export async function cloudSignIn(email: string, password: string): Promise<AuthOutcome> {
  try {
    const supabase = await client();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error) return { error: translate(error.message) };
    if (!data.user) return { error: "Não foi possível entrar." };
    return {
      user: { id: data.user.id, email: data.user.email ?? email, name: nameOf(data.user) },
    };
  } catch (caught) {
    return { error: translate(caught instanceof Error ? caught.message : "Sem conexão com a nuvem.") };
  }
}

export async function cloudSignUp(name: string, email: string, password: string): Promise<AuthOutcome> {
  const supabase = await client();
  const { data, error } = await supabase.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: { data: { name: name.trim() } },
  });
  if (error) return { error: translate(error.message) };
  if (data.session && data.user) {
    return { user: { id: data.user.id, email: data.user.email ?? email, name: nameOf(data.user) } };
  }
  return {
    notice:
      "Conta criada. Confirme o e-mail que enviamos para ativar o acesso e entre novamente.",
  };
}

export async function cloudSignOut() {
  const supabase = await client();
  await supabase.auth.signOut();
}

export async function cloudCurrentUser(): Promise<CloudUser | null> {
  const supabase = await client();
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) return null;
  return { id: user.id, email: user.email ?? "", name: nameOf(user) };
}

export async function cloudUpdateName(name: string) {
  const supabase = await client();
  await supabase.auth.updateUser({ data: { name } });
}

/** Leitura genérica de tabela (usada para importar a carteira antiga). */
export async function cloudSelect<T>(table: string): Promise<T[]> {
  const supabase = await client();
  const { data, error } = await supabase.from(table).select("*");
  if (error) throw new Error(translate(error.message));
  return (data ?? []) as T[];
}

export async function cloudUpdatePassword(password: string) {
  const supabase = await client();
  const { error } = await supabase.auth.updateUser({ password });
  return error ? translate(error.message) : null;
}

/** Reautenticação: confirma a senha atual antes de trocar. */
export async function cloudCheckPassword(email: string, password: string) {
  const supabase = await client();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return error ? translate(error.message) : null;
}

export type CloudDoc<T> = { doc: T | null; updatedAt: string | null };

export async function readDoc<T>(userId: string): Promise<CloudDoc<T>> {
  const supabase = await client();
  const { data, error } = await supabase
    .from("user_preferences")
    .select("value,updated_at")
    .eq("user_id", userId)
    .eq("pref_key", CLOUD_DOC_KEY)
    .maybeSingle();
  if (error) throw new Error(translate(error.message));
  if (!data) return { doc: null, updatedAt: null };
  return { doc: data.value as T, updatedAt: (data.updated_at as string) ?? null };
}

export async function writeDoc(userId: string, doc: unknown): Promise<string> {
  const supabase = await client();
  const updatedAt = new Date().toISOString();
  const { error } = await supabase.from("user_preferences").upsert(
    { user_id: userId, pref_key: CLOUD_DOC_KEY, value: doc, updated_at: updatedAt },
    { onConflict: "user_id,pref_key" },
  );
  if (error) throw new Error(translate(error.message));
  return updatedAt;
}

/**
 * Aviso instantâneo entre dispositivos. O canal leva só um sinal ("mudou"),
 * nunca os dados — o conteúdo continua vindo da linha protegida por RLS.
 */
export async function openSignals(userId: string, onSignal: () => void) {
  const supabase = await client();
  const channel = supabase.channel(`gestao:${userId}`, {
    config: { broadcast: { self: false, ack: false } },
  });
  channel.on("broadcast", { event: "changed" }, () => onSignal());
  channel.subscribe();

  return {
    notify() {
      void channel.send({ type: "broadcast", event: "changed", payload: { at: Date.now() } });
    },
    close() {
      void supabase.removeChannel(channel);
    },
  };
}

const MESSAGES: Record<string, string> = {
  "Invalid login credentials": "E-mail ou senha incorretos.",
  "Email not confirmed": "Confirme seu e-mail antes de entrar.",
  "User already registered": "Já existe uma conta com este e-mail.",
  "Password should be at least 6 characters": "Use uma senha com pelo menos 6 caracteres.",
  "Failed to fetch": "Sem conexão com a nuvem. Verifique a internet.",
};

function translate(message: string) {
  if (MESSAGES[message]) return MESSAGES[message];
  if (/rate limit|too many|429/i.test(message)) return "Muitas tentativas seguidas. Aguarde um minuto e tente de novo.";
  if (/abort|timeout|timed out/i.test(message)) {
    return "A nuvem não respondeu a tempo. Verifique a internet e tente novamente.";
  }
  if (/network|fetch|conex/i.test(message)) return "Sem conexão com a nuvem. Verifique a internet.";
  return message;
}

/** Diagnóstico rápido usado na tela de login quando algo falha. */
export async function cloudDiagnose(): Promise<{ ok: boolean; host: string; ms: number; detail: string }> {
  for (const host of CLOUD_HOSTS) {
    const started = Date.now();
    try {
      const response = await fetch(`${host}/auth/v1/health`, {
        headers: { apikey: CLOUD_KEY },
        signal: AbortSignal.timeout(8_000),
      });
      const ms = Date.now() - started;
      if (response.ok) {
        return { ok: true, host: new URL(host).host, ms, detail: "conexão ok" };
      }
      return { ok: false, host: new URL(host).host, ms, detail: `servidor respondeu ${response.status}` };
    } catch (caught) {
      /* tenta o próximo host */
      if (host === CLOUD_HOSTS[CLOUD_HOSTS.length - 1]) {
        return {
          ok: false,
          host: new URL(host).host,
          ms: Date.now() - started,
          detail: caught instanceof Error ? translate(caught.message) : "sem resposta",
        };
      }
    }
  }
  return { ok: false, host: new URL(CLOUD_URL).host, ms: 0, detail: "sem resposta" };
}

import { useSyncExternalStore } from "react";
import { hashPassword, randomSalt } from "./utils";
import type { LocalAccount } from "./types";
import { discardDemoWallet, getDatabase, isDemoWallet, isPristine, resetDemoData } from "./store";
import {
  cloudCheckPassword,
  cloudCurrentUser,
  cloudSignIn,
  cloudSignOut,
  cloudSignUp,
  cloudUpdateName,
  cloudUpdatePassword,
} from "./cloud";

const ACCOUNT_KEY = "gestao:account:v1";
const SESSION_KEY = "gestao:session:v1";
const MODE_KEY = "gestao:auth-mode";

export type AuthMode = "cloud" | "local";

export type Session = {
  email: string;
  name: string;
  since: string;
  /** Conta na nuvem: a carteira acompanha o usuário em qualquer dispositivo. */
  cloud?: boolean;
  cloudId?: string;
} | null;

export type AuthResult = { error?: string; notice?: string };

const DEMO = { name: "Wescley", email: "demo@gestao.app", password: "gestao123" };

function readAccount(): LocalAccount | null {
  try {
    const raw = localStorage.getItem(ACCOUNT_KEY);
    return raw ? (JSON.parse(raw) as LocalAccount) : null;
  } catch {
    return null;
  }
}

function readSession(): Session {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

let session: Session = readSession();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function subscribeSession(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSession(): Session {
  return session;
}

export function useSession(): Session {
  return useSyncExternalStore(subscribeSession, getSession, getSession);
}

export function getAccount(): LocalAccount | null {
  return readAccount();
}

function writeAccount(account: LocalAccount) {
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
}

function setSession(next: Session) {
  session = next;
  if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next));
  else localStorage.removeItem(SESSION_KEY);
  emit();
}

/* ------------------------------------------------------------------- modo */

export function authMode(): AuthMode {
  try {
    return localStorage.getItem(MODE_KEY) === "local" ? "local" : "cloud";
  } catch {
    return "cloud";
  }
}

export function setAuthMode(mode: AuthMode) {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    /* modo privado */
  }
}

/* ------------------------------------------------------------------- local */

async function buildAccount(name: string, email: string, password: string): Promise<LocalAccount> {
  const salt = randomSalt();
  return {
    name: name.trim(),
    email: email.trim().toLowerCase(),
    salt,
    passwordHash: await hashPassword(password, salt),
    createdAt: new Date().toISOString(),
  };
}

export function accountExists() {
  return !!readAccount();
}

export async function ensureDemoAccount(): Promise<void> {
  if (!readAccount()) {
    writeAccount(await buildAccount(DEMO.name, DEMO.email, DEMO.password));
  }
}

/* ------------------------------------------------------------------ ações */

export async function signIn(email: string, password: string): Promise<AuthResult> {
  if (authMode() === "cloud") {
    const result = await cloudSignIn(email, password);
    if (result.error) return { error: result.error };
    if (result.notice) return { notice: result.notice };
    if (!result.user) return { error: "Não foi possível entrar." };
    discardDemoWallet();
    setSession({
      email: result.user.email,
      name: result.user.name,
      since: new Date().toISOString(),
      cloud: true,
      cloudId: result.user.id,
    });
    return {};
  }

  const account = readAccount();
  if (!account) return { error: "Nenhuma conta neste dispositivo. Crie uma conta ou use a nuvem." };
  if (account.email !== email.trim().toLowerCase()) return { error: "E-mail não encontrado neste dispositivo." };
  const hash = await hashPassword(password, account.salt);
  if (hash !== account.passwordHash) return { error: "Senha incorreta." };
  setSession({ email: account.email, name: account.name, since: new Date().toISOString() });
  return {};
}

export async function signUp(name: string, email: string, password: string): Promise<AuthResult> {
  if (!name.trim()) return { error: "Informe seu nome." };
  if (!/^\S+@\S+\.\S+$/.test(email.trim())) return { error: "Informe um e-mail válido." };
  if (password.length < 6) return { error: "Use uma senha com pelo menos 6 caracteres." };

  if (authMode() === "cloud") {
    const result = await cloudSignUp(name, email, password);
    if (result.error) return { error: result.error };
    if (result.notice) return { notice: result.notice };
    if (!result.user) return { error: "Não foi possível criar a conta." };
    discardDemoWallet();
    setSession({
      email: result.user.email,
      name: result.user.name || name.trim(),
      since: new Date().toISOString(),
      cloud: true,
      cloudId: result.user.id,
    });
    return {};
  }

  writeAccount(await buildAccount(name, email, password));
  discardDemoWallet();
  setSession({ email: email.trim().toLowerCase(), name: name.trim(), since: new Date().toISOString() });
  return {};
}

export async function signInDemo(): Promise<void> {
  setAuthMode("local");
  await ensureDemoAccount();
  // A demonstração é o único lugar com a carteira de exemplo.
  if (isPristine() || getDatabase().clients.length === 0) resetDemoData();
  const account = readAccount()!;
  setSession({ email: account.email, name: account.name, since: new Date().toISOString() });
}

export async function signOut() {
  const wasCloud = session?.cloud;
  setSession(null);
  if (wasCloud || authMode() === "cloud") {
    try {
      await cloudSignOut();
    } catch {
      /* sem conexão: a sessão local já foi encerrada */
    }
  }
}

/** Reencontra a sessão da nuvem depois de recarregar a página. */
export async function restoreCloudSession(): Promise<void> {
  if (authMode() !== "cloud") return;
  try {
    const user = await cloudCurrentUser();
    if (!user) return;
    discardDemoWallet();
    setSession({
      email: user.email,
      name: user.name,
      since: session?.since ?? new Date().toISOString(),
      cloud: true,
      cloudId: user.id,
    });
  } catch {
    /* offline: mantém a sessão salva */
  }
}

export async function resetPassword(email: string, password: string): Promise<string | null> {
  const account = readAccount();
  if (!account) return "Nenhuma conta neste dispositivo.";
  if (account.email !== email.trim().toLowerCase()) return "E-mail não encontrado neste dispositivo.";
  if (password.length < 6) return "Use uma senha com pelo menos 6 caracteres.";
  writeAccount(await buildAccount(account.name, account.email, password));
  return null;
}

export async function changePassword(current: string, next: string): Promise<string | null> {
  if (next.length < 6) return "Use uma nova senha com pelo menos 6 caracteres.";

  if (session?.cloud) {
    const check = await cloudCheckPassword(session.email, current);
    if (check) return "Senha atual incorreta.";
    return cloudUpdatePassword(next);
  }

  const account = readAccount();
  if (!account) return "Nenhuma conta neste dispositivo.";
  const hash = await hashPassword(current, account.salt);
  if (hash !== account.passwordHash) return "Senha atual incorreta.";
  writeAccount(await buildAccount(account.name, account.email, next));
  return null;
}

export async function renameAccount(name: string) {
  if (!name.trim()) return;
  if (session?.cloud) {
    await cloudUpdateName(name.trim());
    setSession({ ...session, name: name.trim() });
    return;
  }
  const account = readAccount();
  if (!account) return;
  writeAccount({ ...account, name: name.trim() });
  if (session) setSession({ ...session, name: name.trim() });
}

export const demoCredentials = { email: DEMO.email, password: DEMO.password };

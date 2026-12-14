import { useSyncExternalStore } from "react";
import { hashPassword, randomSalt } from "./utils";
import type { LocalAccount } from "./types";

const ACCOUNT_KEY = "gestao:account:v1";
const SESSION_KEY = "gestao:session:v1";

export type Session = { email: string; name: string; since: string } | null;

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

export async function signIn(email: string, password: string): Promise<string | null> {
  const account = readAccount();
  if (!account) return "Nenhuma conta neste dispositivo. Crie uma conta ou entre na demonstração.";
  if (account.email !== email.trim().toLowerCase()) return "E-mail não encontrado neste dispositivo.";
  const hash = await hashPassword(password, account.salt);
  if (hash !== account.passwordHash) return "Senha incorreta.";
  setSession({ email: account.email, name: account.name, since: new Date().toISOString() });
  return null;
}

export async function signUp(name: string, email: string, password: string): Promise<string | null> {
  if (!name.trim()) return "Informe seu nome.";
  if (!/^\S+@\S+\.\S+$/.test(email.trim())) return "Informe um e-mail válido.";
  if (password.length < 6) return "Use uma senha com pelo menos 6 caracteres.";
  writeAccount(await buildAccount(name, email, password));
  setSession({ email: email.trim().toLowerCase(), name: name.trim(), since: new Date().toISOString() });
  return null;
}

export async function signInDemo(): Promise<void> {
  await ensureDemoAccount();
  const account = readAccount()!;
  setSession({ email: account.email, name: account.name, since: new Date().toISOString() });
}

export function signOut() {
  setSession(null);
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
  const account = readAccount();
  if (!account) return "Nenhuma conta neste dispositivo.";
  const hash = await hashPassword(current, account.salt);
  if (hash !== account.passwordHash) return "Senha atual incorreta.";
  if (next.length < 6) return "Use uma nova senha com pelo menos 6 caracteres.";
  writeAccount(await buildAccount(account.name, account.email, next));
  return null;
}

export async function renameAccount(name: string) {
  const account = readAccount();
  if (!account || !name.trim()) return;
  writeAccount({ ...account, name: name.trim() });
  if (session) setSession({ ...session, name: name.trim() });
}

export const demoCredentials = { email: DEMO.email, password: DEMO.password };

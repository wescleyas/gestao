/** Verificação de novas versões publicadas no GitHub (site e APK). */

export const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "2.1.0";
export const REPO = "wescleyas/gestao";
export const REPO_URL = `https://github.com/${REPO}`;
export const PAGES_URL = `https://${REPO.split("/")[0]}.github.io/${REPO.split("/")[1]}/`;

type GitHubAsset = {
  name: string;
  browser_download_url: string;
  size: number;
};

type GitHubRelease = {
  tag_name: string;
  name: string | null;
  html_url: string;
  published_at: string;
  body: string | null;
  assets: GitHubAsset[];
};

export type UpdateInfo = {
  current: string;
  latest: string | null;
  hasUpdate: boolean;
  releaseUrl: string | null;
  apkUrl: string | null;
  apkSize: number | null;
  publishedAt: string | null;
  notes: string | null;
  error: string | null;
};

const numeric = (version: string) =>
  version
    .replace(/^v/i, "")
    .split(/[.-]/)
    .map((part) => Number.parseInt(part, 10))
    .map((part) => (Number.isFinite(part) ? part : 0));

export function compareVersions(a: string, b: string) {
  const left = numeric(a);
  const right = numeric(b);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const diff = (left[index] ?? 0) - (right[index] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

export async function checkForUpdate(): Promise<UpdateInfo> {
  const base: UpdateInfo = {
    current: APP_VERSION,
    latest: null,
    hasUpdate: false,
    releaseUrl: null,
    apkUrl: null,
    apkSize: null,
    publishedAt: null,
    notes: null,
    error: null,
  };
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json" },
      signal: controller.signal,
    });
    if (response.status === 404) {
      return { ...base, error: "Ainda não há uma versão publicada no GitHub." };
    }
    if (!response.ok) {
      return { ...base, error: `GitHub respondeu ${response.status}.` };
    }
    const release = (await response.json()) as GitHubRelease;
    const apk = release.assets.find((asset) => asset.name.toLowerCase().endsWith(".apk")) ?? null;
    return {
      ...base,
      latest: release.tag_name,
      hasUpdate: compareVersions(release.tag_name, APP_VERSION) > 0,
      releaseUrl: release.html_url,
      apkUrl: apk?.browser_download_url ?? null,
      apkSize: apk?.size ?? null,
      publishedAt: release.published_at,
      notes: release.body,
    };
  } catch {
    return { ...base, error: "Sem conexão para consultar atualizações." };
  } finally {
    window.clearTimeout(timer);
  }
}

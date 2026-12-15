import { useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/**
 * MAC e Chave de um app, cada um com sua caixa e ícone de copiar rápido.
 * As caixas ficam afastadas para o toque não cair no ícone errado.
 */
export function AppCredentials({
  mac,
  appKey,
  className,
  stacked = false,
}: {
  mac?: string | null;
  appKey?: string | null;
  className?: string;
  stacked?: boolean;
}) {
  const [copied, setCopied] = useState<string | null>(null);

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(value);
      window.setTimeout(() => setCopied(null), 1500);
      toast.success("Copiado.");
    } catch {
      toast.error("Não foi possível copiar.");
    }
  }

  const rows: Array<[string, string | null | undefined]> = [
    ["MAC", mac],
    ["Chave", appKey],
  ];

  return (
    <dl className={cn("grid gap-2.5", !stacked && "sm:grid-cols-2 sm:gap-x-4", className)}>
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="flex min-w-0 items-center gap-2 rounded-md border border-border/70 bg-background/60 px-2 py-1.5"
        >
          <dt className="shrink-0 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
            {label}
          </dt>
          <dd className="min-w-0 flex-1 truncate font-mono text-[11px]">{value ?? "—"}</dd>
          {value && (
            <button
              type="button"
              onClick={() => void copy(value)}
              className="grid h-5 w-5 shrink-0 place-items-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
              aria-label={`Copiar ${label}`}
              title={`Copiar ${label}`}
            >
              <Copy className={cn("h-3 w-3", copied === value && "text-success")} />
            </button>
          )}
        </div>
      ))}
    </dl>
  );
}

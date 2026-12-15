/**
 * Servidor como símbolo discreto no lugar do nome completo.
 *
 * Quando o nome termina em número — "Servidor 05", "VPS 12" — o número vira o
 * símbolo, para não repetir a mesma inicial em todos. Sem número, fica a
 * inicial. O nome completo continua no título e no aria-label.
 */
import { cn } from "@/lib/utils";

function glyph(name: string) {
  const clean = name.trim();
  const parts = clean.split(/\s+/);
  const last = parts.at(-1) ?? "";
  if (parts.length > 1 && /^[0-9]{1,3}$/.test(last)) return last;
  return clean.charAt(0).toUpperCase() || "?";
}

export function ServerChip({ name, className }: { name: string; className?: string }) {
  return (
    <span
      title={name}
      aria-label={name}
      className={cn(
        "inline-grid h-6 min-w-6 shrink-0 place-items-center rounded-full border border-border/70 bg-muted/40 px-1 font-display text-[10px] font-bold uppercase leading-none tabular-nums text-muted-foreground/90 ring-1 ring-inset ring-surface/60",
        className,
      )}
    >
      {glyph(name)}
    </span>
  );
}

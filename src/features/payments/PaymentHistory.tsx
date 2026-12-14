import { useMemo } from "react";
import { Receipt } from "lucide-react";
import type { Payment } from "@/lib/types";
import { brl, formatDateBR, monthLabel } from "@/lib/format";
import { receiptDate } from "@/lib/derive";
import { Badge, EmptyState } from "@/components/ui";

export function PaymentHistory({ payments, limit }: { payments: Payment[]; limit?: number }) {
  const rows = useMemo(
    () => [...payments].sort((a, b) => b.month.localeCompare(a.month)).slice(0, limit ?? payments.length),
    [payments, limit],
  );

  if (!rows.length) {
    return (
      <EmptyState
        icon={<Receipt className="h-5 w-5" />}
        title="Nenhum pagamento registrado"
        description="As mensalidades confirmadas aparecem aqui, da mais recente para a mais antiga."
      />
    );
  }

  return (
    <ul className="divide-y divide-border/60">
      {rows.map((payment) => (
        <li key={payment.id} className="flex items-center gap-2.5 py-2">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-success/10 text-success">
            <Receipt className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold capitalize">{monthLabel(payment.month.slice(0, 7))}</p>
            <p className="text-[10px] text-muted-foreground">
              {payment.account} · recebido {formatDateBR(receiptDate(payment))}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs font-bold tabular-nums">{brl(payment.amount)}</p>
            <Badge tone="success" className="mt-0.5">
              pago
            </Badge>
          </div>
        </li>
      ))}
    </ul>
  );
}

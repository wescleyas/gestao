import { useMemo, useState } from "react";
import { CalendarDays, Check, Loader2, Plus, ReceiptText, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { AlertDialog, Button, Dialog, DialogContent, DialogHeader, DialogTitle, Input, Label, InputSelect, Badge } from "@/components/ui";
import type { Client, Payment } from "@/lib/types";
import { brl, formatDateBR, monthLabel, parseMoney, shiftMonth, todayISO, toneClasses } from "@/lib/format";
import { clientServers, defaultPaymentAccount, dueDate, isPaymentOverdue, receiptDate } from "@/lib/derive";
import { confirmPayment, undoPayment } from "@/lib/store";
import { cn } from "@/lib/utils";

export function PaymentDialog({
  client,
  month,
  payment,
  accounts,
  onClose,
  onPaid,
}: {
  client: Client;
  month: string;
  payment?: Payment;
  accounts: string[];
  onClose: () => void;
  onPaid?: (clientId: string) => void;
}) {
  const [account, setAccount] = useState(payment?.account ?? defaultPaymentAccount(accounts));
  const [amount, setAmount] = useState(String(payment?.amount ?? client.value).replace(".", ","));
  const [receivedOn, setReceivedOn] = useState(
    payment ? receiptDate(payment) : todayISO(),
  );
  const [dueDay, setDueDay] = useState(String(client.due_day ?? ""));
  const [additional, setAdditional] = useState<{ month: string; amount: string }[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [undoOpen, setUndoOpen] = useState(false);

  const servers = clientServers(client);
  const editableDue = isPaymentOverdue(client, month, payment ? "paid" : "pending");
  const total = useMemo(
    () => (parseMoney(amount) ?? 0) + additional.reduce((sum, row) => sum + (parseMoney(row.amount) ?? 0), 0),
    [amount, additional],
  );

  function submit(event?: React.FormEvent) {
    event?.preventDefault();
    if (busy) return;
    setError("");
    if (!account) return setError("Informe a conta de pagamento.");
    const value = parseMoney(amount);
    if (value === null) return setError("Informe um valor válido.");
    const nextDue = Number(dueDay);
    if (editableDue && (!Number.isInteger(nextDue) || nextDue < 1 || nextDue > 31))
      return setError("Informe um dia de vencimento entre 1 e 31.");
    const months: { month: string; amount: number }[] = [];
    for (const row of additional) {
      const rowValue = parseMoney(row.amount);
      if (rowValue === null) return setError(`Informe um valor válido para ${monthLabel(row.month)}.`);
      months.push({ month: row.month, amount: rowValue });
    }
    setBusy(true);
    try {
      confirmPayment({
        clientId: client.id,
        month,
        account,
        amount: value,
        receivedOn,
        ...(editableDue && nextDue !== client.due_day ? { dueDay: nextDue } : {}),
        ...(months.length ? { additionalMonths: months } : {}),
      });
      toast.success(
        months.length ? `${months.length + 1} mensalidades confirmadas.` : "Pagamento confirmado.",
      );
      onPaid?.(client.id);
      onClose();
    } catch {
      setError("Não foi possível confirmar. Os dados continuam aqui; tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  function undo() {
    setBusy(true);
    undoPayment(client.id, month);
    toast.success("Pagamento desfeito.");
    setBusy(false);
    onClose();
  }

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
        <DialogContent className="flex max-h-[92dvh] max-w-md flex-col gap-0 overflow-hidden p-0">
          <div className="shrink-0 border-b bg-primary/5 px-4 py-4">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-sm">
                <span className="grid h-7 w-7 place-items-center rounded-md bg-primary/10 text-primary">
                  <ReceiptText className="h-4 w-4" />
                </span>
                {payment ? "Pagamento confirmado" : "Confirmar pagamento"}
              </DialogTitle>
            </DialogHeader>
            <h2 className="mt-2.5 break-words font-display text-lg font-bold leading-tight">{client.name}</h2>
            <p className="text-xs text-muted-foreground">
              {client.tab} · Referência: <span className="capitalize">{monthLabel(month)}</span>
            </p>
          </div>

          <form
            onSubmit={submit}
            className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
          >
            {servers.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {servers.map((server) => (
                  <span
                    key={server}
                    className={cn("rounded-full border px-2 py-0.5 text-[10px] font-medium", toneClasses(server))}
                  >
                    {server}
                  </span>
                ))}
              </div>
            )}

            {payment ? (
              <dl className="grid grid-cols-2 gap-3 rounded-xl border bg-muted/30 p-3">
                <div>
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Vencimento
                  </dt>
                  <dd className="text-sm font-semibold">Dia {payment.due_day ?? client.due_day}</dd>
                </div>
                <div>
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Valor pago
                  </dt>
                  <dd className="text-base font-bold text-success">{brl(payment.amount)}</dd>
                </div>
                <div>
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Conta</dt>
                  <dd className="text-sm font-medium">{payment.account}</dd>
                </div>
                <div>
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Recebido em
                  </dt>
                  <dd className="text-sm font-medium">{formatDateBR(receiptDate(payment))}</dd>
                </div>
              </dl>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2 rounded-xl border bg-muted/30 p-3">
                  <div>
                    <Label className="text-[10px] uppercase">Vencimento</Label>
                    {editableDue ? (
                      <Input
                        type="number"
                        min={1}
                        max={31}
                        value={dueDay}
                        onChange={(event) => setDueDay(event.target.value)}
                        className="mt-1 h-8 px-2 text-sm"
                      />
                    ) : (
                      <p className="mt-1 text-sm font-semibold">Dia {client.due_day}</p>
                    )}
                  </div>
                  <div>
                    <Label className="text-[10px] uppercase">Original</Label>
                    <p className="mt-1 text-sm font-semibold">{brl(client.value)}</p>
                  </div>
                  <div>
                    <Label htmlFor="pay-amount" className="text-[10px] uppercase text-primary">
                      Recebido R$
                    </Label>
                    <Input
                      id="pay-amount"
                      inputMode="decimal"
                      value={amount}
                      onChange={(event) => setAmount(event.target.value)}
                      onFocus={(event) => event.currentTarget.select()}
                      className="mt-1 h-8 border-primary/40 px-2 text-right text-sm font-bold"
                    />
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-muted-foreground">Adiantar meses</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={additional.length >= 12}
                      onClick={() =>
                        setAdditional((rows) => [
                          ...rows,
                          {
                            month: shiftMonth(rows.at(-1)?.month ?? month, 1),
                            amount: String(client.value).replace(".", ","),
                          },
                        ])
                      }
                    >
                      <Plus className="h-3.5 w-3.5" /> Mês
                    </Button>
                  </div>
                  {additional.map((row) => (
                    <div key={row.month} className="grid grid-cols-[minmax(0,1fr)_5.5rem_2rem] items-center gap-2">
                      <span className="text-xs capitalize">{monthLabel(row.month)}</span>
                      <Input
                        aria-label={`Valor de ${monthLabel(row.month)}`}
                        inputMode="decimal"
                        value={row.amount}
                        onChange={(event) =>
                          setAdditional((rows) =>
                            rows.map((entry) =>
                              entry.month === row.month ? { ...entry, amount: event.target.value } : entry,
                            ),
                          )
                        }
                        className="h-8 px-2 text-right text-xs"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => setAdditional((rows) => rows.filter((entry) => entry.month !== row.month))}
                        aria-label="Remover mês"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                  {additional.length > 0 && (
                    <div className="flex items-center justify-between border-t pt-2 text-xs">
                      <span className="text-muted-foreground">{additional.length + 1} mensalidades</span>
                      <strong className="tabular-nums text-success">{brl(total)}</strong>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="min-w-0">
                    <Label htmlFor="pay-date">Recebimento</Label>
                    <div className="relative mt-1">
                      <CalendarDays className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="pay-date"
                        type="date"
                        required
                        max={todayISO()}
                        value={receivedOn}
                        onChange={(event) => setReceivedOn(event.target.value)}
                        className="h-9 pl-8 text-xs"
                      />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <Label htmlFor="pay-account">Conta</Label>
                    <InputSelect
                      id="pay-account"
                      className="mt-1 h-9 text-xs"
                      value={account}
                      onChange={(event) => setAccount(event.target.value)}
                    >
                      {accounts.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </InputSelect>
                  </div>
                </div>

                {editableDue && (
                  <p className="rounded-lg bg-warning/10 px-2.5 py-1.5 text-[11px] text-warning">
                    Pagamento em atraso: o dia de vencimento pode ser atualizado junto.
                  </p>
                )}
              </>
            )}

            {error && (
              <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-xs font-medium text-danger">
                {error}
              </p>
            )}

            {payment ? (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  type="button"
                  variant="ghost"
                  className="text-danger hover:bg-danger/10 hover:text-danger sm:flex-1"
                  onClick={() => setUndoOpen(true)}
                  disabled={busy}
                >
                  <Undo2 className="h-4 w-4" /> Desfazer pagamento
                </Button>
                <Button type="button" variant="outline" onClick={onClose}>
                  Fechar
                </Button>
              </div>
            ) : (
              <div className="flex gap-2 pt-1">
                <Button type="submit" className="flex-1" disabled={busy || !account}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  Confirmar
                </Button>
                <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
                  Cancelar
                </Button>
              </div>
            )}

            {payment && (
              <p className="text-center text-[10px] text-muted-foreground">
                Confirmado em {new Date(payment.paid_at).toLocaleString("pt-BR")}
                {payment.received_on ? ` · recebido em ${formatDateBR(payment.received_on)}` : ""}
              </p>
            )}
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={undoOpen}
        onOpenChange={setUndoOpen}
        title="Desfazer pagamento?"
        description={`${client.name} · ${monthLabel(month)} · ${brl(payment?.amount)}. O registro será removido e a referência volta para Pendente.`}
        confirmLabel="Desfazer"
        destructive
        onConfirm={undo}
      />
    </>
  );
}

export function PaymentMonthBadge({ month, overdue }: { month: string; overdue?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <Badge tone={overdue ? "danger" : "neutral"}>{monthLabel(month)}</Badge>
      <span className="text-[11px] text-muted-foreground">
        vence {dueDate({ due_day: 1 }, month)?.slice(8)}
      </span>
    </div>
  );
}

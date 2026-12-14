import { useMemo, useState } from "react";
import { Check, Loader2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button, Dialog, DialogContent, DialogHeader, DialogTitle, Input, Label, InputSelect } from "@/components/ui";
import type { Client } from "@/lib/types";
import { brl, monthLabel, parseMoney, todayISO, toneClasses } from "@/lib/format";
import { confirmBatchPayments, useDatabase } from "@/lib/store";
import { defaultPaymentAccount } from "@/lib/derive";
import { cn } from "@/lib/utils";

export function BatchPaymentDialog({
  clients,
  month,
  onClose,
  onDone,
}: {
  clients: Client[];
  month: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const db = useDatabase();
  const accounts = db.accounts.map((account) => account.name);
  const [account, setAccount] = useState(defaultPaymentAccount(accounts));
  const [receivedOn, setReceivedOn] = useState(todayISO());
  const [amounts, setAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(clients.map((client) => [client.id, String(client.value).replace(".", ",")])),
  );
  const [accountsByClient, setAccountsByClient] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const total = useMemo(
    () => clients.reduce((sum, client) => sum + (parseMoney(amounts[client.id] ?? "0") ?? 0), 0),
    [clients, amounts],
  );

  function submit() {
    setError("");
    const entries = clients.map((client) => ({
      clientId: client.id,
      account: accountsByClient[client.id] ?? account,
      amount: parseMoney(amounts[client.id] ?? ""),
    }));
    if (entries.some((entry) => entry.amount === null)) return setError("Há um valor inválido na lista.");
    setBusy(true);
    try {
      confirmBatchPayments({
        clients,
        month,
        receivedOn,
        entries: entries.map((entry) => ({ ...entry, amount: entry.amount as number })),
      });
      toast.success(`${clients.length} pagamento${clients.length === 1 ? "" : "s"} confirmado${clients.length === 1 ? "" : "s"}.`);
      onDone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-w-xl gap-0 overflow-hidden p-0">
        <div className="border-b bg-primary/5 px-4 py-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm">
              <span className="grid h-7 w-7 place-items-center rounded-md bg-primary/10 text-primary">
                <Check className="h-4 w-4" />
              </span>
              Confirmar {clients.length} pagamento{clients.length === 1 ? "" : "s"}
            </DialogTitle>
          </DialogHeader>
          <p className="mt-1 text-xs text-muted-foreground">
            Referência <span className="capitalize">{monthLabel(month)}</span> · total{" "}
            <strong className="text-foreground">{brl(total)}</strong>
          </p>
        </div>

        <div className="max-h-[52dvh] overflow-y-auto px-4 py-3">
          <div className="flex flex-wrap items-end gap-2 rounded-xl border bg-muted/30 p-3">
            <div className="min-w-0 flex-1">
              <Label htmlFor="batch-account">Conta padrão</Label>
              <InputSelect
                id="batch-account"
                className="mt-1 h-9 text-xs"
                value={account}
                onChange={(event) => {
                  setAccount(event.target.value);
                  setAccountsByClient({});
                }}
              >
                {accounts.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </InputSelect>
            </div>
            <div className="min-w-0 flex-1">
              <Label htmlFor="batch-date">Recebimento</Label>
              <Input
                id="batch-date"
                type="date"
                max={todayISO()}
                value={receivedOn}
                onChange={(event) => setReceivedOn(event.target.value)}
                className="mt-1 h-9 text-xs"
              />
            </div>
          </div>

          <ul className="mt-3 divide-y divide-border/60">
            {clients.map((client) => (
              <li key={client.id} className="flex items-center gap-2 py-2">
                <span
                  className={cn(
                    "grid h-8 w-8 shrink-0 place-items-center rounded-lg border text-[10px] font-bold",
                    toneClasses(client.name),
                  )}
                >
                  {client.name.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold">{client.name}</p>
                  <p className="text-[10px] text-muted-foreground">
                    {client.tab} · dia {client.due_day}
                  </p>
                </div>
                <InputSelect
                  aria-label={`Conta de ${client.name}`}
                  className="h-8 w-24 text-[11px]"
                  value={accountsByClient[client.id] ?? account}
                  onChange={(event) =>
                    setAccountsByClient((prev) => ({ ...prev, [client.id]: event.target.value }))
                  }
                >
                  {accounts.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </InputSelect>
                <Input
                  aria-label={`Valor de ${client.name}`}
                  inputMode="decimal"
                  value={amounts[client.id] ?? ""}
                  onChange={(event) =>
                    setAmounts((prev) => ({ ...prev, [client.id]: event.target.value }))
                  }
                  className="h-8 w-20 px-2 text-right text-xs font-semibold tabular-nums"
                />
              </li>
            ))}
          </ul>

          {error && (
            <p role="alert" className="mt-2 rounded-lg bg-danger/10 px-3 py-2 text-xs font-medium text-danger">
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t px-4 py-3">
          <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Wallet className="h-3.5 w-3.5" /> {brl(total)}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
              Cancelar
            </Button>
            <Button size="sm" onClick={submit} disabled={busy}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              Confirmar todos
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

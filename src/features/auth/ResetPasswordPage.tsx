import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, Input, Label } from "@/components/ui";
import { resetPassword } from "@/lib/auth";

export function ResetPasswordPage() {
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const message = await resetPassword(email, password);
    if (message) return setError(message);
    toast.success("Senha atualizada neste dispositivo.");
    nav("/login", { replace: true });
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4 app-bg">
      <Card className="w-full max-w-md p-6">
        <Link
          to="/login"
          className="mb-5 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Voltar para o login
        </Link>
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary">
          <KeyRound className="h-5 w-5" />
        </span>
        <h1 className="mt-3 font-display text-xl font-bold">Redefinir senha</h1>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          A conta é local: confirme o e-mail cadastrado e escolha uma nova senha.
        </p>
        <form onSubmit={submit} className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="reset-email">E-mail cadastrado</Label>
            <Input
              id="reset-email"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="voce@exemplo.com"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reset-password">Nova senha</Label>
            <Input
              id="reset-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="mínimo de 6 caracteres"
            />
          </div>
          {error && (
            <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-xs font-medium text-danger">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full">
            Salvar nova senha
          </Button>
        </form>
      </Card>
    </div>
  );
}

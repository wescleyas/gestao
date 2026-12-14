# Gestão

Painel de clientes, mensalidades e relatórios reconstruído a partir do sistema original, com foco em uso diário no computador e no celular.

- **Site (GitHub Pages):** https://wescleyas.github.io/gestao/
- **APK Android:** https://github.com/wescleyas/gestao/releases/latest
- **Repositório:** https://github.com/wescleyas/gestao

## Como rodar

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # gera dist/ e valida os tipos
npm run lint     # só a checagem de tipos
npm run site     # build + publica em docs/ (fonte do GitHub Pages)
npm run apk      # build + gradle assembleRelease (APK assinado)
```

> No Windows, use `npm.cmd` se o PowerShell bloquear `npm.ps1`. O APK exige JDK 21+ e o Android SDK com a plataforma 37.

Conta de demonstração: `demo@gestao.app` / `gestao123` — ou clique em **Explorar com dados de demonstração**.

## Publicação

O site é 100% estático: `npm run site` compila em `dist/` e espelha em `docs/`, que é a pasta servida pelo GitHub Pages na branch `main`. Não existe servidor Node em produção — abrir a URL publicada é o suficiente, o `npm run dev` não precisa estar ativo.

O APK é gerado a partir do mesmo bundle (Capacitor), roda offline com os dados no próprio aparelho e assina com a chave em `android/gestao-release.jks` (alias `gestao`, senha `gestao2026`). **Mantenha esse arquivo**: só com a mesma chave um APK novo instala por cima do anterior sem perder os dados.

Para lançar uma versão nova:

1. Suba `version` no `package.json` (o Gradle lê daí o `versionName` e o `versionCode`).
2. `npm run site && git add docs && git commit -m "site 2.2.0" && git push` — o GitHub Pages publica em cerca de um minuto.
3. `npm run apk` gera `android/app/build/outputs/apk/release/app-release.apk`; `gh release create v2.2.0 <apk> --title "Gestão 2.2.0"` publica o arquivo.

Build automático (opcional): `ci/android-apk.yml` já compila e anexa o APK quando uma tag `v*` é enviada. Ele não está em `.github/workflows/` porque o token do `gh` desta máquina não tem o escopo `workflow`. Para ativar:

```bash
gh auth refresh -s workflow
mkdir -p .github/workflows && git mv ci/android-apk.yml .github/workflows/android.yml
git commit -m "Ativa build de APK no GitHub Actions" && git push
```

O app instalado avisa sobre versões novas em **Ajustes → Atualizações**, comparando a própria versão com a última release do GitHub.


## O que tem

- **Início** — recebido no mês, a receber, atrasos, vencimentos de hoje/amanhã, evolução de 6 meses, progresso e maiores mensalidades.
- **Cadastro** — duas carteiras (Clientes e Victor 2), busca, filtros por app/servidor/situação, ordenação, seleção múltipla, edição e exclusão com desfazer. Cada cliente aceita **até 4 servidores** e vários apps com MAC/chave.
- **Pagamentos** — referência mensal, visão por carteira, confirmação individual ou em lote, adiantamento de meses, conta (Mercado Pago/PicPay), data de recebimento, alteração do dia de vencimento em atraso e desfazer.
- **Relatórios** — KPIs, período configurável, previsto × recebido, receita por mês/carteira/conta, atrasos por faixa, lista de clientes e exportação em PDF.
- **Pesquisa** — busca global em nome, carteira, app, servidores, MAC, chave e observações.
- **Catálogo** — apps e servidores com contagem de uso.
- **Backup** — Excel no mesmo layout do sistema original (abas por carteira, Apps e Codigos, Apoio, Pagamento Mensal, Historico de Pagamentos), JSON completo, importação com prévia (mesclar/substituir) e **sincronização com planilha do OneDrive**.
- Tema claro/escuro, leitura confortável, paleta de comandos (`Ctrl/⌘ + K`) e layout responsivo (sidebar no desktop, barra inferior no celular).

Os dados ficam no `localStorage` do navegador. Use o backup JSON/Excel ou o OneDrive para transportar a base.

## OneDrive em tempo real

A planilha vinculada passa a ser a base compartilhada: o app envia cada alteração para o mesmo `.xlsx` e consulta o arquivo a cada 45 segundos para trazer edições feitas no OneDrive. O vínculo é feito em **Backup → Planilha do OneDrive como base**.

Como o app é uma SPA sem servidor, a autenticação usa OAuth 2.0 com PKCE público e Microsoft Graph. É necessário um registro de aplicativo no Microsoft Entra ID:

1. **Microsoft Entra ID → Registros de aplicativo → Novo registro** (contas pessoais e corporativas).
2. **Autenticação → Adicionar plataforma → Aplicativo de página única (SPA)** com a URI:
   `http://localhost:5173/backup` (e a URI de produção equivalente).
3. **Permissões da API → Microsoft Graph → Permissões delegadas → `Files.ReadWrite`** e conceda consentimento.
4. Copie o **ID do aplicativo (cliente)** e cole no campo da tela de Backup. Clique em **Conectar OneDrive**, autorize, e escolha a planilha pela busca ou por um link compartilhado (`1drv.ms`, `onedrive.live.com`, SharePoint).

Observações técnicas:

- O token fica somente neste dispositivo; nenhum servidor intermediário recebe os dados.
- O envio usa upload simples do Graph (arquivos até 4 MB — o backup normal fica bem abaixo disso).
- A atualização “em tempo real” é feita por envio com debounce de ~1,5 s e consulta periódica enquanto a aba estiver aberta. Webhooks do Graph exigem um endpoint público, que não existe em uma build estática.
- Ao vincular, o conteúdo da planilha substitui a base local. Exporte um backup antes se necessário.
- Desvincular mantém a base local intacta e interrompe o envio automático.

## Estrutura

```
src/
  components/layout/   AppShell, paleta de comandos, lembretes
  components/ui.tsx    primitivas (Radix + Tailwind)
  features/            páginas e diálogos por domínio
  lib/                 tipos, store local, regras de negócio, Excel, PDF, OneDrive
```

O projeto original em `../lovable-original` é apenas referência e não é alterado por esta aplicação.

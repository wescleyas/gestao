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

O app instalado avisa sobre versões novas em **Ajustes → Atualizações**, comparando a própria versão com a última release do GitHub. Além disso, ao abrir o app no celular, uma faixa discreta acima da barra inferior informa a versão nova com o botão **Atualizar** e o botão de dispensar; o aviso reaparece na próxima abertura enquanto a atualização não for instalada. A checagem acontece na abertura e ao voltar do segundo plano, sem aviso quando o aparelho está sem conexão.

No APK, **Atualizar** faz tudo dentro do próprio app: o plugin nativo `AppUpdater` baixa o `.apk` pelo DownloadManager, mostra o progresso num diálogo (porcentagem e MB) e abre o instalador do Android com o arquivo baixado (FileProvider + `ACTION_VIEW`, permissão `REQUEST_INSTALL_PACKAGES`). Na primeira vez o Android pede para permitir instalar apps desta fonte; o app abre a tela de permissão e retoma o download sozinho quando o usuário volta. O usuário só confirma a atualização na janela do sistema, instalando por cima da versão anterior sem perder dados. No navegador (site), o botão continua abrindo o download do APK.


## O que tem

- **Início** — recebido no mês, a receber, atrasos, vencimentos de hoje/amanhã, evolução de 6 meses e progresso. Em Vencem hoje e Vencem amanhã, cada cliente mostra a carteira (Clientes ou Victor 2) antes do valor. Clicar em um cliente abre o pagamento na hora, sem trocar de tela.
- **Cadastro** — duas carteiras (Clientes e Victor 2), busca, filtros por app/servidor/situação, ordenação, seleção múltipla, edição e exclusão com desfazer. Cada carteira tem busca, filtros e ordenação próprios: o que muda em Clientes não aparece em Victor 2. Ficam guardados ao trocar de carteira, navegar entre telas e reabrir o app, e só saem em **Limpar**. Tabela com Cliente, Dia, Apps e Valor — sem coluna de situação (sem dia cadastrado já significa inativo) e sem coluna de servidor (os servidores aparecem no cadastro completo ao tocar no cliente); ações no menu de três pontos. No celular a tabela mantém os mesmos títulos de coluna, o nome do app aparece por inteiro na coluna Apps (a coluna Cliente cede alguns pixels para isso) e clicar em Cliente ou Dia ordena em ordem crescente/decrescente — nos dois tamanhos de tela. Todos os filtros (busca, status, Apps, servidor) têm a mesma altura compacta. No formulário de criar/editar cliente, no desktop, Nome, Carteira, Dia, Valor e Situação ficam na mesma linha horizontal ocupando 100% da largura; no celular ficam em duas linhas proporcionais. O campo de valor se chama **Valor (R$)** em qualquer tela. Em Apps e códigos, MAC e Chave têm ícone de copiar rápido e a linha do MAC começa alinhada à estrela do aplicativo, sem recuo. Cada cliente aceita **até 4 servidores** e vários apps com MAC/chave.
- **Pagamentos** — referência mensal, visão por carteira, confirmação individual ou em lote, adiantamento de meses, conta (Mercado Pago/PicPay), data de recebimento, alteração do dia de vencimento em atraso e desfazer. Tabela com Cliente, Dia, Valor e Situação (Pago / Pend. / Inativo), filtros com busca e situação independentes por carteira. No celular a tabela mantém os mesmos títulos de coluna do desktop, com a situação em etiqueta compacta; o filtro de situação (Todos / Pend. / Pagos / Inativos) usa fonte menor, proporcional ao restante da tela; clicar em Cliente ou Dia no cabeçalho ordena em ordem crescente/decrescente. Ao abrir um cliente pela Pesquisa ou pelos Lembretes e fechar/confirmar o pagamento, o app volta ao painel de origem na mesma posição de rolagem.
- **Relatórios** — KPIs, período configurável, previsto × recebido, receita por mês/carteira/conta, atrasos por faixa, lista de clientes e exportação em PDF. No celular, os 4 blocos informativos usam fonte compacta para o conteúdo caber por inteiro, e o cabeçalho mantém em uma única linha (até 100% da largura) a carteira, o mês/ano e os botões de Lista de clientes e PDF — estes dois só com ícone. O bloco "Próximos vencimentos" foi removido por exibir dados desatualizados. Na lista de atrasos, confirmar o pagamento acontece sobre o próprio relatório e a tela volta à mesma posição.
- **Pesquisa** — busca global em nome, carteira, app, servidores, MAC, chave e observações. No resultado, cada aplicativo mostra MAC e Chave um embaixo do outro, em caixas afastadas, com ícone de copiar rápido próprio (o mesmo da ficha do cliente). Na ficha do cliente, MAC e Chave também ficam em caixas separadas com o copiar rápido mais afastado entre eles, evitando tocar no ícone errado.
- **Catálogo** — apps e servidores com contagem de uso.
- **Backup** — Excel no mesmo layout do sistema original (abas por carteira, Apps e Codigos, Apoio, Pagamento Mensal, Historico de Pagamentos), JSON completo, importação com prévia (mesclar/substituir) e **sincronização com planilha do OneDrive**.
- **Nuvem** — conta com e-mail e senha: a mesma carteira em qualquer dispositivo, sincronizada em tempo real. Sem planilha, sem fonte de dados para configurar.
- Tema claro/escuro, leitura confortável, paleta de comandos (`Ctrl/⌘ + K`) e layout responsivo (sidebar no desktop, barra inferior no celular).

## Conta e sincronização

A carteira vive no dispositivo (abre offline) e é espelhada na conta: uma linha por usuário no backend que o sistema original já usava. Cada registro leva `updated_at` e as exclusões viram tombstones, então dois aparelhos podem editar sem um sobrescrever o outro. A propagação é instantânea por broadcast (canal Realtime) com consulta de segurança a cada 5 s.

- **Conta nova começa vazia.** A base de exemplo do painel só existe no modo demonstração.
- **Aparelho novo** entra com e-mail e senha e recebe a carteira da conta.
- **Trazer carteira antiga da conta** importa as tabelas do sistema original (`clients`, `client_apps`, `monthly_payments`, `apps`, `servers`) uma única vez.
- A opção "Este dispositivo" mantém uma conta local, sem nuvem, para quem quer os dados só naquele navegador.

## OneDrive em tempo real (opcional)

A planilha vinculada passa a ser a base compartilhada: o app envia cada alteração para o mesmo `.xlsx` (cerca de 1 segundo após a mudança) e consulta o arquivo a cada 20 segundos para trazer edições feitas no OneDrive. Cada envio reescreve o arquivo inteiro a partir do app — abas por carteira (inclusive vazias, com cabeçalhos), Apps e Codigos, Apoio (servidores, aplicativos e contas), Pagamento Mensal e Historico de Pagamentos — então incluir ou excluir clientes, apps, servidores, contas, pagamentos ou abas na planilha reflete exatamente o estado do aplicativo. Alterações locais feitas durante um envio ou download são preservadas e reenviadas. O vínculo é feito em **Nuvem → Planilha do OneDrive**. A sincronização entre dispositivos por conta não depende disto.

Como o app é uma SPA sem servidor, a autenticação usa OAuth 2.0 com PKCE público e Microsoft Graph. É necessário um registro de aplicativo no Microsoft Entra ID:

1. **Microsoft Entra ID → Registros de aplicativo → Novo registro** (contas pessoais e corporativas).
2. **Autenticação → Adicionar plataforma → Aplicativo de página única (SPA)** com a URI exata da página do app (sem `#`), cadastrando as duas formas — com e sem barra final:
   `http://localhost:5173/` e `http://localhost:5173` em desenvolvimento; `https://wescleyas.github.io/gestao/` e `https://wescleyas.github.io/gestao` no site; `https://localhost/` e `https://localhost` no APK.
3. **Permissões da API → Microsoft Graph → Permissões delegadas → `Files.ReadWrite`** e conceda consentimento.
4. Copie o **ID do aplicativo (cliente)** e cole no campo da tela de Nuvem. Clique em **Conectar OneDrive**, autorize, e escolha a planilha pela busca ou por um link compartilhado (`1drv.ms`, `onedrive.live.com`, SharePoint).

Sobre links compartilhados: o arquivo do OneDrive é privado, então o link só abre para uma conta Microsoft autorizada. O app resolve o link pelo Graph (`/shares`) e usa o drive de origem do item — por isso links pessoais, de pasta compartilhada e do SharePoint funcionam depois de conectar. Link sem acesso para a conta conectada (ou expirado) é recusado com a mensagem correspondente; nesse caso peça um link de “Qualquer pessoa com o link” ou conecte a conta dona do arquivo.

Sem conectar a conta Microsoft, o link ainda serve para **baixar** a planilha: o app abre o link com `?download=1`, o OneDrive entrega o `.xlsx` no navegador (a resposta não tem CORS, então o app não lê os bytes sozinho) e o arquivo é carregado em **Importar planilha Excel**. No APK o botão copia esse link de download para abrir no navegador do celular.

Erros de conexão são exibidos com o código AADSTS traduzido para a ação que resolve: URI de redirecionamento fora do registro (AADSTS50011/500113), aplicativo cadastrado como “Web” em vez de SPA (AADSTS9002326), client ID incorreto (AADSTS700016) ou falta de consentimento (AADSTS65001). O último erro fica gravado no painel até ser limpo, em vez de sumir na navegação.

Observações técnicas:

- O token fica somente neste dispositivo; nenhum servidor intermediário recebe os dados.
- O envio usa upload simples do Graph (arquivos até 4 MB — o backup normal fica bem abaixo disso).
- A atualização “em tempo real” é feita por envio com debounce de ~1 s e consulta periódica a cada 20 s enquanto a aba estiver aberta (além de ao voltar o foco/visibilidade ou recuperar a conexão). Webhooks do Graph exigem um endpoint público, que não existe em uma build estática.
- Ajustes internos (como datas de última sincronização) não disparam envio; só mudanças reais em clientes, apps, pagamentos, catálogo ou contas marcam a planilha como pendente. O envio pendente sobrevive a recarregar o app, os envios são serializados (uma alteração feita durante um envio é reenviada em seguida) e um download remoto não sobrescreve uma alteração local feita no meio do processo.
- Ao vincular, o conteúdo da planilha substitui a base local. Exporte um backup antes se necessário.
- Desvincular uma planilha é discreto e pede confirmação: a carteira volta ao estado inicial (sem clientes, pagamentos ou histórico), a conta Microsoft continua conectada e o arquivo no OneDrive não é alterado. Em sessão de conta na nuvem, a carteira da conta também é esvaziada para não reaparecer em outro aparelho.

## Estrutura

```
src/
  components/layout/   AppShell, paleta de comandos, lembretes
  components/ui.tsx    primitivas (Radix + Tailwind)
  features/            páginas e diálogos por domínio
  lib/                 tipos, store local, regras de negócio, Excel, PDF, OneDrive
```

O projeto original em `../lovable-original` é apenas referência e não é alterado por esta aplicação.

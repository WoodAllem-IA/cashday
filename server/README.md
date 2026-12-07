# Servidor do CashDay (Railway)

Guarda os dados no Postgres (com backups automáticos), guarda fotos e documentos
e roda o robô de cobrança pela Evolution API.

1. Railway: New Project > Deploy from GitHub repo > `WoodAllem-IA/cashday`.
2. No projeto: Create > Database > PostgreSQL.
3. No serviço `cashday` > Variables:
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`
   - `APP_SENHA` = a senha do administrador (entra com o usuário `admin`)
   - `ADMIN_USUARIO` (opcional) = troca o nome do usuário do administrador
   - `ADMIN_NOME` (opcional) = seu nome para a saudação "Olá, Senhor ..."
   - `EVOLUTION_URL` e `EVOLUTION_APIKEY` (a chave global, `AUTHENTICATION_API_KEY` da Evolution), para o envio automático
   - `EVOLUTION_INSTANCIA` (opcional) = instância já conectada que o administrador quer continuar usando
   - `HORARIO_COBRANCA` (opcional) = horário padrão, ex.: `09:00`, para a conta que ainda não escolheu o dela
   - `ENVIO_AUTOMATICO` (opcional) = `sim` ou `nao`, padrão para a conta que ainda não ligou nem desligou o envio
   - `WHATSAPP_TESTE` (opcional) = WhatsApp do administrador com DDD, para o botão "Mandar teste"

Abra o app pelo endereço do Railway: ele já sabe onde está o servidor e só pede a senha uma vez.
Cada conta liga ou desliga o próprio envio automático em Ajustes > WhatsApp e envio automático; o horário só
fica liberado com o envio ligado. `HORARIO_COBRANCA` e `ENVIO_AUTOMATICO` não travam mais a escolha das contas.
4. Settings > Networking > Generate Domain.
5. No app: Ajustes > Nuvem (Railway), cole o endereço e a senha.

## Usuários

O administrador entra com o usuário `admin` (ou o de `ADMIN_USUARIO`) e a senha de `APP_SENHA`. Em Ajustes > Administração ele vê quantos usuários existem, cadastra novos, troca a senha e bloqueia. Cada usuário vê só os próprios clientes.

Cada usuário troca a própria senha em Ajustes > Sua conta > Trocar senha (os outros aparelhos dele precisam entrar de novo). O botão **Sair** fica no topo do app.

### Segurança do login
- **Senhas:** pelo menos 8 caracteres, com letras e números. Senhas comuns (`12345678`, `senha123`...) e senhas com o nome ou o usuário da pessoa são recusadas.
- **Tentativas erradas:** 5 erros seguidos no mesmo usuário travam o login dele por 15 minutos (30 erros no mesmo IP travam o IP). A contagem fica na memória do servidor, então reiniciar o servidor zera as travas.
- **Prazo do login:** vale 30 dias e se renova sozinho enquanto a pessoa usa o app. Quem ficar 30 dias sem abrir precisa entrar de novo.
- **Sair dos outros aparelhos:** em Ajustes, desconecta todos os outros aparelhos da conta. O administrador também pode desconectar um usuário (no app, em Ver usuários, ou no painel, no botão Desconectar).
- A `APP_SENHA` assina todos os logins: trocar essa senha no Railway desconecta todo mundo. Use uma senha longa (12 ou mais caracteres).

### Painel do administrador

Abra `<endereço do Railway>/admin` no computador (ou toque em **Abrir painel do administrador** em Ajustes). Só entra o administrador. O painel mostra:

- **Contas**: todas as contas com situação, WhatsApp, envio automático, clientes, valor na rua, atrasado, recebido no mês, envios de hoje e último acesso. Clique numa conta para ver os clientes, empréstimos, pagamentos e envios dela, trocar a senha ou bloquear.
- **Clientes**: os clientes de todas as contas numa tabela só, com busca e filtro de quem está atrasado.
- **Envios**: as últimas mensagens que o robô mandou, de todas as contas.

As colunas das tabelas ordenam com um clique no título. Os dados se atualizam sozinhos a cada minuto.

## WhatsApp de cada conta

Cada conta (o administrador e cada usuário) tem a própria instância na Evolution e conecta o próprio WhatsApp:
em Ajustes > WhatsApp e envio automático, toque em **Conectar pelo QR Code** e leia o código no celular
(WhatsApp > Aparelhos conectados > Conectar aparelho). A instância é criada sozinha na primeira vez, com o nome
`cashday-<usuário>`. O robô cobra os clientes de cada conta pelo WhatsApp dela, e espera enquanto ele estiver desconectado.

Com o WhatsApp conectado, os botões **Cobrar** e **Cobrar todos** continuam abrindo a mensagem para editar, mas
**Enviar no WhatsApp** manda direto pela Evolution, sem abrir o link do WhatsApp. O cliente cobrado assim não
recebe de novo do robô no mesmo dia.

## Cadastro pelo link

Em Clientes, o botão "Mandar link para o cliente se cadastrar" cria um link de uso único (vale 7 dias), no formato `/c/<código>`. O cliente abre, tira uma foto na hora e preenche nome completo, CPF, nascimento, WhatsApp, CEP e endereço (todos obrigatórios). O cadastro entra direto na conta de quem mandou o link, com a foto em "Fotos e documentos".

### Suporte com IA
Dentro do app (botão **?** no topo, ou Ajustes > Ajuda) o usuário tira dúvidas com um assistente da Claude, da Anthropic. Ele responde com base no manual `server/ajuda.md`. Quando mudar alguma função do app, atualize esse arquivo.
- **Ligar:** crie uma chave em console.anthropic.com (API Keys) e coloque em `ANTHROPIC_API_KEY` nas Variables do Railway. Sem a chave, o suporte aparece como "ainda não foi ligado".
- **Opcionais:** `SUPORTE_LIMITE_DIA` (perguntas por usuário por dia, padrão 40), `SUPORTE_MODELO` (padrão `claude-opus-5-5`) e `SUPORTE_WHATSAPP` (número com DDD de uma pessoa do suporte; aparece o botão "Falar com uma pessoa").
- **Privacidade:** a IA recebe só a conversa e o nome do usuário. Nunca recebe os clientes, os empréstimos nem os valores da conta. A conversa fica só no aparelho e some ao recarregar a página.
- **Custo:** cada pergunta é cobrada pela Anthropic, por uso. Acompanhe e coloque um limite de gasto no console da Anthropic.

## Assinatura e pagamento

Plano único de R$ 97/mês. O teste grátis de 30 dias é só para quem chega pelo link de um sócio (veja "Links de sócios" abaixo). O código fica em `server/pagamento.js`. Há dois jeitos de receber:
- **Pix manual (agora):** o cliente paga direto na chave Pix da sua empresa e você confirma no painel.
- **Pepper (Pix automático):** com `PEPPER_TOKEN` e `PEPPER_OFERTA` configuradas, o CashDay cria o Pix na Pepper e libera sozinho quando é pago. O Pix manual some.
- **Asaas (assinatura automática):** com `ASAAS_API_KEY` configurada, vale o Asaas (tem prioridade sobre os outros dois).

### Pepper: assinatura com Pix ou cartão (recomendado)
A Pepper cobra todo mês sozinha (cartão ou Pix) e avisa o CashDay a cada pagamento. Tem prioridade sobre o Pix avulso da Pepper e sobre o Pix manual.
1. Na Pepper, crie um produto do tipo **Assinatura**, com oferta **mensal de R$ 97**, Pix e cartão ativados, **sem período de teste** (o teste de 30 dias é do CashDay).
2. Copie o **link do checkout** dessa oferta e o **hash da oferta**.
3. Pepper > Configurações > API: copie o **token**. Gere o **Webhook Secret** (opcional para assinatura, mas deixe gerado).
4. Pepper > Integrações > **Webhooks**: nova integração com a URL `https://cashday.top/api/pepper`, versão **2.0**, marcando **Produto do tipo assinatura** (e transações, se quiser).
5. No Railway (Variables): `PEPPER_TOKEN`, `PEPPER_WEBHOOK_SECRET`, `PEPPER_OFERTA` (hash da oferta) e `PEPPER_CHECKOUT_URL` (link do checkout).
6. Como funciona: em Seu plano, "Assinar com Pix ou cartão" abre o checkout com `src=cashday<id da conta>` (e o e-mail). A cada `subscription.payment_success`, o servidor consulta `GET /transactions/{id}` na Pepper e só com `paid` libera 1 mês (uma vez por transação). A conta é achada por `src`, pela assinatura já ligada, pelo e-mail ou pelo CPF. Se nada bater, o pagamento aparece em **Pagamentos sem conta** no painel do administrador, para ligar à conta certa. `subscription.canceled` desliga a assinatura (a conta usa até o fim do período pago). Cancelar é pela Pepper.

### Pepper: Pix avulso (sem `PEPPER_CHECKOUT_URL`)
Código em `server/pepper.js`. Documentação da Pepper: docs.pepper.com.br.
1. Na Pepper, crie um **produto** "CashDay" e uma **oferta** de R$ 97 (pagamento único, Pix). Copie o **código (hash) da oferta**.
2. Pepper > Configurações > API: copie o **token** e, no campo **Webhook Secret**, clique em **Gerar token secreto** (aparece uma vez só).
3. No Railway (Variables):
   - `PEPPER_TOKEN`: o token da API
   - `PEPPER_OFERTA`: o hash da oferta de R$ 97
   - `PEPPER_WEBHOOK_SECRET`: o Webhook Secret
4. Não precisa cadastrar webhook no painel: cada Pix é criado com `webhook_url` = `https://<seu domínio>/api/pepper` (ou o valor de `PEPPER_WEBHOOK_URL`).
5. Como funciona: em Ajustes > Seu plano a pessoa coloca CPF/CNPJ e e-mail e toca em "Gerar Pix de R$ 97" (`POST /transactions`). Quando a Pepper avisa, o servidor confere a assinatura HMAC **e** consulta `GET /transactions/{hash}`; só com `paid` libera 1 mês (uma vez por cobrança). Com o QR code na tela, o app percebe o pagamento sozinho em segundos; "Já paguei, conferir" consulta a Pepper na hora.
6. Teste com um Pix de verdade antes de divulgar.

### Pix manual
1. No Railway (serviço > Variables), coloque:
   - `PIX_CHAVE`: a chave Pix da empresa (CNPJ só com números, e-mail, celular no formato +5511999998888, ou chave aleatória)
   - `PIX_NOME`: nome de quem recebe, como aparece no Pix (até 25 letras, sem acento)
   - `PIX_CIDADE`: cidade (até 15 letras, sem acento)
   - `PIX_WHATSAPP`: seu WhatsApp com DDD, para receber os comprovantes
2. No app, a pessoa vê o QR code e o copia e cola com R$ 97 e o identificador `CASHDAY<id da conta>`. Ao tocar em "Já paguei", abre o WhatsApp com a mensagem pronta para mandar o comprovante.
3. No painel do administrador aparece **Pagamentos para confirmar**. Confira o Pix na sua conta e clique em **Confirmar pagamento**: libera 1 mês a partir do fim do prazo atual (ou de hoje, se já venceu). Também dá para confirmar de dentro da conta.
4. Teste antes: crie uma conta em `/teste` e faça um Pix de verdade com o QR code para ver se cai na conta certa.

Quando passar para o Asaas, atualize a seção "Plano, teste grátis e pagamento" de `server/ajuda.md` (o manual do suporte com IA).

### Asaas

**Como funciona**
- A página de vendas (`/conheca`) leva para `/assinar` (o antigo `/teste` abre a mesma página), onde a pessoa cria a conta (nome, WhatsApp, usuário e senha) e já entra no app **sem teste**: ela vê o app, mas precisa assinar para usar. No máximo 3 contas por IP por hora.
- Links de sócios: `/convite/<código>` mostra "Você ganhou 30 dias grátis" com o cadastro embaixo. A conta criada por ele ganha o teste e fica marcada com o sócio (`usuarios.socio`). Os sócios são criados no `/admin`, aba **Sócios**, que mostra visitas, cadastros, quem está em teste, quem paga, conversão e receita de cada um. Desligar o link faz ele parar de dar o teste; os clientes antigos continuam marcados.
- No app, o aviso no topo e Ajustes > Seu plano mostram os dias que faltam. "Assinar" pede o CPF ou CNPJ, cria o cliente e a assinatura mensal no Asaas (Pix, boleto ou cartão, à escolha da pessoa) e abre a página de pagamento. A 1ª mensalidade vence no fim do teste.
- Quando o Asaas avisa que o pagamento caiu (webhook), a conta fica liberada até 1 mês depois do vencimento pago.
- Venceu sem pagar: 3 dias de tolerância. Depois disso a conta entra e vê tudo, mas não salva mudanças, não manda mensagens e o robô para de cobrar os clientes dela. Nada é apagado.
- Contas que já existiam e as criadas pelo administrador ficam **isentas**. No painel do administrador, dentro da conta: "Passar a cobrar" / "Deixar isento" e "Dar dias".

**Ligar (uma vez)**
1. Crie a conta em asaas.com e envie os documentos para aprovação.
2. No Asaas: Integrações > Chaves de API > gerar chave. Coloque em `ASAAS_API_KEY` nas Variables do Railway.
3. Invente um código comprido (ex.: 30 letras e números) e coloque em `ASAAS_WEBHOOK_TOKEN` no Railway.
4. No Asaas: Integrações > Webhooks > adicionar:
   - URL: `https://cashday.top/api/asaas`
   - Token de autenticação: o mesmo código do passo 3
   - Eventos de cobrança: pelo menos "Cobrança confirmada" (PAYMENT_CONFIRMED) e "Cobrança recebida" (PAYMENT_RECEIVED)
   - Fila de sincronização ativada, versão da API v3
5. Para testar antes com dinheiro de mentira: crie uma conta em sandbox.asaas.com, use a chave de lá e coloque `ASAAS_URL=https://api-sandbox.asaas.com/v3`. Depois troque pela chave de produção e apague `ASAAS_URL`.

**Opcionais:** `PLANO_VALOR` (padrão 97), `TESTE_DIAS` (padrão 30), `TOLERANCIA_DIAS` (padrão 3). Mudar o valor só vale para assinaturas novas; as que já existem mudam pelo painel do Asaas.

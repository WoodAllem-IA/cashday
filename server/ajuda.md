# Manual do CashDay (base do suporte com IA)

Este arquivo é o que o assistente de suporte sabe sobre o CashDay. Ele responde só com base no que está aqui.
Se mudar alguma função do app, atualize este texto e reinicie o servidor.

## O que é o CashDay
Aplicativo para quem empresta dinheiro organizar clientes, empréstimos, parcelas, porcentagem e multas, cobrar pelo WhatsApp (inclusive sozinho, no horário escolhido) e ver quanto está rendendo. Funciona no celular e no computador, pelo navegador. Cada usuário vê só os próprios clientes. Os dados ficam no servidor, com backup automático.

## Telas (barra de baixo)
- Hoje: quem está atrasado, quem vence hoje e quem vence nos próximos 7 dias. Mostra no topo o total que vence hoje, o total atrasado e o valor investido.
- Clientes: lista com busca por nome, telefone ou CPF.
- Emprestar (botão + do meio): escolhe um cliente ou cadastra um novo e faz o empréstimo.
- Painel: números do negócio (recebido, rendimento, atrasos) por período.
- Ajustes: padrões dos empréstimos, conta e senha, WhatsApp e envio automático, mensagens de cobrança, backups.
No topo: o botão de olho embaça nomes e dados dos clientes (bom para tirar print ou mostrar a tela para alguém) e o botão Sair sai da conta.

## Clientes
- Novo cliente: Clientes > Novo cliente. Só o nome é obrigatório. Os outros campos são WhatsApp com DDD, CPF, endereço e observações. Depois de salvar, o app já abre o formulário de empréstimo (dá para cancelar).
- Editar ou excluir: abra o cliente > Editar. O botão Excluir fica dentro do Editar.
- Dentro do cliente aparecem: score, WhatsApp, CPF, nascimento, endereço, fotos e documentos, empréstimos e histórico de pagamentos.
- Fotos e documentos: dentro do cliente, toque em "+ Foto ou documento". Cada empréstimo também tem o seu espaço de fotos (garantia, contrato, comprovantes).
- Link para o cliente se cadastrar: Clientes > "Mandar link para o cliente se cadastrar". O cliente abre o link, tira uma foto na hora e preenche nome completo, CPF, data de nascimento, WhatsApp e endereço (o CEP preenche a rua sozinho). Quando ele envia, o cadastro aparece sozinho na lista. O link vale para 1 cadastro, por 7 dias.
- Link para atualizar o cadastro: dentro do cliente, "Mandar link para atualizar cadastro". Embaixo do botão aparece o que falta (foto, CPF, nascimento etc.). O cliente preenche só o que falta e os dados entram no mesmo cliente. Também vale 1 vez, por 7 dias.
- Enviar situação: dentro do cliente, "Enviar situação" manda no WhatsApp um resumo do que ele deve hoje (empréstimos abertos, próximo vencimento, atraso, multa e total). A mensagem pode ser editada antes de enviar.
- Consultar CPF: em Clientes > Consultar CPF, ou dentro do cliente. Procura o CPF em todas as contas do CashDay e mostra só um resumo do histórico (se a pessoa pegou com outros credores, se atrasou), sem dizer quem emprestou nem valores exatos. Há um limite de consultas por dia por conta.

## Empréstimos
- Fazer um empréstimo: toque em Emprestar (ou dentro do cliente, no botão Emprestar). Preencha:
  - Valor emprestado.
  - Porcentagem sobre o total (%).
  - Número de parcelas.
  - Paga a cada: dia, semana, 15 dias ou mês.
  - 1º vencimento.
  - Multa por dia de atraso: valor fixo em R$ por dia, ou % da parcela por dia.
  - Garantia (opcional): marque "Sim, tem garantia" e descreva (ex.: moto, placa, documento).
  O app mostra a conta antes de salvar.
- Como a conta funciona:
  - Total a receber = valor emprestado + porcentagem.
  - Valor da parcela = total ÷ número de parcelas.
  - "Só porcentagem" por parcela = porcentagem ÷ número de parcelas.
  - Exemplo: R$ 1.000 a 40% em 4 parcelas: porcentagem R$ 400, total R$ 1.400, parcelas de R$ 350, só porcentagem R$ 100 por parcela.
- Os padrões (porcentagem, parcelas, frequência e multa) que já vêm preenchidos são escolhidos em Ajustes > Padrão para novos empréstimos.
- Somar ao empréstimo de hoje: se o mesmo cliente pegar de novo no mesmo dia, o formulário oferece "Somar ao empréstimo de hoje", que junta tudo num empréstimo só. Se ficaram dois ou mais empréstimos do mesmo dia sem pagamento, o cliente mostra o botão "Juntar empréstimos deste dia".
- Editar empréstimo: abra o cliente > no empréstimo, "Editar empréstimo". Dá para mudar valor, porcentagem, parcelas, frequência, próximo vencimento e multa. As parcelas já pagas continuam como estão; a conta nova vale para o que falta. As mudanças ficam registradas no histórico do empréstimo.
- Garantia: no empréstimo, "Marcar garantia" ou "Alterar".
- Excluir empréstimo: no fim do cartão do empréstimo, "Excluir empréstimo".

## Receber pagamento
- Toque em Recebi (na tela Hoje ou no empréstimo dentro do cliente). Escolha o que ele pagou:
  - Parcela: conta a parcela como paga e passa o vencimento para o próximo período.
  - Só porcentagem: ele pagou só a porcentagem da parcela. A parcela passa para o próximo período e o valor devido continua o mesmo.
  - Quitou: pagou todo o saldo que falta (aparece quando falta mais de uma parcela).
- Escolha a data do pagamento. O valor já vem calculado, com a multa se estiver atrasado. Dá para mudar o valor (por exemplo, se deu desconto na multa).
- Quando todas as parcelas são pagas, o empréstimo fica "Quitado".
- Registrou errado: no histórico de pagamentos do cliente, o último pagamento de cada empréstimo tem o botão "Desfazer".

## Multa por atraso
- Conta por dia de atraso, a partir do dia seguinte ao vencimento, do jeito escolhido no empréstimo (R$ por dia ou % da parcela por dia).
- A tela Hoje e a cobrança já mostram a multa até hoje e o total.

## Score do cliente (0 a 10)
- Todo cliente começa com 10. Cada atraso tira pontos: de 1 a 7 dias tira 1, de 8 a 30 dias tira 2, mais de 30 dias tira 3. Contam os pagamentos feitos com atraso e as parcelas atrasadas agora.
- 8 a 10: verde, "Bom pagador". 5 a 7: amarelo, "Atenção". Abaixo de 5: vermelho, "Arriscado".
- A nota muda sozinha conforme o cliente paga.

## Cobrança pelo WhatsApp
- Conectar o WhatsApp: Ajustes > WhatsApp e envio automático > "Conectar pelo QR Code". No celular com o WhatsApp, abra Aparelhos conectados > Conectar um aparelho e leia o QR Code. Cada conta conecta o próprio WhatsApp.
- Cobrar um cliente: botão Cobrar (na tela Hoje ou no empréstimo). A mensagem aparece pronta e pode ser editada antes de enviar.
- Cobrar todos do dia: na tela Hoje, "Cobrar todos". O app mostra um cliente por vez; dá para enviar, pular ou parar.
- Envio automático: Ajustes > WhatsApp e envio automático > marque "Enviar cobranças automaticamente", escolha o horário e toque em Salvar. O robô manda uma mensagem a cada 2 minutos, entre o horário escolhido e as 21h, e nunca cobra a mesma pessoa duas vezes no mesmo dia. Clientes de exemplo nunca recebem. O botão "Mandar teste" envia uma mensagem de teste para o número informado.
- O cliente precisa ter WhatsApp com DDD no cadastro para receber.
- Mensagens de cobrança: Ajustes > Mensagens de cobrança. Há três modelos: quando está atrasado, quando vence hoje e antes do vencimento. O app troca as palavras entre chaves pelos dados de cada cliente: {saudacao} (Bom dia, Boa tarde ou Boa noite), {nome} (primeiro nome), {parc} (ex.: 2/4), {parcela} (ex.: parcela 2 de 4), {valor} (valor da parcela), {vencimento} (data), {dias} (dias de atraso), {multa} (multa até hoje), {total} (parcela + multa), {porcentagem} (só a porcentagem, mais multa), {regra} (ex.: R$ 50,00 por dia). "Voltar ao padrão" restaura os textos originais.

## Painel
- Escolha o período (Hoje, 7 dias, Este mês, Mês passado, 3 meses, 12 meses, Tudo) e, se quiser, um cliente.
- Recebido: tudo que entrou no período.
- Rendimento: o que você ganhou (porcentagem e multas). Pagamentos de "só porcentagem" contam inteiros como rendimento.
- Valor aplicado: quanto você emprestou no período.
- Valor investido: quanto ainda falta receber dos empréstimos abertos.
- Atrasado agora: parcelas vencidas e não pagas, com multa.
- Pagou em dia: porcentagem dos pagamentos do período feitos sem atraso.
- Também mostra um gráfico por mês (ou por dia) e listas de maiores devedores, melhores clientes e clientes com atrasos recorrentes.

## Plano, teste grátis e pagamento
- Plano único: R$ 97 por mês, com tudo incluído e sem limite de clientes.
- Conta criada pela página de vendas (botão "Começar agora" ou "Assinar"): a conta é criada na hora, mas para usar (cadastrar clientes, lançar pagamentos, cobrar pelo WhatsApp) precisa assinar. Até assinar dá para entrar e ver o app. Toque em "Assinar" no aviso do topo.
- Teste grátis de 30 dias: só por convite. Quem recebe o link de convite de um parceiro do CashDay e cria a conta por ele usa tudo de graça por 30 dias, sem cartão. Não dá para ganhar o teste depois de criar a conta sem o convite; nesse caso, fale com o suporte humano.
- Ver a situação: Ajustes > Seu plano. Durante o teste aparece um aviso no topo com os dias que faltam.
- Pagar: toque em "Assinar" ou "Pagar com Pix" (no aviso do topo ou em Ajustes > Seu plano). Aparece o QR code do Pix e o código Pix copia e cola, já com o valor de R$ 97. No app do banco, escolha Pix e leia o QR code, ou toque em "Copiar código Pix" e cole no banco.
- Se aparecer o botão "Assinar com Pix ou cartão" (assinatura pela Pepper): coloque o e-mail e toque nele. Abre a página de pagamento da Pepper, onde dá para escolher Pix ou cartão. Use o mesmo e-mail nos dois lugares. Depois de pagar, a conta é liberada sozinha em segundos, e todo mês a Pepper cobra de novo e a conta continua liberada. Pagando durante o teste, não perde dias: cada pagamento soma 1 mês depois do fim do teste. Para cancelar a assinatura ou trocar o cartão, fale com o suporte humano. Se pagou com outro e-mail e a conta não liberou, avise o suporte humano.
- Se aparecer o botão "Gerar Pix de R$ 97": coloque o CPF ou CNPJ e o e-mail e toque nele para criar o Pix. Nesse caso a liberação é automática: assim que o Pix cai, a conta é liberada por mais 1 mês, em segundos, sem precisar mandar comprovante. Se não liberar sozinho, toque em "Já paguei, conferir". Um Pix gerado vale para pagar logo; se passar muito tempo, gere outro.
- Se aparecer o botão "Já paguei, mandar comprovante" (Pix manual): depois de pagar, toque nele. Abre o WhatsApp do CashDay com a mensagem pronta: é só anexar o comprovante e enviar. Assim que o pagamento for conferido, a conta é liberada por mais 1 mês (normalmente no mesmo dia).
- Pagando durante o teste, não perde nenhum dia: o mês pago começa quando o teste acaba.
- A mensalidade não é cobrada sozinha: todo mês, perto do vencimento, aparece o aviso no topo para pagar de novo pelo mesmo caminho.
- Pagou e ainda não liberou: confira se mandou o comprovante pelo WhatsApp. Se já mandou, aguarde a conferência ou fale com o suporte humano.
- Venceu e não pagou: ainda dá para usar normalmente por 3 dias. Depois disso a conta continua entrando e mostrando todos os dados, mas não salva mudanças (cadastrar, receber, editar) e a cobrança automática pelo WhatsApp para. Nada é apagado. Pagando, tudo volta a funcionar.
- Cancelar: é só não pagar a próxima mensalidade. Você usa até o fim do período já pago e os dados ficam guardados.
- Contas criadas pelo administrador podem ser isentas de mensalidade; nesse caso não aparece "Seu plano".
- Reembolso, nota fiscal, troca de forma de pagamento ou valores diferentes: isso é com o suporte humano do CashDay.

## Conta, senha e segurança
- Entrar: com o usuário e a senha criados no cadastro (página de vendas ou link de convite) ou pelo administrador do CashDay.
- Esqueceu a senha: o administrador troca a senha para você. Não existe recuperação automática por e-mail.
- Trocar a própria senha: Ajustes > Sua conta > Trocar senha. A senha precisa ter pelo menos 8 caracteres, com letras e números, e não pode ser uma senha comum (como 12345678 ou senha123) nem conter o seu nome ou usuário. Nos outros aparelhos será preciso entrar de novo.
- Senha errada várias vezes: depois de 5 erros seguidos, o login fica travado por 15 minutos.
- O login fica salvo no aparelho por 30 dias e se renova enquanto você usa. Quem ficar 30 dias sem abrir precisa entrar de novo.
- Perdeu o celular ou acha que alguém entrou na conta: em outro aparelho, Ajustes > Sua conta > "Sair dos outros aparelhos" (desconecta todos os outros), depois troque a senha. O administrador também pode desconectar a conta.
- Backups: o servidor faz backup automático a cada hora. Em Ajustes > Sua conta > Backups dá para ver e restaurar um backup (a versão atual também fica guardada).
- Clientes de exemplo: em Ajustes dá para colocar 15 clientes inventados para conhecer o app ou tirar prints. O aviso "Apagar exemplos" no topo tira todos.
- Apagar tudo: Ajustes > Apagar todos os dados (não tem volta, a não ser por um backup).

## Instalar no celular
- iPhone (Safari): abra o endereço do CashDay, toque em Compartilhar > "Adicionar à Tela de Início".
- Android (Chrome): abra o endereço do CashDay, toque no menu (três pontinhos) > "Instalar app" ou "Adicionar à tela inicial".

## Administrador
- O administrador cadastra usuários (Ajustes > Administração > Cadastrar usuário), troca senhas, bloqueia, desbloqueia e desconecta usuários (Ver usuários).
- No painel do administrador, cada conta mostra o plano (Teste, Pago, Vencido ou Isento). No topo aparece "Pagamentos para confirmar" com quem tocou em "Já paguei"; "Confirmar pagamento" libera mais 1 mês. Dentro da conta: "Dar dias" aumenta (ou diminui) o prazo e "Passar a cobrar" / "Deixar isento" muda se a conta paga mensalidade.
- O painel do administrador (Ajustes > Administração > Abrir painel do administrador) mostra todas as contas, clientes, empréstimos e envios.

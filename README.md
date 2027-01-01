# Fiado Anotado

[![Publicar](https://github.com/rcjrpaulo/fiado-anotado/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/rcjrpaulo/fiado-anotado/actions/workflows/deploy.yml)

**Acesse o site: [rcjrpaulo.github.io/fiado-anotado](https://rcjrpaulo.github.io/fiado-anotado/)**

Caderneta de fiado no celular para mercadinho, bar, salão, vendedora de porta em porta e quem vende para conhecidos. Anota compras e pagamentos, mostra o saldo de cada cliente, avisa o que venceu e prepara um lembrete gentil no WhatsApp com Pix.

Funciona sem internet, sem cadastro e sem servidor: tudo fica no aparelho de quem usa.

[![Página inicial](docs/screenshots/home.png)](https://rcjrpaulo.github.io/fiado-anotado/)

| Início | Anotar compra | Conta do cliente | Mensagem |
| :---: | :---: | :---: | :---: |
| <img src="docs/screenshots/dashboard.png" alt="Total a receber, atrasados e o que vence em 7 dias" height="360"> | <img src="docs/screenshots/entry.png" alt="Teclado grande somando 5,50 + 3" height="360"> | <img src="docs/screenshots/customer.png" alt="Saldo e compras em aberto de um cliente" height="360"> | <img src="docs/screenshots/message.png" alt="Lembrete pronto para o WhatsApp" height="360"> |

Os clientes dos prints são inventados.

## O que ele faz

- Clientes com telefone, limite e dia combinado para pagar. Busca sem acento.
- Compra com teclado grande e somador, pagamento total ou parcial, venda em até 36 parcelas.
- Extrato com saldo a cada linha e o que cada pagamento quitou, também em PDF com QR Code do Pix.
- Painel com total a receber, atrasados, vencimentos em 7 dias, recebido no mês e limite passado.
- Três mensagens que a pessoa pode mudar: lembrete, conta vencida e agradecimento.
- Fechamento do dia e do mês, com planilha CSV.
- PIN opcional para abrir o app.

O que ele **não** faz: calcular juros, confirmar Pix, negativar alguém, emitir nota fiscal ou juntar dois aparelhos na mesma caderneta.

## Destaques técnicos

- **Dinheiro em centavos inteiros**: o texto digitado vira centavos em um lugar só, e as parcelas sempre fecham com o total.
- **Saldo calculado, nunca guardado**: cada tela refaz a conta a partir dos lançamentos. Não há saldo para desencontrar.
- **Quitação explícita**: cada pagamento baixa primeiro o que vence antes, em uma função pura e testada com contas feitas à mão.
- **Nada some em silêncio**: lançamento errado é estornado e continua no extrato.
- **Leitura defensiva do que está guardado**: dado estragado não leva junto os registros bons, e dívida sem dono volta como "Cliente recuperado".
- **PIN com PBKDF2 e sal**, fora do backup. A tela diz a verdade: ele impede um curioso, não criptografa.
- **Privacidade verificada por teste**: o teste no Chrome falha se alguma requisição sair do site.
- **Sem framework e sem dependência em produção**: PDF, QR Code e Pix são gerados por código próprio, com Content-Security-Policy restritiva.
- **Testes** com cobertura mínima de 99% exigida no CI.

**Stack:** JavaScript (módulos ES), Node 22, `node:test`, c8, jsdom, puppeteer-core, ESLint, Prettier, Kotlin (pacote Android), GitHub Actions e GitHub Pages.

## Como rodar

Precisa de Node 22 ou mais novo.

```bash
npm ci            # instala as ferramentas de desenvolvimento
npm test          # testes de regra e de tela
npm run coverage  # os mesmos testes: falha abaixo de 99%
npm run build     # gera o site em dist/
npm run check     # confere links, SEO e CSP
npm run serve     # abre em http://localhost:8207/fiado-anotado/
npm run e2e       # testa no Chrome de verdade (precisa do Google Chrome instalado)
npm run images    # refaz os ícones a partir de src/assets/logo.svg
```

`SHOTS=pasta npm run e2e` guarda as capturas das telas, e `DOWNLOADS=pasta` guarda o PDF, a planilha e o backup gerados.

## Como publicar

No GitHub, em **Settings → Pages**, escolha **Source: GitHub Actions**. Cada push na `main` testa, gera e publica. VPS, Play Store e o resto do passo a passo estão em [docs/PUBLISHING.md](docs/PUBLISHING.md); os textos da loja, em [docs/play-store/listing.md](docs/play-store/listing.md).

## Como ligar a venda

A venda vem desligada, e assim tudo fica liberado. Para ligar, preencha no `site.config.json` o e-mail de contato, os dados de quem vende (exigidos pelo Decreto 7.962/2013) e a chave Pix ou o link de pagamento. Com a venda ligada, a versão gratuita guarda 15 clientes, com lançamentos à vontade; a completa custa R$ 24,90, uma vez só. Quem passa do limite nunca perde o acesso ao que já anotou. O pacote Android não mostra nada à venda.

## Manutenção

- **Leis**: os guias citam o Código de Defesa do Consumidor, o Código Civil, a LGPD e a Lei dos Juizados Especiais. As fontes e a data da consulta estão no [NOTES.md](NOTES.md). Vale reler uma vez por ano.
- **Formato guardado**: antes de mudar, leia `src/domain/state.js` e mantenha o teste que abre o formato antigo.
- **Código compartilhado**: `src/core`, `src/ui/kit`, `src/site`, `scripts` e `android` são iguais nos projetos irmãos.

As regras para pessoas e agentes de IA estão no [AGENTS.md](AGENTS.md); as de negócio, em [docs/agents/domain.md](docs/agents/domain.md).

## Aviso

O app é um controle feito por quem vende. Não é nota fiscal, não prova sozinho uma dívida e não substitui a orientação de um advogado.

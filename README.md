<div align="center">

<img src="assets/blackjack/rivo-banner.png" alt="Rivo" width="640">

**Bot de economia e jogos para Discord**

![Node.js](https://img.shields.io/badge/Node.js-%3E%3D%2020-339933?logo=nodedotjs&logoColor=white)
![discord.js](https://img.shields.io/badge/discord.js-v14-5865F2?logo=discord&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-CommonJS-F7DF1E?logo=javascript&logoColor=black)
![Licença](https://img.shields.io/badge/license-MIT-blue.svg)

</div>

## Sobre

O **Rivo** é um bot para Discord com economia própria baseada em **RCoins**. Os membros acumulam moedas com recompensas diárias, tarefas e transferências, e podem usá-las em jogos de aposta — Mines, Blackjack, pênaltis, corridas e duelos de cara ou coroa — tudo por meio de painéis interativos (botões, menus e reações) com persistência em arquivo.

Todos os comandos estão disponíveis de duas formas: **slash commands** (`/comando`) e **comandos por mensagem** com o prefixo `R` (`Rcomando`).

## Índice

- [Recursos](#recursos)
- [Requisitos](#requisitos)
- [Instalação](#instalação)
- [Configuração](#configuração)
- [Adicionando ao servidor](#adicionando-ao-servidor)
- [Comandos](#comandos)
- [Jogos e regras](#jogos-e-regras)
- [Economia](#economia)
- [Formato de valores](#formato-de-valores)
- [Armazenamento](#armazenamento)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Scripts](#scripts)
- [Tecnologias](#tecnologias)
- [Licença](#licença)

## Recursos

- 💰 **Economia RCoins** — saldo por usuário, recompensa diária, transferências com confirmação e ranking global ilustrado.
- 🎯 **Tarefas diárias** — cinco atividades por dia com bônus de 15.000 RCoins ao completar todas.
- 🎰 **Cinco jogos** — Mines, Blackjack, Pênalti, Corridas e Apostas (cara ou coroa), cada um com painel interativo.
- ⚡ **Slash commands e prefixo** — use `/mines aposta:1k bombas:3` ou `Rmines 1k 3`, como preferir.
- 💾 **Persistência local** — contas, partidas e transações em um único arquivo JSON, com escrita atômica e restauração dos temporizadores ao reiniciar.
- 🏦 **Tesouraria e taxa da casa** — 5% sobre os pôtes de corridas e apostas é recolhido para a conta do próprio bot.
- 🖼️ **Imagens geradas em tempo real** — ranking e mesa de Blackjack renderizados com os avatares dos membros.

## Requisitos

- [Node.js](https://nodejs.org/) 20 ou superior
- Uma aplicação de bot criada no [Discord Developer Portal](https://discord.com/developers/applications)
- [Git](https://git-scm.com/) para clonar o repositório

## Instalação

```sh
# Clone o repositório
git clone https://github.com/MyJhonDev/Rivo.git
cd Rivo

# Instale as dependências
npm install

# Crie o arquivo de ambiente a partir do modelo
cp .env.example .env
# edite o .env e defina o DISCORD_TOKEN

# Inicie o bot
npm start
```

Na primeira execução o bot registra os slash commands na aplicação e cria o arquivo `data/accounts.json`.

## Configuração

| Variável | Obrigatória | Padrão | Descrição |
| --- | --- | --- | --- |
| `DISCORD_TOKEN` | Sim | — | Token do bot, disponível em *Developer Portal → Bot → Token*. |
| `LOG_LEVEL` | Não | `info` | Nível de log: `debug`, `info`, `warn` ou `error`. |
| `ADMIN_ROLE_ID` | Não | — | ID do cargo autorizado a usar `/radd` e `/rremove`. Sem ele, esses dois comandos ficam desativados. |

O arquivo `.env` é ignorado pelo Git. Nunca compartilhe o token nem o envie para o repositório.

## Adicionando ao servidor

1. No *Developer Portal*, em **Bot**, habilite a intenção privilegiada **Message Content Intent** — necessária para os comandos por mensagem (`Rhelp`, `Rmines`, …).
2. Gere o link de convite com os escopos `bot` e `applications.commands`.
3. Conceda ao bot as permissões **Enviar mensagens**, **Inserir links** (embeds), **Adicionar reações**, **Ler o histórico de mensagens** e **Usar emojis externos**.
4. Para liberar os comandos administrativos (`/radd` e `/rremove`), defina `ADMIN_ROLE_ID` no `.env` com o ID do cargo autorizado. Para copiá-lo, ative o **modo desenvolvedor** no Discord (*Configurações do usuário → Avançado*), clique com o botão direito no cargo e escolha **Copiar ID do cargo**.

## Comandos

| Slash | Por mensagem | Descrição | Acesso |
| --- | --- | --- | --- |
| `/help` | `Rhelp` | Central de ajuda com menu por categorias. | Todos |
| `/atm [usuario]` | `Ratm [@usuário]` | Saldo e posição no ranking — seus ou de outra pessoa. | Todos |
| `/bal` | `Rbal` | Seu saldo de RCoins. | Todos |
| `/daily` | `Rdaily` | Recompensa diária de 100 a 1.000 RCoins, a cada 24 horas. | Todos |
| `/tarefas` | `Rtarefas` | Progresso das tarefas diárias e resgate da recompensa. | Todos |
| `/rpay usuario valor` | `Rpay @usuário valor` | Transferência de RCoins com confirmação das duas partes. | Todos |
| `/rank [pagina]` | `Rrank [página]` | Ranking global ilustrado, 5 posições por página. | Todos |
| `/mines aposta bombas` | `Rmines aposta bombas` | Inicia uma partida de Mines com 2 a 6 bombas. | Todos |
| `/bj valor` | `Rbj valor` | Inicia uma partida de Blackjack. | Todos |
| `/fut valor` | `Rfut valor` | Cobra um pênalti escolhendo esquerda, meio ou direita. | Todos |
| `/race valor limite` | `Rrace valor limite` | Cria uma corrida com entrada, participantes e sorteio. | Todos |
| `/bet jogador aposta` | `Rbet @usuário aposta` | Desafia alguém para uma aposta de cara ou coroa. | Todos |
| `/radd usuario valor` | — | Adiciona RCoins ao saldo de um usuário. | Cargo autorizado |
| `/rremove usuario valor` | — | Remove RCoins do saldo de um usuário. | Cargo autorizado |

Os comandos por mensagem não diferenciam maiúsculas de minúsculas: `RMINES`, `Rmines` e `rmines` são equivalentes.

## Jogos e regras

Cada usuário pode ter apenas **uma partida ativa por vez** entre Mines, Blackjack e Pênalti. A aposta é debitada no início e devolvida ou paga ao final, conforme o resultado.

### Mines — `/mines aposta:1k bombas:3`

Tabuleiro 5×5 com 2 a 6 bombas. Toque em uma casa para revelá-la: casas seguras ficam verdes e aumentam o prêmio; uma bomba encerra a partida com perda da aposta. Reaja com ✅ para retirar — antes de qualquer casa, a aposta é devolvida; depois de casas seguras, você recebe o prêmio acumulado.

O prêmio segue a probabilidade justa com **90% de retorno** (10% de vantagem da casa), arredondado para baixo.

### Blackjack — `/bj valor:1k`

Você recebe duas cartas e o crupiê, uma. Use os botões **Pedir** 🃏, **Dobrar aposta** 💰 ou **Parar** ✋; o botão **Como jogar?** exibe as regras completas. O crupiê compra até atingir 17. Vitória paga **2×** a aposta (lucro de 1×), empate devolve a aposta e estourar 21 perde a aposta.

### Pênalti — `/fut valor:1k`

Escolha **esquerda**, **meio** ou **direita**. Se o goleiro pular para outro canto, você ganha **1,5×** a aposta (lucro de 0,5×); caso contrário, perde a aposta.

### Corridas — `/race valor:1k limite:2`

Quem cria a corrida paga a entrada e já participa; os demais entram pelo botão 🏁. O prêmio é a soma das entradas, sorteado entre os participantes. O criador pode antecipar o sorteio pelo mesmo botão.

- `limite` aceita `0` (padrão: 2) ou qualquer valor de 2 a 20 participantes.
- São necessários pelo menos 2 participantes; caso contrário, a corrida é cancelada e as entradas devolvidas.
- Sem atingir o limite, o sorteio acontece automaticamente após 60 segundos.
- Uma **taxa de 5%** sobre o pote bruto vai para a tesouraria do bot.

### Apostas — `/bet jogador:@usuário aposta:1k`

Um cara ou coroa contra outro membro. Os dois precisam confirmar em até 60 segundos; sem confirmação, a aposta é cancelada e os valores devolvidos. O vencedor recebe o pote líquido, descontada a **taxa de 5%** para a tesouraria do bot. Ao desafiar o próprio Rivo, o bot aceita automaticamente se a tesouraria tiver saldo suficiente.

## Economia

| Mecânica | Valor / prazo |
| --- | --- |
| Recompensa diária (`/daily`) | 100 a 1.000 RCoins, a cada 24 horas |
| Recompensa de tarefas (`/tarefas`) | 15.000 RCoins ao completar as 5 tarefas do dia |
| Renovação das tarefas diárias | Meia-noite UTC |
| Taxa da casa (corridas e apostas) | 5% sobre o valor bruto |
| Prazo de confirmação do `/rpay` | 10 minutos |
| Prazo de confirmação do `/bet` | 60 segundos |

**Tarefas diárias:** resgatar o daily, consultar o saldo, jogar Pênalti, participar de uma corrida e enviar RCoins.

**RPay:** remetente e destinatário precisam confirmar a transferência. Ao enviar para o próprio Rivo, o bot confirma automaticamente, mas o remetente ainda precisa concluir.

## Formato de valores

Todas as apostas e transferências aceitam inteiros ou valores abreviados com `k`, `m`, `b` e `t`, com decimal opcional (`1k`, `1.2k`, `2,5m`, `1b`, `1t`). O valor é convertido para RCoins inteiros; entradas inválidas, que não resultem em um inteiro ou que excedam o limite seguro de `Number.MAX_SAFE_INTEGER` são recusadas.

## Armazenamento

Contas, partidas em andamento, corridas, apostas e pagamentos são persistidos em **`data/accounts.json`**, criado automaticamente na primeira execução e ignorado pelo Git. A escrita é atômica (arquivo temporário seguido de renomeação) e as operações são serializadas para evitar corrupção. Ao reiniciar, o bot restaura os temporizadores de corridas, apostas e pagamentos ativos.

> Em ambientes com reinícios frequentes, mantenha uma cópia de segurança periódica desse arquivo.

## Estrutura do projeto

```
Rivo/
├── assets/                  # Imagens dos painéis (Blackjack, Pênalti e ranking)
├── src/
│   ├── commands/            # Registro dos comandos, menu de ajuda, tarefas e administração
│   ├── config/              # Carregamento e validação das variáveis de ambiente
│   ├── core/                # Cliente Discord, logger, handlers de eventos e registro de slash commands
│   ├── database/            # Persistência de contas, partidas, corridas, apostas e pagamentos
│   ├── economy/             # Taxa da casa
│   ├── games/               # Mines, Blackjack, Pênalti, RPay e apostas (lógica e interface)
│   ├── races/               # Corridas (comandos, temporizadores e interface)
│   ├── rankings/            # Renderização do ranking em imagem
│   ├── utils/               # Parser de valores abreviados
│   └── index.js             # Ponto de entrada
├── .env.example             # Modelo de variáveis de ambiente
├── LICENSE                  # Licença MIT
├── package.json
└── README.md
```

## Scripts

| Script | Descrição |
| --- | --- |
| `npm start` | Inicia o bot. |
| `npm run dev` | Inicia o bot com reinício automático ao salvar arquivos. |
| `npm run check` | Verifica a sintaxe de todos os módulos. |

## Tecnologias

- [Node.js](https://nodejs.org/) — runtime
- [discord.js](https://discord.js.org/) v14 — integração com a API do Discord
- [dotenv](https://www.npmjs.com/package/dotenv) — carregamento das variáveis de ambiente
- [pureimage](https://www.npmjs.com/package/pureimage) — renderização 2D das imagens de ranking e Blackjack
- [DejaVu Fonts](https://dejavu-fonts.github.io/) — fonte embutida para a renderização

## Licença

Este projeto está licenciado sob a [Licença MIT](LICENSE): é livre para usar, copiar, modificar e distribuir, desde que o aviso de direitos autorais seja mantido. O software é fornecido como está, sem garantia de qualquer tipo.

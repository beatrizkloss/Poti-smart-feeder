<p align="center">
  <img src="public/assets/images/logo-poti.svg" alt="Logomarca Poti" width="200">
</p>

# Poti — Comedouro inteligente para gatos

O Poti é um protótipo baseado em Internet das Coisas (IoT) desenvolvido para auxiliar tutores no acompanhamento e no controle da alimentação de seus gatos durante períodos de ausência. Por meio da aplicação web, é possível consultar a quantidade de ração no pote, indicada em gramas, acompanhar o nível aproximado de ração no reservatório, solicitar seu fornecimento e programar horários de alimentação.

O projeto integra um comedouro físico controlado por ESP32, serviços em nuvem do Firebase e uma interface web responsiva. Foi desenvolvido como Trabalho de Conclusão de Curso em Sistemas de Informação na Universidade Veiga de Almeida (UVA), em 2026.

**Acesse a aplicação web** — [poti-comedouro.web.app](https://poti-comedouro.web.app/)

<p align="center">
  <img src="docs/images/prototipo-final.jpg" alt="Protótipo físico do Poti finalizado, com reservatório, comporta e pote de alimentação" width="580">
</p>
<p align="center"><em>Protótipo finalizado.</em></p>

## Funcionalidades

- Monitoramento da massa de ração no pote, em gramas.
- Indicação aproximada do nível do reservatório.
- Acionamento manual da comporta pelo painel web.
- Cadastro de até seis horários de alimentação com repetição diária ou em dias selecionados.
- Histórico dos quatro acionamentos mais recentes, manuais e agendados.
- Cadastro, autenticação e recuperação de senha do usuário.
- Gerenciamento do perfil e cadastro de até dois pets.

## Arquitetura do sistema

O ESP32 lê os sensores, controla o servomotor e comunica-se com o Firebase via Wi-Fi e HTTPS, utilizando a API REST do Realtime Database. A aplicação executa no navegador e acessa os serviços em nuvem por meio do SDK do Firebase. A troca de dados pelo banco permite controlar o comedouro a partir de outra rede.

![Diagrama da arquitetura geral, com aplicação web, Firebase e firmware ESP32](docs/images/arquitetura-geral.jpg)

| Serviço | Finalidade |
| --- | --- |
| Firebase Authentication | Autenticação do tutor e da identidade do dispositivo. |
| Firebase Realtime Database | Armazenamento e sincronização de leituras, pedidos, horários, histórico e perfis. |
| Firebase Hosting | Hospedagem da aplicação web. |

## Hardware e montagem

### Componentes e tecnologias utilizados

| Componente / tecnologia | Finalidade |
| --- | --- |
| ESP32 | Processamento das leituras, comunicação Wi-Fi e controle do comedouro. |
| Célula de carga reaproveitada de uma balança de cozinha | Medição da massa de ração presente no pote. |
| Módulo HX711 | Aquisição e conversão do sinal da célula de carga. |
| 3 sensores infravermelhos refletivos KY-033 | Detecção da presença de ração em diferentes alturas do reservatório. |
| Servomotor Hobbico CS-60 | Acionamento da comporta de liberação da ração. |
| C++ e Arduino IDE | Desenvolvimento e programação do firmware do ESP32. |

![Diagrama da arquitetura física e relações entre os sensores, o ESP32 e a comporta](docs/images/arquitetura-fisica.jpg)

O reservatório foi adaptado de um recipiente plástico com saída em formato de funil. Uma comporta de MDF ligada ao servomotor controla a passagem da ração, que cai no pote apoiado sobre o sistema de pesagem. Os sensores infravermelhos são fixados em três alturas do reservatório.

| Comporta e servomotor | Balança adaptada e HX711 | Sensores no reservatório |
| :---: | :---: | :---: |
| <img src="docs/images/comporta.jpg" alt="Comporta de MDF conectada ao servomotor" width="260"> | <img src="docs/images/balanca-adaptada.jpg" alt="Balança de cozinha adaptada com o HX711" width="260"> | <img src="docs/images/sensores-reservatorio.jpg" alt="Sensores infravermelhos posicionados no reservatório" width="260"> |

### Circuito elétrico

![Esquema elétrico do comedouro, elaborado no Fritzing](docs/images/circuito.jpg)

| Componente / sinal | Pino de sinal do ESP32 | Pino de alimentação do ESP32 |
| --- | --- | --- |
| HX711 — DT | GPIO 18 | 3V3 |
| HX711 — SCK | GPIO 19 | 3V3 |
| Servomotor — PWM | GPIO 23 | VIN |
| Sensor infravermelho superior | GPIO 25 | 3V3 |
| Sensor infravermelho intermediário | GPIO 26 | 3V3 |
| Sensor infravermelho inferior | GPIO 27 | 3V3 |

Todos os componentes compartilham a referência de terra (GND).

## Funcionamento do comedouro

### Sistema de pesagem

A célula de carga e o HX711 permitem acompanhar a massa de ração disponível no pote. Na inicialização, o ESP32 realiza a tara com o recipiente vazio. Durante o funcionamento, acumula cinco amostras disponíveis e calcula a média, convertendo o resultado para gramas.

O fator de calibração utilizado na versão final foi `-381821`, obtido com uma massa de referência aproximada de 300 g. A pesagem é utilizada para monitorar o alimento disponível.

### Nível do reservatório

Os três sensores são configurados como entradas digitais. O valor `0` indica detecção de ração e o valor `1` indica ausência de detecção.

| Sensor superior | Sensor intermediário | Sensor inferior | Nível |
| :---: | :---: | :---: | --- |
| 0 | 0 | 0 | Cheio |
| 1 | 0 | 0 | Médio |
| 1 | 1 | 0 | Baixo |
| 1 | 1 | 1 | Vazio |

Combinações fora dessa sequência são classificadas como leitura inconsistente. Os níveis representam faixas definidas pela altura dos sensores. A indicação de vazio pode coexistir com ração residual abaixo do sensor inferior.

### Alimentação manual e agendada

**Alimentação manual.** O botão *Servir agora* registra um pedido `pending` no Firebase quando o comedouro está disponível. O ESP32 tem 30 segundos para assumir o pedido, atualizando-o para `processing` antes de acionar a comporta. Após o fechamento, grava o estado `completed` e o histórico na mesma operação. Um pedido interrompido por reinicialização é registrado como `failed`.

**Alimentação agendada.** Os horários e dias de repetição são armazenados no Firebase. O ESP32 atualiza a programação periodicamente e compara os horários com seu relógio sincronizado pela internet (fuso de Brasília, UTC−3). Quando existe um horário correspondente, executa o ciclo e registra a alimentação com um identificador baseado na data e no minuto. A execução ocorre mesmo com a aplicação web fechada, com o dispositivo ligado e conectado.

Nos dois modos, o servomotor utiliza as posições de 45° para abertura e 77° para fechamento, com intervalo de abertura de 500 ms. O controle do tempo é realizado com `millis()`. Um novo ciclo aguarda o encerramento do anterior, e eventuais novas tentativas de registro no banco preservam o mesmo identificador da refeição.

<details>
<summary>Fluxogramas da alimentação manual e agendada</summary>

| Alimentação manual | Alimentação agendada |
| :---: | :---: |
| <a href="docs/images/fluxo-manual.jpg"><img src="docs/images/fluxo-manual.jpg" alt="Fluxograma da alimentação manual" width="390"></a> | <a href="docs/images/fluxo-agendado.jpg"><img src="docs/images/fluxo-agendado.jpg" alt="Fluxograma da alimentação agendada" width="390"></a> |

</details>

### Rotinas do firmware

O firmware foi desenvolvido em C++ na Arduino IDE. A rotina principal inicializa os componentes e executa continuamente o controle da comporta, a leitura dos sensores e a comunicação com o Firebase. As operações de rede são adiadas durante a abertura da comporta para priorizar o acompanhamento do ciclo de alimentação.

| Operação | Intervalo configurado |
| --- | ---: |
| Leitura dos sensores do reservatório | 1 s |
| Consulta de pedidos manuais | 2 s |
| Envio das leituras ao Firebase | 10 s |
| Atualização dos agendamentos | 30 s |

## Aplicação web

A aplicação utiliza HTML, CSS e JavaScript, com interface responsiva para computadores e dispositivos móveis. A área autenticada reúne o painel de alimentação e o perfil do usuário.

![Página inicial da aplicação web Poti](docs/images/pagina-inicial.jpg)

![Painel de alimentação, com acionamento manual, nível do reservatório, pesagem e histórico](docs/images/painel-alimentacao.jpg)

O painel acompanha as alterações do Realtime Database sem recarregar a página. A sessão é encerrada após dois minutos sem as interações monitoradas pela aplicação (cliques, teclado e toques).

<details>
<summary>Arquitetura funcional, agendamentos e interface móvel</summary>

![Diagrama da organização funcional da aplicação web](docs/images/arquitetura-web.jpg)

![Modal para gerenciar horários de alimentação](docs/images/agendamentos.jpg)

![Aplicação web visualizada em dispositivos móveis](docs/images/interface-mobile.jpg)

</details>

### Cadastro e vínculo do dispositivo

O cadastro solicita nome, e-mail, senha e confirmação de senha. O Firebase Authentication cria a conta e fornece um identificador único (`uid`), utilizado para armazenar o perfil no Realtime Database. O usuário pode entrar na aplicação, recuperar a senha, alterar seu nome e cadastrar até dois pets.

Na configuração atual do protótipo, o comedouro é vinculado administrativamente ao perfil do tutor, por meio do campo `deviceId`. O registro do dispositivo também contém o `ownerUid`, que identifica o tutor autorizado, e o `controllerUid`, que identifica a conta utilizada pelo ESP32 para se comunicar com o Firebase. A criação de uma conta pelo site não estabelece esse vínculo automaticamente. O monitoramento, o acionamento manual e os agendamentos dependem dessa associação.

### Tecnologias

| Tecnologia | Finalidade |
| --- | --- |
| HTML | Estrutura das páginas. |
| CSS | Estilização e responsividade. |
| JavaScript | Interações, lógica do painel e comunicação com o Firebase. |
| Firebase SDK | Integração da aplicação web com Authentication e Realtime Database. |
| Firebase CLI | Publicação da aplicação no Hosting e das regras do banco. |

### Estrutura dos dados no Firebase

Os dados são organizados em usuários e dispositivos. O perfil identifica o comedouro associado, e o registro do dispositivo contém as identidades do tutor e do controlador, as leituras, os comandos, os agendamentos e o histórico.

```text
users/
└── {uid}/
    ├── name, email, pets
    ├── createdAt, updatedAt
    └── deviceId

devices/
└── poti-001/
    ├── info/                 # Nome, ownerUid e controllerUid
    ├── readings/current/     # weightGr, reservoirLevel e updatedAt
    ├── commands/serve/       # Solicitação de alimentação manual
    ├── settings/schedule/    # Horários e condições de repetição
    └── feedings/{id}/        # Tipo e instante de cada ciclo registrado
```

A autenticação do tutor e do dispositivo utiliza contas distintas. As [regras de segurança do Realtime Database](database.rules.json) restringem o acesso ao comedouro associado e validam os dados e as transições dos pedidos.

## Tratamento de falhas

| Situação | Comportamento do sistema |
| --- | --- |
| Perda da conexão Wi-Fi | O ESP32 tenta se reconectar automaticamente e aguarda a disponibilidade da comunicação com o Firebase. |
| Leituras desatualizadas | Após 60 segundos, o painel mantém a última informação recebida, indica que ela está desatualizada e desabilita o acionamento manual. |
| Medição inválida ou indisponível da balança | O ESP32 envia um valor nulo e o painel exibe um traço no lugar da massa. |
| Combinação incoerente dos sensores do reservatório | O nível é indicado como leitura inconsistente. |
| Pedido manual sem resposta | Após 30 segundos sem que o dispositivo assuma o pedido, o painel orienta o tutor a conferir o pote e permite uma nova solicitação quando o comedouro está disponível. |
| Reinicialização durante um pedido em processamento | Ao identificar um pedido anterior ainda em processamento, o ESP32 tenta registrá-lo como `failed`, sem repetir o acionamento. |
| Falha na gravação do histórico | O ESP32 tenta registrar novamente o ciclo concluído usando o mesmo identificador, sem reabrir a comporta. |
| Falha na atualização dos horários | A programação anterior é desativada até que uma resposta válida seja recebida do Firebase. |

A conclusão de um acionamento indica que o ciclo da comporta foi executado. Eventuais obstruções na passagem da ração ainda exigem verificação pelo tutor.

## Avaliação e resultados

O protótipo foi submetido a testes funcionais dos componentes físicos, das funcionalidades web, da comunicação e da integração entre hardware e software.

| Elemento avaliado | Resultado observado |
| --- | --- |
| Mecanismo de liberação | A comporta abriu e fechou nos dez acionamentos consecutivos. Houve retenção de ração no funil em outros momentos dos testes. |
| Sistema de pesagem | Uma placa Arduino apresentou 27 g na balança comercial e 26 g no Poti. Um copo de vidro apresentou 117 g e 115 g, respectivamente. Também foram observadas oscilações nas leituras. |
| Nível do reservatório | As quatro classificações corresponderam às condições de preenchimento observadas nos testes. |
| Controle remoto | Solicitações foram executadas a partir de dados móveis (5G) e de uma rede Wi-Fi externa, incluindo o registro dos ciclos no histórico. |
| Alimentação agendada | Um horário programado foi executado com o painel fechado no computador e no celular. O registro ficou disponível ao reabrir o site. |
| Aplicação web | Cadastro, login, recuperação de senha, gerenciamento de perfil e pets, monitoramento, horários e histórico funcionaram nas verificações realizadas. |
| Integração do sistema | Um clique duplo no botão de alimentação resultou em um único acionamento no teste realizado. |

<details>
<summary>Registros dos testes de pesagem e nível do reservatório</summary>

![Comparação da pesagem de um copo de vidro na balança comercial e no Poti](docs/images/teste-pesagem.jpg)

![Quatro níveis de preenchimento do reservatório e indicações correspondentes no painel](docs/images/teste-reservatorio.jpg)

</details>

### Limitações e melhorias futuras

Os resultados demonstraram a viabilidade do monitoramento e do controle remoto nas condições avaliadas. A regularidade do fornecimento ainda depende de melhorias físicas na saída do reservatório.

- O tempo fixo de abertura pode liberar quantidades diferentes de ração. A confirmação refere-se ao ciclo de acionamento da comporta.
- O escoamento pelo funil apresentou retenção de ração, exigindo intervenção manual em algumas situações.
- A pesagem apresentou oscilações, e as comparações realizadas não estabelecem um limite de exatidão do sistema. A tara depende de iniciar o equipamento com o pote vazio.
- A captura de imagens por ESP32-CAM foi testada durante o desenvolvimento, mas sua integração não foi concluída.

Como possibilidades de evolução, foram propostas alterações na geometria do funil, mecanismos de rosca sem fim ou agitação, confirmação do fornecimento por meio da leitura de massa, alertas de falha e a retomada da integração da câmera.

## Estrutura do repositório

```text
.
├── hardware/esp32/
│   ├── Principal.ino          # Inicialização e laço principal
│   ├── Balanca.ino            # Sistema de pesagem
│   ├── Comporta.ino           # Controle do servomotor
│   ├── Conexao.ino            # Wi-Fi, Firebase e envio de leituras
│   ├── Pedidos.ino            # Pedidos manuais e registro do histórico
│   ├── Relogio.ino            # Relógio e agendamentos
│   └── Reservatorio.ino       # Sensores de nível
├── public/
│   ├── index.html              # Página inicial
│   ├── pages/                  # Cadastro, login, painel e perfil
│   └── assets/                 # CSS, JavaScript e imagens da aplicação
├── docs/images/                # Figuras e fotografias da monografia
├── .firebaserc.example         # Modelo de configuração do Firebase CLI
├── database.rules.json         # Regras do Realtime Database
└── firebase.json               # Configuração de hospedagem e banco
```

## Configuração do projeto

<details>
<summary>Aplicação web e Firebase</summary>

1. Crie um projeto no Firebase, registre uma aplicação web, habilite o Authentication por e-mail e senha e configure o Realtime Database.
2. Copie `public/assets/js/firebase-config.example.js` para `public/assets/js/firebase-config.js` e preencha os dados da aplicação registrada no seu projeto Firebase.
3. Copie `.firebaserc.example` para `.firebaserc`, informe o ID do seu projeto e ajuste o identificador do site em `firebase.json` para utilizar seu próprio Firebase Hosting.
4. Com o Firebase CLI instalado e autenticado, publique as regras do banco no seu projeto com `firebase deploy --only database`.
5. Para executar a aplicação localmente, acesse a raiz do repositório e execute o comando abaixo. A aplicação ficará disponível em `http://localhost:8000` e precisará de conexão à internet para acessar os serviços Firebase.

   ```bash
   python3 -m http.server 8000 --directory public
   ```

6. Crie a conta do tutor pela aplicação e uma conta de e-mail e senha separada para o ESP32 no Firebase Authentication. No Realtime Database, associe o UID do tutor em `devices/poti-001/info/ownerUid`, o UID do dispositivo em `devices/poti-001/info/controllerUid`, defina o nome em `devices/poti-001/info/name` e grave `poti-001` em `users/{uid}/deviceId` do tutor.
7. Para publicar o site no seu Firebase Hosting, utilize `firebase deploy --only hosting`.

</details>

<details>
<summary>Firmware do ESP32</summary>

1. Instale a Arduino IDE e o pacote de placas ESP32.
2. Instale as bibliotecas **HX711**, **ESP32Servo**, **FirebaseClient** e **ArduinoJson**. A biblioteca **WiFi** está disponível no pacote de placas ESP32.
3. Copie os arquivos `.ino` de `hardware/esp32/` para uma pasta chamada `Principal` e abra `Principal.ino` na Arduino IDE.
4. Preencha os dados de rede Wi-Fi e Firebase em `Conexao.ino`, utilizando a conta reservada ao dispositivo e o endereço do banco de dados do seu projeto.
5. Selecione a placa e a porta correspondentes ao ESP32 e grave o firmware. Inicialize o comedouro com o pote vazio para realizar a tara e verifique a comunicação pelo Monitor Serial (115200 baud).

Os parâmetros de calibração da balança e os ângulos da comporta foram definidos para a montagem deste protótipo e podem precisar de ajuste em outra montagem.

</details>

## Trabalho de Conclusão de Curso

**Título** — Desenvolvimento de um comedouro inteligente para gatos com monitoramento e controle remoto via aplicação web.

**Autora** — Beatriz Kloss

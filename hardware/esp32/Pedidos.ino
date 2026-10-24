const String caminhoPedido = "/devices/poti-001/commands/serve";
const unsigned long intervaloPedido = 2000; // DEFINE DOIS SEGUNDOS ENTRE AS CONSULTAS DO BOTÃO.
const unsigned long tempoAbertura = 500; // MANTÉM A ABERTURA POR MEIO SEGUNDO.

String pedidoAtual = ""; // IDENTIFICA A REFEIÇÃO ACOMPANHADA ATÉ SUA CONCLUSÃO.
String tipoRefeicao = "manual";
unsigned long ultimaConsultaPedido = 0;

void atualizarPedidos() { // CONSULTA O PEDIDO MANUAL E ACOMPANHA SUA CONCLUSÃO.
  if (alimentando || envioEmAndamento) { // NÃO INICIA CONSULTA DURANTE A ABERTURA OU OUTRO ENVIO.
    return;
  }

  unsigned long agora = millis();
  if (ultimaConsultaPedido != 0 && agora - ultimaConsultaPedido < intervaloPedido) { // RESPEITA O INTERVALO DE DOIS SEGUNDOS.
    return;
  }
  ultimaConsultaPedido = agora;

  if (tipoRefeicao == "scheduled" && pedidoAtual.length()) { // O AGENDADO SÓ PRECISA DO REGISTRO APÓS FECHAR.
    if (cicloConcluido && registrarAgendada()) { // ENCERRA O CICLO SOMENTE APÓS CONFIRMAR O HISTÓRICO.
      pedidoAtual = "";
      cicloConcluido = false;
      Serial.println("Refeicao agendada registrada no historico.");
    }
    return;
  }

  String texto = banco.get<String>(clienteFirebase, caminhoPedido); // LÊ O PEDIDO DE SERVIR ARMAZENADO NO BANCO.

  if (clienteFirebase.lastError().code() != 0) {
    Serial.print("Consulta do pedido: ");
    Serial.println(clienteFirebase.lastError().message());
    return;
  }

  JsonDocument resposta;
  if (deserializeJson(resposta, texto)) { // NÃO EXECUTA UMA RESPOSTA QUE NÃO PÔDE SER INTERPRETADA.
    Serial.println("Resposta do pedido invalida.");
    return;
  }

  String id = resposta["requestId"].as<String>();
  String estado = resposta["status"].as<String>();
  if (id.isEmpty()) { // SEM IDENTIFICADOR, NÃO HÁ PEDIDO PARA EXECUTAR.
    return;
  }

  if (estado == "pending") { // O PEDIDO AINDA NÃO FOI ASSUMIDO PELO COMEDOURO.
    pedidoAtual = id;
    tipoRefeicao = "manual";

    if (mudarEstadoPedido("processing")) { // CONFIRMA O INÍCIO NO BANCO ANTES DE LIBERAR RAÇÃO.
      iniciarAlimentacao(tempoAbertura);
      Serial.println("Pedido recebido. Comporta aberta.");
    } else {
      pedidoAtual = "";
    }
  }

  else if (estado == "processing") { // VERIFICA UM PEDIDO QUE JÁ FOI ASSUMIDO.
    if (pedidoAtual.isEmpty()) { // APÓS REINICIAR, NÃO REPETE UM CICLO DESCONHECIDO.
      pedidoAtual = id;
      mudarEstadoPedido("failed"); // MARCA FALHA POR NÃO PODER CONFIRMAR O CICLO ANTERIOR.
      pedidoAtual = "";
      cicloConcluido = false;
    } else if (pedidoAtual == id && cicloConcluido) { // SÓ CONCLUI O PEDIDO QUE TERMINOU NESTA EXECUÇÃO.
      if (mudarEstadoPedido("completed")) { // CONFIRMA A CONCLUSÃO E SALVA O HISTÓRICO.
        pedidoAtual = "";
        cicloConcluido = false;
        Serial.println("Ciclo concluido e registrado no historico.");
      }
    }
  }

  else if ((estado == "completed" || estado == "failed") && pedidoAtual == id) { // ACEITA O PEDIDO JÁ ENCERRADO NO BANCO, SEM REPETI-LO.
    pedidoAtual = "";
    cicloConcluido = false;
  }
}

void iniciarAgendada(const String &id) { // INICIA O MESMO CICLO PARA UM HORÁRIO PROGRAMADO.
  pedidoAtual = id; // USA O IDENTIFICADOR DA DATA E DO MINUTO DO AGENDAMENTO.
  tipoRefeicao = "scheduled";
  iniciarAlimentacao(tempoAbertura);
  Serial.println("Horario atingido. Comporta aberta.");
}

// CONFIRMAÇÃO DO PEDIDO E HISTÓRICO DAS REFEIÇÕES
bool mudarEstadoPedido(const String &estado) { // ATUALIZA O PEDIDO E REGISTRA A REFEIÇÃO AO CONCLUIR.
  JsonDocument atualizacao;
  atualizacao["commands/serve/requestId"] = pedidoAtual; // MANTÉM A ATUALIZAÇÃO VINCULADA AO MESMO PEDIDO.
  atualizacao["commands/serve/status"] = estado;
  atualizacao["commands/serve/updatedAt"][".sv"] = "timestamp"; // USA O INSTANTE INFORMADO PELO SERVIDOR.

  if (estado == "completed") { // GRAVA O ESTADO FINAL E O HISTÓRICO NA MESMA OPERAÇÃO.
    String caminho = "feedings/" + pedidoAtual; // IDENTIFICA O REGISTRO DESTA REFEIÇÃO NO HISTÓRICO.
    atualizacao[caminho + "/type"] = "manual";
    atualizacao[caminho + "/servedAt"][".sv"] = "timestamp";
  }

  String dados;
  serializeJson(atualizacao, dados);
  if (banco.update(clienteFirebase, "/devices/poti-001", object_t(dados))) { // ENVIA TODAS AS ALTERAÇÕES JUNTAS AO BANCO.
    return true;
  }
  Serial.print("Atualizacao do pedido: ");
  Serial.println(clienteFirebase.lastError().message());
  return false;
}

bool registrarAgendada() { // REGISTRA A REFEIÇÃO AGENDADA DEPOIS DO FECHAMENTO.
  JsonDocument registro;
  registro["type"] = "scheduled"; // IDENTIFICA A ORIGEM DA REFEIÇÃO NO HISTÓRICO.
  registro["servedAt"][".sv"] = "timestamp"; // PEDE AO SERVIDOR O INSTANTE DO REGISTRO.

  String dados;
  serializeJson(registro, dados);
  String caminho = "/devices/poti-001/feedings/" + pedidoAtual; // REUTILIZA O MESMO ID SE PRECISAR TENTAR NOVAMENTE.
  if (banco.set<object_t>(clienteFirebase, caminho, object_t(dados))) { // GRAVA SEM ACIONAR A COMPORTA NOVAMENTE.
    return true;
  }
  Serial.print("Historico agendado: ");
  Serial.println(clienteFirebase.lastError().message());
  return false;
}

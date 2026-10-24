const String caminhoPedido = "devices/poti-001/commands/serve";
const unsigned long intervaloPedido = 2000;
const unsigned long tempoAbertura = 500;

String pedidoAtual = "";
String tipoRefeicao = "manual";
unsigned long ultimaConsultaPedido = 0;

void atualizarPedidos() {
  if (alimentando || envioEmAndamento) {
    return;
  }

  unsigned long agora = millis();
  if (ultimaConsultaPedido != 0 && agora - ultimaConsultaPedido < intervaloPedido) {
    return;
  }
  ultimaConsultaPedido = agora;

  if (tipoRefeicao == "scheduled" && pedidoAtual.length()) {
    if (cicloConcluido && registrarAgendada()) {
      pedidoAtual = "";
      cicloConcluido = false;
      Serial.println("Refeicao agendada registrada no historico.");
    }
    return;
  }

  String texto = banco.get(clienteFirebase, Firestore::Parent(projetoFirebase),
                           caminhoPedido, GetDocumentOptions());

  if (clienteFirebase.lastError().code() != 0) {
    if (clienteFirebase.lastError().code() != 404) {
      Serial.println(clienteFirebase.lastError().message());
    }
    return;
  }

  JsonDocument resposta;
  if (deserializeJson(resposta, texto)) {
    return;
  }

  String id = resposta["fields"]["requestId"]["stringValue"].as<String>();
  String estado = resposta["fields"]["status"]["stringValue"].as<String>();
  if (id.isEmpty()) {
    return;
  }

  if (estado == "pending") {
    pedidoAtual = id;
    tipoRefeicao = "manual";

    if (mudarEstadoPedido("processing")) {
      iniciarAlimentacao(tempoAbertura);
      Serial.println("Pedido recebido. Comporta aberta.");
    } else {
      pedidoAtual = "";
    }
  }

  else if (estado == "processing") {
    if (pedidoAtual.isEmpty()) {
      pedidoAtual = id;
      mudarEstadoPedido("failed");
      pedidoAtual = "";
      cicloConcluido = false;
    } else if (pedidoAtual == id && cicloConcluido) {
      if (mudarEstadoPedido("completed")) {
        pedidoAtual = "";
        cicloConcluido = false;
        Serial.println("Ciclo concluido e registrado no historico.");
      }
    }
  }

  else if ((estado == "completed" || estado == "failed") && pedidoAtual == id) {
    pedidoAtual = "";
    cicloConcluido = false;
  }
}

void iniciarAgendada(const String &id) {
  pedidoAtual = id;
  tipoRefeicao = "scheduled";
  iniciarAlimentacao(tempoAbertura);
  Serial.println("Horario atingido. Comporta aberta.");
}

bool mudarEstadoPedido(const String &estado) {
  Document<Values::Value> documento;
  documento.setName(caminhoPedido);
  documento.add("requestId", Values::Value(Values::StringValue(pedidoAtual)));
  documento.add("status", Values::Value(Values::StringValue(estado)));
  Write gravacao(DocumentMask("requestId,status"), documento, Precondition());
  adicionarHorario(gravacao, "updatedAt");
  Writes escritas(gravacao);

  if (estado == "completed") {
    Document<Values::Value> registro;
    registro.setName("devices/poti-001/feedings/" + pedidoAtual);
    registro.add("type", Values::Value(Values::StringValue("manual")));
    Write historico(DocumentMask(), registro, Precondition());
    adicionarHorario(historico, "servedAt");
    escritas.add(historico);
  }

  banco.commit(clienteFirebase, Firestore::Parent(projetoFirebase), escritas);
  if (clienteFirebase.lastError().code() == 0) {
    return true;
  }

  Serial.println(clienteFirebase.lastError().message());
  return false;
}

bool registrarAgendada() {
  Document<Values::Value> registro;
  registro.setName("devices/poti-001/feedings/" + pedidoAtual);
  registro.add("type", Values::Value(Values::StringValue("scheduled")));
  Precondition novo;
  novo.exists(false);
  Write historico(DocumentMask(), registro, novo);
  adicionarHorario(historico, "servedAt");
  Writes escritas(historico);
  String resposta = banco.commit(clienteFirebase, Firestore::Parent(projetoFirebase), escritas);
  if (clienteFirebase.lastError().code() == 0) {
    return true;
  }

  if (clienteFirebase.lastError().code() == 409) {
    JsonDocument erro;
    if (!deserializeJson(erro, resposta) && erro["error"]["status"] == "ALREADY_EXISTS") {
      return true;
    }
  }

  Serial.print("Historico agendado: ");
  Serial.println(clienteFirebase.lastError().message());
  return false;
}

void adicionarHorario(Write &gravacao, const String &campo) {
  FieldTransform::FieldTransform horario(
    campo, FieldTransform::SetToServerValue(FieldTransform::REQUEST_TIME)
  );
  String dados = gravacao.c_str();
  dados.remove(dados.length() - 1);
  dados += ",\"updateTransforms\":[";
  dados += horario.c_str();
  dados += "]}";
  gravacao.setContent(dados);
}

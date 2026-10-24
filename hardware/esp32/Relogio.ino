// PROGRAMAÇÃO RECEBIDA DO SITE
String horasSalvas[6];
String repeticoes[6];
bool diasSalvos[6][7]; // SEIS HORÁRIOS COM DIAS DE DOMINGO (0) A SÁBADO (6).
int totalHorarios = 0;
bool horariosAtivos = false;
unsigned long ultimaConsultaHorarios = 0;
long ultimoMinutoVerificado = -1;

void iniciarRelogio() { // AJUSTA O RELÓGIO PELA INTERNET PARA OS AGENDAMENTOS.
  configTime(-3 * 3600, 0, "pool.ntp.org", "time.nist.gov"); // USA O FUSO DE BRASÍLIA (UTC-3).
}

void verificarHorario() { // COMPARA O DIA E A HORA ATUAL COM A PROGRAMAÇÃO SALVA.
  struct tm horario;
  if (!getLocalTime(&horario, 0)) { // AGUARDA A SINCRONIZAÇÃO ANTES DE AVALIAR A AGENDA.
    return;
  }

  long minutoAtual = mktime(&horario) / 60; // EVITA MISTURAR LEITURAS DE MINUTOS DIFERENTES.
  if (ultimoMinutoVerificado < 0) { // AO LIGAR, IGNORA A PROGRAMAÇÃO DO MINUTO JÁ INICIADO.
    ultimoMinutoVerificado = minutoAtual; // MARCA O MINUTO PARA NÃO SERVIR REPETIDAMENTE.
  }

  if (minutoAtual <= ultimoMinutoVerificado || alimentando ||
      envioEmAndamento || pedidoAtual.length()) {
    return;
  }
  ultimoMinutoVerificado = minutoAtual; // MARCA O MINUTO PARA NÃO SERVIR REPETIDAMENTE.

  if (!horariosAtivos) { // NÃO SERVE COM A PROGRAMAÇÃO DESATIVADA.
    return;
  }

  char hora[6], id[24];
  strftime(hora, sizeof(hora), "%H:%M", &horario); // USA O MESMO FORMATO DE HORÁRIO SALVO PELO SITE.
  strftime(id, sizeof(id), "auto-%Y%m%d%H%M", &horario); // IDENTIFICA A REFEIÇÃO PELA DATA E PELO MINUTO.
  bool diaUtil = horario.tm_wday >= 1 && horario.tm_wday <= 5;

  for (int i = 0; i < totalHorarios; i++) { // PROCURA UM AGENDAMENTO PARA O DIA E A HORA ATUAIS.
    bool diaCorreto = repeticoes[i] == "daily" ||
      (repeticoes[i] == "weekdays" && diaUtil) ||
      (repeticoes[i] == "weekends" && !diaUtil) ||
      (repeticoes[i] == "weekly" && diasSalvos[i][horario.tm_wday]); // CONFERE SE A REPETIÇÃO INCLUI O DIA ATUAL.
    if (horasSalvas[i] == hora && diaCorreto) { // SÓ INICIA QUANDO O DIA E O HORÁRIO COINCIDEM.
      iniciarAgendada(id);
      return;
    }
  }
}

// ATUALIZAÇÃO DOS HORÁRIOS SALVOS
void atualizarHorarios() { // RECEBE A AGENDA DO SITE E CONFERE OS HORÁRIOS SALVOS.
  verificarHorario(); // COMPARA A HORA SEM BUSCAR A AGENDA NO BANCO A CADA LOOP.

  if (alimentando || envioEmAndamento || pedidoAtual.length()) { // AGUARDA O CICLO OU O REGISTRO ATUAL ANTES DE CONSULTAR.
    return;
  }

  unsigned long agora = millis();
  if (ultimaConsultaHorarios != 0 && agora - ultimaConsultaHorarios < 30000) { // BUSCA ALTERAÇÕES DO SITE A CADA TRINTA SEGUNDOS.
    return;
  }
  ultimaConsultaHorarios = agora;

  String texto = banco.get<String>(clienteFirebase, "/devices/poti-001/settings/schedule"); // RECEBE A PROGRAMAÇÃO DO COMEDOURO.
  horariosAtivos = false; // SUSPENDE A AGENDA ANTERIOR ATÉ VALIDAR A NOVA RESPOSTA.
  totalHorarios = 0; // REINICIA A CONTAGEM DOS HORÁRIOS RECEBIDOS.

  if (clienteFirebase.lastError().code() != 0) {
    Serial.print("Consulta dos horarios: ");
    Serial.println(clienteFirebase.lastError().message());
    return;
  }

  JsonDocument resposta;
  if (deserializeJson(resposta, texto)) { // RECUSA UMA RESPOSTA QUE NÃO PÔDE SER INTERPRETADA.
    Serial.println("Resposta dos horarios invalida.");
    return;
  }

  if (resposta["timezone"] != "America/Sao_Paulo") { // ACEITA APENAS O FUSO USADO NO RELÓGIO DO PROTÓTIPO.
    return;
  }

  JsonArray entradas = resposta["entries"];
  for (JsonObject entrada : entradas) {
    if (totalHorarios == 6) { // RESPEITA O LIMITE DE SEIS HORÁRIOS DA PROGRAMAÇÃO.
      break;
    }

    horasSalvas[totalHorarios] = entrada["time"].as<String>();
    repeticoes[totalHorarios] = entrada["repeat"].as<String>();

    for (int dia = 0; dia < 7; dia++) { // REMOVE OS DIAS DA CONFIGURAÇÃO ANTERIOR.
      diasSalvos[totalHorarios][dia] = false;
    }

    JsonArray dias = entrada["days"];
    for (int numero : dias) { // MARCA OS DIAS SELECIONADOS PARA ESTE HORÁRIO.
      if (numero >= 0 && numero < 7) { // ACEITA DIAS DE DOMINGO (0) A SÁBADO (6).
        diasSalvos[totalHorarios][numero] = true;
      }
    }

    totalHorarios++;
  }
  horariosAtivos = resposta["active"] | false; // ATIVA A PROGRAMAÇÃO SOMENTE SE O SITE INDICAR ISSO.
}

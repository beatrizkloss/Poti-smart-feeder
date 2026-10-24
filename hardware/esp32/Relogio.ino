#include <time.h>

String horasSalvas[6];
String repeticoes[6];
bool diasSalvos[6][7];
int totalHorarios = 0;
bool horariosAtivos = false;
unsigned long ultimaConsultaHorarios = 0;
long ultimoMinutoVerificado = -1;

void iniciarRelogio() {
  configTime(-3 * 3600, 0, "pool.ntp.org", "time.nist.gov");
}

void mostrarHorario() {
  struct tm horario;

  if (!getLocalTime(&horario, 10)) {
    Serial.println("Aguardando horario...");
    return;
  }

  Serial.print("Horario: ");
  Serial.println(&horario, "%d/%m/%Y %H:%M:%S");
}

void verificarHorario() {
  struct tm horario;
  if (!getLocalTime(&horario, 0)) {
    return;
  }

  long minutoAtual = mktime(&horario) / 60;
  if (ultimoMinutoVerificado < 0) {
    ultimoMinutoVerificado = minutoAtual;
  }

  if (minutoAtual <= ultimoMinutoVerificado || alimentando ||
      envioEmAndamento || pedidoAtual.length()) {
    return;
  }
  ultimoMinutoVerificado = minutoAtual;

  if (!horariosAtivos) {
    return;
  }

  char hora[6], id[24];
  strftime(hora, sizeof(hora), "%H:%M", &horario);
  strftime(id, sizeof(id), "auto-%Y%m%d%H%M", &horario);
  bool diaUtil = horario.tm_wday >= 1 && horario.tm_wday <= 5;

  for (int i = 0; i < totalHorarios; i++) {
    bool diaCorreto = repeticoes[i] == "daily" ||
      (repeticoes[i] == "weekdays" && diaUtil) ||
      (repeticoes[i] == "weekends" && !diaUtil) ||
      (repeticoes[i] == "weekly" && diasSalvos[i][horario.tm_wday]);
    if (horasSalvas[i] == hora && diaCorreto) {
      iniciarAgendada(id);
      return;
    }
  }
}

void atualizarHorarios() {
  verificarHorario();

  if (alimentando || envioEmAndamento || pedidoAtual.length()) {
    return;
  }

  unsigned long agora = millis();
  if (ultimaConsultaHorarios != 0 && agora - ultimaConsultaHorarios < 30000) {
    return;
  }
  ultimaConsultaHorarios = agora;

  String texto = banco.get(clienteFirebase, Firestore::Parent(projetoFirebase),
    "devices/poti-001/settings/schedule", GetDocumentOptions());
  horariosAtivos = false;
  totalHorarios = 0;

  if (clienteFirebase.lastError().code() != 0) {
    if (clienteFirebase.lastError().code() != 404) {
      Serial.println(clienteFirebase.lastError().message());
    }
    return;
  }

  JsonDocument resposta;
  if (deserializeJson(resposta, texto, DeserializationOption::NestingLimit(16))) {
    return;
  }

  JsonObject campos = resposta["fields"];
  if (campos["timezone"]["stringValue"] != "America/Sao_Paulo") {
    return;
  }

  JsonArray entradas = campos["entries"]["arrayValue"]["values"];
  for (JsonObject entrada : entradas) {
    if (totalHorarios == 6) {
      break;
    }

    JsonObject item = entrada["mapValue"]["fields"];
    horasSalvas[totalHorarios] = item["time"]["stringValue"].as<String>();
    repeticoes[totalHorarios] = item["repeat"]["stringValue"].as<String>();

    for (int dia = 0; dia < 7; dia++) {
      diasSalvos[totalHorarios][dia] = false;
    }

    JsonArray dias = item["days"]["arrayValue"]["values"];
    for (JsonObject dia : dias) {
      int numero = dia["integerValue"].isNull()
        ? dia["doubleValue"].as<int>()
        : dia["integerValue"].as<int>();
      if (numero >= 0 && numero < 7) {
        diasSalvos[totalHorarios][numero] = true;
      }
    }

    totalHorarios++;
  }
  horariosAtivos = campos["active"]["booleanValue"] | false;
}

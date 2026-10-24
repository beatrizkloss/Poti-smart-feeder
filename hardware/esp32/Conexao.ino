#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <time.h>
#include <math.h>

const char* nomeRede = "SEU_WIFI";
const char* senhaRede = "SUA_SENHA";
const char* chaveApi = "SUA_API_KEY_FIREBASE";
const char* emailFirebase = "poti-001@dispositivos.invalid";
const char* senhaFirebase = "SUA_SENHA_FIREBASE";
const char* projetoFirebase = "poti-7e899";

extern String nivelReservatorio;

extern const uint8_t certificadosInicio[] asm("_binary_x509_crt_bundle_start");
extern const uint8_t certificadosFim[] asm("_binary_x509_crt_bundle_end");

WiFiClientSecure conexaoSegura;
AsyncClientClass clienteFirebase(conexaoSegura);
UserAuth usuario(chaveApi, emailFirebase, senhaFirebase);
FirebaseApp firebase;
Firestore::Documents banco;

bool firebaseIniciado = false;
bool loginMostrado = false;
bool envioEmAndamento = false;
unsigned long ultimoEnvio = 0;
const unsigned long intervaloEnvio = 10000;

void iniciarWiFi() {
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(nomeRede, senhaRede);

  conexaoSegura.setCACertBundle(
    certificadosInicio,
    certificadosFim - certificadosInicio
  );
  conexaoSegura.setHandshakeTimeout(10);
  conexaoSegura.setTimeout(1000);
}

void resultadoLogin(AsyncResult &resultado) {
  if (resultado.isError()) {
    Serial.print("Falha no login. Codigo: ");
    Serial.println(resultado.error().code());
  }
}

void resultadoEnvio(AsyncResult &resultado) {
  if (resultado.isError()) {
    envioEmAndamento = false;
    Serial.print("Falha ao enviar leituras. Codigo: ");
    Serial.println(resultado.error().code());
    Serial.println(resultado.error().message());
    return;
  }

  if (resultado.available()) {
    String resposta = resultado.c_str();
    if (resposta.indexOf("\"writeResults\"") >= 0 &&
        resposta.indexOf("\"commitTime\"") >= 0) {
      envioEmAndamento = false;
      Serial.println("Leituras enviadas ao Firebase");
    }
  }
}

void enviarLeituras() {
  if (alimentando || envioEmAndamento || !firebase.ready()) {
    return;
  }

  unsigned long agora = millis();
  if (ultimoEnvio != 0 && agora - ultimoEnvio < intervaloEnvio) {
    return;
  }

  bool pesoValido = pesoDisponivel && agora - ultimaLeituraPeso < 10000;
  float pesoGramas = max(0.0f, -medida * 1000.0f);
  pesoValido = pesoValido && isfinite(medida) && pesoGramas < 100000;

  Document<Values::Value> leitura;
  leitura.setName("devices/poti-001/readings/current");

  if (pesoValido) {
    leitura.add("weightGr", Values::Value(Values::DoubleValue(pesoGramas)));
  } else {
    leitura.add("weightGr", Values::Value(Values::NullValue()));
  }

  String nivel = nivelReservatorio.length() ? nivelReservatorio : "inconsistent";
  leitura.add("reservoirLevel", Values::Value(Values::StringValue(nivel)));

  Write gravacao(DocumentMask("weightGr,reservoirLevel"), leitura, Precondition());
  FieldTransform::FieldTransform horarioEnvio(
    "updatedAt", FieldTransform::SetToServerValue(FieldTransform::REQUEST_TIME)
  );

  String dados = gravacao.c_str();
  dados.remove(dados.length() - 1);
  dados += ",\"updateTransforms\":[";
  dados += horarioEnvio.c_str();
  dados += "]}";
  gravacao.setContent(dados);

  Writes escritas(gravacao);
  envioEmAndamento = true;
  ultimoEnvio = agora;
  banco.commit(clienteFirebase, Firestore::Parent(projetoFirebase), escritas, resultadoEnvio);
}

void atualizarConexao() {
  if (alimentando || WiFi.status() != WL_CONNECTED) {
    return;
  }

  if (!firebaseIniciado) {
    struct tm horario;

    if (!getLocalTime(&horario, 0)) {
      return;
    }

    Serial.println("Conectando ao Firebase...");
    initializeApp(clienteFirebase, firebase, getAuth(usuario), resultadoLogin);
    firebase.getApp<Firestore::Documents>(banco);
    firebaseIniciado = true;
  }

  firebase.loop();

  if (firebase.ready() && !loginMostrado) {
    loginMostrado = true;
    Serial.println("Firebase conectado");
    enviarLeituras();
  }

  if (alimentando || !firebase.ready()) return;

  atualizarPedidos();
  atualizarHorarios();
  enviarLeituras();
}

#define ENABLE_USER_AUTH
#define ENABLE_FIRESTORE

#include <FirebaseClient.h>
#include <WiFi.h>
#include <ArduinoJson.h>

unsigned long ultimaAtualizacao = 0;
const unsigned long intervaloAtualizacao = 1000;

void setup() {
  Serial.begin(115200);

  iniciarComporta();
  iniciarBalanca();
  iniciarReservatorio();
  iniciarWiFi();
  iniciarRelogio();
}

void loop() {
  atualizarAlimentacao();

  lerBalanca();

  unsigned long agora = millis();

  if (agora - ultimaAtualizacao >= intervaloAtualizacao) {
    ultimaAtualizacao = agora;

    lerReservatorio();
    mostrarHorario();

    if (WiFi.status() == WL_CONNECTED) {
      Serial.println("Wi-Fi conectado");
    } else {
      Serial.println("Conectando ao Wi-Fi...");
    }
  }

  atualizarConexao();
}

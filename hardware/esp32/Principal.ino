#include <WiFi.h>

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

  if (Serial.available() > 0) {
    char comando = Serial.read();

    if (comando == 'a') {
      iniciarAlimentacao(2000);
    }
  }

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
}
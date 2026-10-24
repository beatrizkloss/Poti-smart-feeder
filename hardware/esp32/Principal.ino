#define ENABLE_USER_AUTH // HABILITA O LOGIN DO COMEDOURO POR E-MAIL E SENHA.
#define ENABLE_DATABASE // HABILITA O ACESSO AO REALTIME DATABASE.

#include <FirebaseClient.h>
#include <WiFi.h>
#include <ArduinoJson.h>

unsigned long ultimaAtualizacao = 0;
const unsigned long intervaloAtualizacao = 1000; // DEFINE UM SEGUNDO ENTRE AS LEITURAS DO RESERVATÓRIO.

void setup() { // INICIALIZA COMPONENTES, WI-FI E RELÓGIO AO LIGAR.
  Serial.begin(115200);

  iniciarComporta();
  iniciarBalanca();
  iniciarReservatorio();
  iniciarWiFi();
  iniciarRelogio();
}

void loop() { // ACOMPANHA A ALIMENTAÇÃO, OS SENSORES E A CONEXÃO.
  atualizarAlimentacao(); // CONFERE PRIMEIRO SE É HORA DE FECHAR A COMPORTA.

  lerBalanca();

  unsigned long agora = millis();

  if (agora - ultimaAtualizacao >= intervaloAtualizacao) { // ESPAÇA AS LEITURAS DO RESERVATÓRIO SEM USAR DELAY.
    ultimaAtualizacao = agora;
    lerReservatorio();
  }

  atualizarConexao();
}

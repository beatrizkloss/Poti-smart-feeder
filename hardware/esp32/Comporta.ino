#include <ESP32Servo.h>

Servo servo;

int anguloAberto = 38;
int anguloFechado = 69;

bool alimentando = false;
unsigned long inicioAlimentacao = 0;
unsigned long tempoAlimentacao = 0;

void abrirComporta() {
  servo.write(anguloAberto);
}

void fecharComporta() {
  servo.write(anguloFechado);
}

void iniciarComporta() {
  servo.attach(23);
  fecharComporta();
}

bool iniciarAlimentacao(unsigned long duracao) {
  if (alimentando || duracao == 0) {
    return false;
  }

  tempoAlimentacao = duracao;
  abrirComporta();

  inicioAlimentacao = millis();
  alimentando = true;

  return true;
}

void atualizarAlimentacao() {
  if (alimentando &&
      millis() - inicioAlimentacao >= tempoAlimentacao) {

    fecharComporta();
    alimentando = false;
  }
}
#include <ESP32Servo.h>

Servo servo;

int anguloAberto = 45; // ABERTURA AJUSTADA NOS TESTES DA MONTAGEM.
int anguloFechado = 77; // FECHAMENTO AJUSTADO NOS TESTES DA MONTAGEM.

bool alimentando = false; // INDICA QUE EXISTE UM CICLO DE ABERTURA EM ANDAMENTO.
bool cicloConcluido = false; // INDICA QUE O CICLO TERMINOU E PODE SER REGISTRADO.
unsigned long inicioAlimentacao = 0;
unsigned long tempoAlimentacao = 0;

void abrirComporta() { // COMANDA A POSIÇÃO QUE LIBERA A PASSAGEM DA RAÇÃO.
  servo.write(anguloAberto);
}

void fecharComporta() { // COMANDA A POSIÇÃO QUE INTERROMPE A PASSAGEM DA RAÇÃO.
  servo.write(anguloFechado);
}

void iniciarComporta() { // PREPARA O SERVO E ENVIA O COMANDO DE FECHAR.
  servo.attach(23); // USA O GPIO 23 PARA O SINAL DE CONTROLE.
  fecharComporta();
}

void iniciarAlimentacao(unsigned long duracao) { // INICIA UM CICLO COM A DURAÇÃO SOLICITADA.
  if (alimentando || duracao == 0) { // RECUSA OUTRO CICLO OU UM TEMPO DE ABERTURA IGUAL A ZERO.
    return;
  }

  tempoAlimentacao = duracao; // GUARDA POR QUANTO TEMPO A COMPORTA DEVE FICAR ABERTA.
  cicloConcluido = false; // O NOVO CICLO AINDA NÃO TERMINOU.
  abrirComporta();

  inicioAlimentacao = millis(); // GUARDA O INÍCIO SEM PAUSAR A EXECUÇÃO DO PROGRAMA.
  alimentando = true;
}

void atualizarAlimentacao() { // VERIFICA O TEMPO DE ABERTURA SEM USAR DELAY.
  if (alimentando &&
      millis() - inicioAlimentacao >= tempoAlimentacao) {

    fecharComporta(); // ENVIA O FECHAMENTO QUANDO O TEMPO PROGRAMADO TERMINA.
    alimentando = false; // LIBERA O CONTROLE PARA UM PRÓXIMO CICLO.
    cicloConcluido = true; // PERMITE REGISTRAR A REFEIÇÃO APÓS O FECHAMENTO.
  }
}

int sensorSuperior = 25;
int sensorIntermediario = 26;
int sensorInferior = 27;

String nivelReservatorio = "inconsistent"; // AO LIGAR, AINDA NÃO EXISTE UM NÍVEL MEDIDO.

void iniciarReservatorio() { // CONFIGURA AS TRÊS ENTRADAS DIGITAIS DOS SENSORES.
  pinMode(sensorSuperior, INPUT_PULLUP);
  pinMode(sensorIntermediario, INPUT_PULLUP);
  pinMode(sensorInferior, INPUT_PULLUP);
}

void lerReservatorio() { // TRANSFORMA AS TRÊS LEITURAS EM UM NÍVEL DE RAÇÃO.
  int superior = digitalRead(sensorSuperior); // 0 INDICA DETECÇÃO DE RAÇÃO; 1 INDICA AUSÊNCIA.
  int intermediario = digitalRead(sensorIntermediario);
  int inferior = digitalRead(sensorInferior);

  if (superior == 0 && intermediario == 0 && inferior == 0) {
    nivelReservatorio = "full"; // CHEIO: OS TRÊS SENSORES DETECTAM RAÇÃO.
  }
  else if (superior == 1 && intermediario == 0 && inferior == 0) {
    nivelReservatorio = "medium"; // MÉDIO: INTERMEDIÁRIO E INFERIOR DETECTAM RAÇÃO.
  }
  else if (superior == 1 && intermediario == 1 && inferior == 0) {
    nivelReservatorio = "low"; // BAIXO: SOMENTE O SENSOR INFERIOR DETECTA RAÇÃO.
  }
  else if (superior == 1 && intermediario == 1 && inferior == 1) {
    nivelReservatorio = "empty"; // VAZIO: NENHUM SENSOR DETECTA RAÇÃO.
  }
  else {
    nivelReservatorio = "inconsistent"; // COMBINAÇÃO FORA DA SEQUÊNCIA ESPERADA DE NÍVEIS.
  }
}

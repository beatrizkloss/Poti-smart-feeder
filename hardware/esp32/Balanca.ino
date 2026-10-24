#include <HX711.h>

#define pinDT 18
#define pinSCK 19

HX711 scale;

float medida = 0; // VALOR MÉDIO NA ESCALA OBTIDA PELA CALIBRAÇÃO.
float somaMedidas = 0;
int quantidadeLeituras = 0;
bool pesoDisponivel = false;
unsigned long ultimaLeituraPeso = 0;

void iniciarBalanca() { // PREPARA O HX711 E DEFINE O ZERO DA MEDIÇÃO.
  scale.begin(pinDT, pinSCK);
  scale.set_scale(-391893); // APLICA O FATOR OBTIDO NA CALIBRAÇÃO DA MONTAGEM.

  delay(2000); // AGUARDA DOIS SEGUNDOS ANTES DE DEFINIR O ZERO.
  scale.tare(); // CONSIDERA O POTE VAZIO COMO ZERO NESTA INICIALIZAÇÃO.

  Serial.println("Balanca zerada");
}

void lerBalanca() { // ATUALIZA O PESO A PARTIR DE UM GRUPO DE CINCO AMOSTRAS.
  if (!scale.is_ready()) { // SEM AMOSTRA PRONTA, CONTINUA AS OUTRAS TAREFAS.
    return;
  }

  somaMedidas += scale.get_units(1); // LÊ UMA AMOSTRA E A ACUMULA PARA A MÉDIA.
  quantidadeLeituras++;

  if (quantidadeLeituras == 5) { // SÓ ATUALIZA A MEDIDA APÓS COMPLETAR O GRUPO.
    medida = somaMedidas / 5; // CALCULA A MÉDIA PARA REDUZIR PEQUENAS OSCILAÇÕES.
    pesoDisponivel = true; // INDICA QUE JÁ EXISTE UMA MEDIÇÃO PARA ENVIO.
    ultimaLeituraPeso = millis(); // PERMITE IDENTIFICAR UMA MEDIÇÃO DESATUALIZADA.

    somaMedidas = 0; // PREPARA A SOMA PARA O PRÓXIMO GRUPO DE AMOSTRAS.
    quantidadeLeituras = 0;
  }
}

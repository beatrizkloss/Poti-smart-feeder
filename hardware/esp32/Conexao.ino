#include <WiFiClientSecure.h>
#include <time.h>
#include <math.h>

// DADOS DE CONEXÃO
const char* nomeRede = "SEU_WIFI"; // PREENCHER SOMENTE NA CÓPIA USADA NA PLACA.
const char* senhaRede = "SUA_SENHA";
const char* chaveApi = "SUA_API_KEY_FIREBASE";
const char* emailFirebase = "poti-001@dispositivos.invalid";
const char* senhaFirebase = "SUA_SENHA_FIREBASE";
const char* urlBanco = "URL_DO_REALTIME_DATABASE"; // PREENCHER SOMENTE NA CÓPIA USADA NA PLACA.

extern String nivelReservatorio;

extern const uint8_t certificadosInicio[] asm("_binary_x509_crt_bundle_start");
extern const uint8_t certificadosFim[] asm("_binary_x509_crt_bundle_end");

WiFiClientSecure conexaoSegura;
AsyncClientClass clienteFirebase(conexaoSegura);
UserAuth usuario(chaveApi, emailFirebase, senhaFirebase);
FirebaseApp firebase;
RealtimeDatabase banco;

bool firebaseIniciado = false; // EVITA INICIAR O LOGIN NOVAMENTE EM CADA LOOP.
bool loginMostrado = false;
bool envioEmAndamento = false; // EVITA OUTRA CONSULTA ENQUANTO O ENVIO NÃO TERMINOU.
unsigned long ultimoEnvio = 0;
const unsigned long intervaloEnvio = 10000; // DEFINE DEZ SEGUNDOS ENTRE OS ENVIOS DAS LEITURAS.

// WI-FI E RESPOSTAS DO FIREBASE
void iniciarWiFi() { // INICIA O WI-FI E PREPARA O ACESSO SEGURO AO FIREBASE.
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true); // TENTA RECONECTAR SE A REDE CAIR.
  WiFi.begin(nomeRede, senhaRede);
  Serial.println("Conectando ao Wi-Fi...");

  conexaoSegura.setCACertBundle( // USA CERTIFICADOS PARA VERIFICAR O SERVIDOR HTTPS.
    certificadosInicio,
    certificadosFim - certificadosInicio
  );
  conexaoSegura.setHandshakeTimeout(10);
  conexaoSegura.setTimeout(1000);
}

void resultadoLogin(AsyncResult &resultado) { // MOSTRA O ERRO CASO O LOGIN DO COMEDOURO NÃO SEJA ACEITO.
  if (resultado.isError()) {
    Serial.print("Falha no login. Codigo: ");
    Serial.println(resultado.error().code());
  }
}

void resultadoEnvio(AsyncResult &resultado) { // ACOMPANHA A RESPOSTA DO ENVIO DAS LEITURAS.
  if (resultado.isError()) { // LIBERA OUTRA TENTATIVA SE O ENVIO FALHAR.
    envioEmAndamento = false;
    Serial.print("Falha ao enviar leituras. Codigo: ");
    Serial.println(resultado.error().code());
    Serial.println(resultado.error().message());
    return;
  }

  if (resultado.available()) { // LIBERA A COMUNICAÇÃO QUANDO O ENVIO TERMINA.
    envioEmAndamento = false;
  }
}

// ENVIO DAS LEITURAS E CONTROLE DA CONEXÃO
void enviarLeituras() { // ENVIA AO BANCO O PESO, O NÍVEL E A DATA DA ATUALIZAÇÃO.
  if (alimentando || envioEmAndamento || !firebase.ready()) { // AGUARDA O FIM DO CICLO OU DO ENVIO E O LOGIN PRONTO.
    return;
  }

  unsigned long agora = millis();
  if (ultimoEnvio != 0 && agora - ultimoEnvio < intervaloEnvio) { // RESPEITA O INTERVALO ENTRE OS ENVIOS.
    return;
  }

  bool pesoValido = pesoDisponivel && agora - ultimaLeituraPeso < 10000; // USA APENAS UMA MEDIÇÃO DISPONÍVEL E RECENTE.
  float pesoGramas = max(0.0f, -medida * 1000.0f); // INVERTE O SINAL DA ESCALA ATUAL E CONVERTE PARA GRAMAS.
  pesoValido = pesoValido && isfinite(medida) && pesoGramas < 100000; // RECUSA NÚMEROS INVÁLIDOS OU FORA DO LIMITE ACEITO.

  JsonDocument leitura; // REÚNE OS DADOS QUE SERÃO EXIBIDOS NO PAINEL.
  if (pesoValido) {
    leitura["weightGr"] = pesoGramas;
  } else {
    leitura["weightGr"] = nullptr; // INDICA AUSÊNCIA DE MEDIÇÃO, SEM CONFUNDIR COM ZERO.
  }
  leitura["reservoirLevel"] = nivelReservatorio;
  leitura["updatedAt"][".sv"] = "timestamp"; // PEDE AO SERVIDOR O INSTANTE DESTA ATUALIZAÇÃO.

  String dados;
  serializeJson(leitura, dados); // TRANSFORMA OS CAMPOS NO JSON ENVIADO AO BANCO.
  envioEmAndamento = true;
  ultimoEnvio = agora;
  banco.set<object_t>(clienteFirebase, "/devices/poti-001/readings/current",
                      object_t(dados), resultadoEnvio); // ATUALIZA A LEITURA ATUAL SEM CRIAR HISTÓRICO DE PESO.
}

void atualizarConexao() { // ORGANIZA LOGIN, PEDIDOS, HORÁRIOS E ENVIO DE DADOS.
  if (alimentando || WiFi.status() != WL_CONNECTED) { // ADIA A REDE DURANTE A ABERTURA OU SEM WI-FI.
    return;
  }

  if (!firebaseIniciado) { // INICIA O LOGIN E CONFIGURA O BANCO UMA ÚNICA VEZ.
    struct tm horario;

    if (!getLocalTime(&horario, 0)) { // AGUARDA O RELÓGIO NECESSÁRIO À VALIDAÇÃO HTTPS.
      return;
    }

    Serial.println("Conectando ao Firebase...");
    initializeApp(clienteFirebase, firebase, getAuth(usuario), resultadoLogin);
    firebase.getApp<RealtimeDatabase>(banco);
    banco.url(urlBanco);
    firebaseIniciado = true;
  }

  firebase.loop(); // MANTÉM A AUTENTICAÇÃO E PROCESSA AS RESPOSTAS.

  if (!firebase.ready()) { // SÓ TRATA DADOS DEPOIS QUE O ACESSO ESTIVER PRONTO.
    return;
  }

  if (!loginMostrado) { // CONFIRMA O PRIMEIRO ACESSO E PRIORIZA O ENVIO INICIAL.
    loginMostrado = true;
    Serial.println("Firebase conectado (Realtime Database)");
    enviarLeituras();
  }

  // ATUALIZA PEDIDOS, HORÁRIOS E LEITURAS NO BANCO.
  atualizarPedidos();
  atualizarHorarios();
  enviarLeituras();
}

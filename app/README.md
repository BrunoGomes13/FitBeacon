# FitBeacon app

Aplicativo do aluno para cadastro, detecção BLE, registro de séries, histórico e preferências. O beacon real usa `react-native-ble-plx`, dependência nativa que requer development build; Expo Go não inclui esse módulo.

## Scripts

Execute na raiz do monorepo:

| Comando | Descrição |
|---|---|
| `npm run android --workspace @fitbeacon/app` | Compila/instala o development build em dispositivo selecionado |
| `npm run start --workspace @fitbeacon/app` | Inicia Metro com `expo start --dev-client` |
| `npm run typecheck --workspace @fitbeacon/app` | Typecheck TypeScript |
| `npm run lint --workspace @fitbeacon/app` | ESLint |
| `npm test --workspace @fitbeacon/app` | Testes Node usando `node --test` |

## Configuração Android

Requisitos: Node.js 22+, Android Studio, Android SDK/Platform-Tools, JDK 17 e aparelho com depuração USB autorizada. Configure localmente `app/.env` a partir de `app/.env.example`; variáveis `EXPO_PUBLIC_*` são incluídas no bundle e não devem conter segredos.

```powershell
npm install
npm run android --workspace @fitbeacon/app
```

Em seguida, mantenha Metro em execução:

```powershell
npm run start --workspace @fitbeacon/app
```

Com USB, `adb reverse tcp:8081 tcp:8081` encaminha Metro. Para usar a API via USB, configure `EXPO_PUBLIC_API_URL` para `http://localhost:3000/api/v1` e execute `adb reverse tcp:3000 tcp:3000`; via Wi-Fi, use o IP LAN do computador. Reinicie Metro após mudanças em variáveis Expo.

O plugin BLE (`app.json`, `neverForLocation: false`) declara `BLUETOOTH_SCAN` e `BLUETOOTH_CONNECT` (Android 12+) e as permissões de localização sem limite de versão. A marca `neverForLocation` foi removida porque, no Android 12+, ela faz o sistema filtrar beacons (iBeacon). Em runtime o app pede localização precisa (junto com a aproximada, exigência do Android 12+) em TODAS as versões, mais `BLUETOOTH_SCAN` e `BLUETOOTH_CONNECT` no Android 12+, e exige o serviço de localização ligado. O FitBeacon não coleta nem envia a localização do aluno. Mudança de permissões/plugins requer novo build.

## Variáveis

| Nome | Uso | Exemplo seguro | Obrigatória? |
|---|---|---|---|
| `EXPO_PUBLIC_API_URL` | Base API, terminando em `/api/v1` | `http://localhost:3000/api/v1` com USB reverse | Não; fallback local no cliente |
| `EXPO_PUBLIC_GYM_ID` | Pré-preenche academia no cadastro | `<ID de desenvolvimento>` | Não |
| `EXPO_PUBLIC_BEACON_GYM_UUID` | Filtro de UUID iBeacon | `<UUID autorizado da academia>` | Não; valor padrão no código |
| `EXPO_PUBLIC_BEACON_PROVIDER` | Seleção inicial na tela de diagnóstico | `mock` | Não; não habilita Mock automaticamente no runtime |

Consulte a tabela consolidada na [documentação da raiz](../README.md#variáveis-de-ambiente).

## Telas e estrutura interna

As rotas Expo Router ficam em `app/`:

| Rota | Tela/função |
|---|---|
| `/` | Entrada e carregamento |
| `/onboarding`, `/login`, `/register`, `/forgot-password` | Acesso, consentimento e cadastro |
| `/home` | Início e treino em andamento |
| `/equipment-list`, `/equipment` | Catálogo e detalhe |
| `/workout` | Exercício, séries, cronômetro e descanso |
| `/history`, `/history-detail`, `/reports` | Histórico e indicadores do aluno |
| `/profile`, `/profile-info`, `/settings` | Perfil, privacidade e preferências |
| `/gym-map` | Planta e equipamentos |
| `/diagnostics`, `/gallery` | Diagnóstico BLE/armazenamento e componentes |

Organização do código:

- `src/beacon/`: parser iBeacon, provider BLE/Mock e máquina de estados.
- `src/student/`: runtime BLE, sincronização de eventos e conclusão de sessão.
- `src/api/`: cliente HTTP, armazenamento da fila/rascunho e sincronização.
- `src/state/`: Zustand, preferências e estado de tela.
- `src/theme/`, `src/brand/`, `src/components/`: tokens, escolha de logo e UI reutilizável.
- `tests/`: testes de parser, estados BLE, persistência, recuperação e renderização.

## Detecção BLE

O parser valida anúncio de fabricante Apple (`4C 00`), tipo iBeacon `02 15`, UUID, Major, Minor e TX Power assinado. O beacon identifica equipamento pela combinação UUID/Major/Minor cadastrada para a academia.

Parâmetros padrão de `src/beacon/config.ts`: janela mediana 5, EMA alpha 0,3; entrada após três confirmações acima de `-70 dBm`; saída abaixo de `-78 dBm`; troca se outro beacon tiver vantagem de `6 dB` sustentada por `2 s`; perda de sinal após `10 s`. O limiar de duração é 20 s somente para sessão sem nenhuma série. Os limiares de entrada e saída de cada equipamento (painel, Equipamentos > editar) são carregados após o login e aplicados pela máquina (`src/beacon/equipmentThresholds.ts` e `createBeaconMachine.ts`); sem valores válidos (saída menor que entrada), vale o padrão. Os demais parâmetros (tempo sem sinal, duração mínima) são globais.

O scan BLE é único para o app inteiro (`src/beacon/BleScanHub.ts`): um `BleManager`, um scan em baixa latência e vários ouvintes (runtime do aluno e Diagnóstico), com limite de 4 inícios de scan por 30 s (o Android ignora mais que isso em silêncio). O Diagnóstico tem o alternador "Mostrar iBeacons de qualquer UUID" para achar UUID divergente.

**Manifest nativo e iBeacon:** a pasta `app/android` é gerada (está no `.gitignore`) e o `expo run:android` **não a regera** quando ela já existe: mudar `neverForLocation` no `app.json` não chega ao app instalado. No Android 12+, a marca `neverForLocation` em `BLUETOOTH_SCAN` faz o sistema esconder iBeacons do app (o nRF Connect vê o beacon e o FitBeacon não). Por isso `npm run android` agora roda antes `scripts/check-android-manifest.mjs --fix`, que remove `neverForLocation` e o `maxSdkVersion` da localização no `AndroidManifest.xml` de origem (guardando `AndroidManifest.xml.bak`). Para só conferir: `npm run check:manifest --workspace @fitbeacon/app` (também avisa se o último build foi gerado com um manifest ruim). Além disso, o manifest da própria biblioteca `react-native-ble-plx` declara `BLUETOOTH_SCAN` com `neverForLocation`, e o Android reintroduz a marca no build a menos que o manifest do app a remova com `tools:remove="android:usesPermissionFlags"`; o plugin `plugins/withBeaconManifest.cjs` (registrado no `app.json`) faz isso em todo `prebuild`, e o verificador faz o mesmo na pasta nativa já gerada e confere os manifests mesclados do último build (a prova real). A alternativa limpa é `npx expo prebuild --platform android --clean`, que descarta qualquer ajuste manual na pasta nativa.

**Teste de Bluetooth (modo desenvolvedor):** Configurações > Desenvolvedor > Teste de Bluetooth (ou pelo Diagnóstico). A tela pede as permissões, confere cada uma, o serviço de localização e o estado da busca, conta os anúncios recebidos, lista os dispositivos vistos (marcando os iBeacons com UUID, Major e Minor) e dá um veredito em português do que impede o app de ver o beacon. O relatório copiado não contém nomes nem endereços de aparelhos de terceiros. A lógica fica em `src/beacon/bluetoothTestVerdict.ts` (testada sem celular).

**O consentimento não liga nem desliga a detecção:** o scan, a abertura da tela do equipamento e o banner "Você está próximo" funcionam com ou sem consentimento. O consentimento só decide se o treino é REGISTRADO (o serviço de conclusão recebe `trackingConsent` e não grava sem ele); desligá-lo apaga o rascunho salvo. A tela Teste de Bluetooth tem o cartão "O treino abriria?", que confere, para cada iBeacon visto, o cadastro no painel (UUID, Major e Minor idênticos), o sinal contra o limiar de entrada e o consentimento. O treino só abre sozinho nas telas Início, Equipamento, Treino e Diagnóstico (a tela de Teste de Bluetooth apenas mede).

**O Bluetooth não depende da API:** o scan começa assim que as permissões são concedidas. O catálogo da academia é carregado em segundo plano; quando chega, o app passa a aceitar só os beacons cadastrados (de qualquer UUID, `src/beacon/advertisementFilter.ts`); até lá, vale o UUID de `EXPO_PUBLIC_BEACON_GYM_UUID`.

O provider Mock emite leituras apenas quando acionado. No runtime, ele depende de modo desenvolvedor e controle Mock ativos; o app abre o Mock ocioso. `EXPO_PUBLIC_BEACON_PROVIDER` inicializa a seleção da tela de diagnóstico, não o runtime.

## Treino, conclusão e persistência

O treino conserva equipamento, exercício e origem (`beacon` ou `manual`). Cada série atualiza o checkpoint; o tempo é calculado pelos horários de início/retomada, pausas e tempo acumulado, não por gravações a cada segundo.

Finalizar manualmente, afastar-se, perder sinal e recuperar um rascunho usam o fluxo único e idempotente por `clientSessionId`. A sessão e as séries são gravadas localmente antes do envio. Uma falha da API não remove a cópia local. Sessão com uma ou mais séries não é descartada por curta duração; sem séries, o mínimo é 20 s.

A fila e os rascunhos usam arquivos JSON versionados no diretório privado do app e gravação atômica. Itens antigos do SecureStore são migrados; arquivos vazios/inválidos são isolados em quarentena. Se o arquivo falhar, o app tenta SecureStore em blocos pequenos e então memória/envio imediato. Tokens permanecem no SecureStore. Rede indisponível mantém sessões pendentes; respostas de cliente não recuperáveis ficam na lista de falhas para tentar novamente ou descartar. O limite padrão da fila é 50 itens.

Ao reabrir com rascunho não concluído, o runtime recupera e conclui/enfileira antes de retomar a detecção. O Histórico permite inspecionar pendências/falhas e acionar a recuperação prevista pela UI. Revogar consentimento limpa os dados pendentes locais, mas não remove sessões já salvas no servidor.

Fluxo de implementação: [docs/design/FLUXO_CONCLUSAO_TREINO.md](../docs/design/FLUXO_CONCLUSAO_TREINO.md). Testes e roteiro Samsung: [docs/TESTES.md](../docs/TESTES.md).

## Privacidade e convenções

Cadastro pede consentimento de rastreamento, que pode ser revogado no perfil. A API recebe identificadores necessários à conta, mas o CPF completo não deve ir a logs nem ao painel; sessões enviadas são agregadas nos relatórios administrativos. A tela de privacidade informa que exportação/exclusão automatizada do lado da API ainda não está implementada.

Use tokens de tema/componentes existentes, respeite safe areas e mantenha providers substituíveis nos testes. Não persista leituras BLE contínuas ou dados de sessão fora do fluxo consentido.

Para decisões do monorepo, consulte [docs/ARQUITETURA.md](../docs/ARQUITETURA.md); problemas de Metro, Dev Client e Android estão em [docs/SOLUCAO_DE_PROBLEMAS.md](../docs/SOLUCAO_DE_PROBLEMAS.md). A paleta aprovada está em [docs/design/ESPECIFICACAO_VISUAL.md](../docs/design/ESPECIFICACAO_VISUAL.md).

## Teste manual essencial

Com API/Metro ativos e usuário de desenvolvimento autorizado: conceda consentimento, ative Desenvolvedor e Mock, simule aproximação, inicie treino, registre séries, finalize ou simule afastamento, e confira Histórico. Depois repita sem rede, feche/reabra o app e confirme a pendência e sincronização após reconectar. Para checklist completo, use [docs/TESTES.md](../docs/TESTES.md).

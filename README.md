# AltLive 0.0.5

Compartilhamento de tela integrado ao Discord Desktop para Windows, com ou sem Vencord. A transmissão usa VDO.Ninja e a descoberta de sessões por canal de voz usa Supabase Realtime.

## Como testar a versão 0.0.5

No GitHub Actions, baixe o artefato windows-x64 e extraia o arquivo. Confira os hashes em SHA256SUMS.txt. Escolha apenas uma das duas opções.

**Instalador independente, com ou sem Vencord** — Feche o Discord Stable pela bandeja, execute AltLive-v0.0.5-Sem-Vencord.exe e escolha Instalar. Abra o Discord normalmente. A integração usa os arquivos em %APPDATA%\AltLiveDesktop e troca app.asar por um carregador, mantendo o original em _app.asar na mesma pasta. Se o carregador padrão do Vencord já existir, o instalador guarda uma cópia dele em AltLive-Vencord.original e abre os dois juntos. O plugin AltLive do Vencord fica pausado em memória enquanto a integração independente está ativa. As preferências, os demais plugins e os temas são preservados. Carregadores desconhecidos interrompem a instalação. Para desfazer, feche o Discord e escolha Remover no mesmo instalador. Após uma atualização do Discord, pode ser necessário abrir o instalador novamente e escolher Atualizar ou reparar. Nenhuma atualização automática do carregador é feita.

**Apenas o plugin do Vencord** — Use AltLive-v0.0.5-Windows-x64.zip. Siga o procedimento de cópia manual abaixo ou indique o ZIP local no instalador PowerShell da mesma branch. O instalador online busca a última versão publicada.

Esta modificação é experimental e não oficial. O instalador não é assinado. Os testes automatizados usam simulações. Ainda é necessário confirmar uma chamada real entre dois computadores.

## Fusão com a interface VdoNinja 1.3.1

Esta é uma compilação de teste do AltLive, sem publicação ou atestação do GitHub. O instalador online baixa a versão publicada, que pode ser diferente desta cópia. Para testar a fusão, use o pacote local e mantenha backup privado da pasta dist. Não ative o VdoNinja independente junto com o AltLive.

- Abra Compartilhar tela acima do perfil ou no chat. Selecione a fonte, confira o nome, o áudio e a sala e confirme. As prévias se atualizam enquanto o seletor está visível. A resolução máxima fica salva.
- Trocar janela mantém o link, desliga o áudio e exige nova confirmação. Se a fonte mudar antes da autorização, a captura é encerrada. O auxiliar C++ continua bloqueando a captura direta de áudio do Discord e informa quando a janela é minimizada.
- A transmissão mostra duração e contagem de espectadores. A identificação pelo nome é opcional em Mais opções e usa a presença da chamada. A contagem é uma estimativa. Participantes podem declarar dados incorretos.
- O selo de perfil é opcional e limitado à chamada. Avisar no chat envia uma mensagem pela conta do usuário sem o link e tenta removê-la no encerramento. O chat pode ser lido fora da chamada. As opções de áudio, mensagem e perfil começam desligadas a cada transmissão.
- Assistir solicita o convite cifrado. O cinema suporta chat lateral, destaque, miniplayer móvel, volume por pessoa, tela cheia, PiP e janela destacada. Na janela destacada, use F11, M e as setas para cima e para baixo. Um link direto copiado manualmente dispensa o pedido e pode ser repassado.
- Trocar, entrar ou sair de chamada encerra a captura e os players. É possível transmitir fora de uma chamada com convite manual. O cliente não participa da sala pública do VdoNinja e não exige migração de SQL.
- O cinema adiciona https://vdo.ninja a frame-src e usa um iframe restrito. O endereço de reprodução fica acessível ao cliente local e aos plugins que podem ler o DOM. Instale apenas plugins confiáveis.

O código de interface, os preloads e partes do processo nativo foram adaptados do código-fonte VdoNinja 1.3.1 fornecido para esta fusão, sob GPLv3. A base é o AltLive 9a46f83. A pasta desktop contém o adaptador e o instalador para uso direto, com componentes do mesmo projeto.

## Instalação com Vencord e segurança

Baixe o ZIP Windows x64 em [Releases](https://github.com/1chard/AltLive/releases/latest). Consulte a [política de segurança](SECURITY.md) para verificar a procedência e conhecer os alertas anteriores. No PowerShell, compare o resultado de `Get-FileHash .\AltLive-v0.0.5-Windows-x64.zip` com SHA256SUMS.txt. Pare se houver divergência ou alerta do antivírus.

1. Use Discord Stable com o Vencord padrão no Windows 11 x64. Encerre o Discord pela bandeja.
2. Extraia o ZIP e abra `%APPDATA%\Vencord`. Se não encontrar `dist\patcher.js`, confira a instalação antes de continuar.
3. Guarde a pasta dist atual como backup em local privado. Copie a dist extraída para o lugar dela. A troca substitui a compilação inteira.
4. Abra o Discord, habilite AltLive nas configurações do Vencord e entre em uma chamada. Selecione a fonte e confira o indicador de áudio. Para desfazer a troca, feche o Discord e restaure o backup.

### Instalador automático (Windows)

Em `installer/` há um instalador que baixa automaticamente a última release do GitHub, valida o `SHA256SUMS.txt`, faz backup da pasta `dist` atual, ativa o plugin e permite restaurar a versão anterior:

- **Direto pelo PowerShell (`irm`):**

      irm https://raw.githubusercontent.com/1chard/AltLive/main/installer/AltLive-Installer.ps1 | iex

  Com parâmetros:

      & ([scriptblock]::Create((irm https://raw.githubusercontent.com/1chard/AltLive/main/installer/AltLive-Installer.ps1))) -Mode Install -Yes

- **Automático:** execute `installer\AltLive-Installer.bat` (baixa e executa o `.ps1` mais recente da branch `main`).
- **PowerShell:** execute `.\installer\AltLive-Installer.ps1` para abrir o menu interativo, ou use parâmetros:
  - `-Mode Install` / `-Mode Update` / `-Mode CheckUpdate` / `-Mode Restore` / `-Mode Status`
  - `-VencordDir "C:\caminho\Vencord"` para apontar outra pasta do Vencord
  - `-ZipPath ".\AltLive-v0.0.5-Windows-x64.zip"` para instalar de um ZIP local
  - `-Yes` para confirmar automaticamente

## Publicação automática

O [GitHub Actions](https://github.com/1chard/AltLive/actions/workflows/release.yml) executa a auditoria npm do AltLive, testes, verificação TypeScript e compilação em Windows. O build usa o lockfile do Vencord no commit abaixo. Para reproduzir localmente, use Node 26, pnpm 12.15.0, PowerShell 7, MSVC x64 e Windows SDK. Execute npm ci e npm test, coloque um checkout limpo do commit em Vencord/ e execute `./scripts/build.ps1`.

Pull requests, main e execuções manuais produzem apenas artefatos de teste. Para lançar uma versão, atualize as versões, aguarde o build da main e envie uma tag vX.Y.Z correspondente ao package.json. Apenas o job de publicação da tag pode gravar releases. Ele verifica o SHA-256 e gera a atestação do ZIP no GitHub antes da publicação.

## Organização

- **plugin/** contém o plugin TypeScript e a interface React.
- **audio/window.cpp** contém o auxiliar de captura de áudio para Windows x64.
- **audio/vdo-audio.js** contém o script de preload da captura.
- **supabase/Configurar.sql** prepara um projeto Supabase dedicado. A migração desativa as políticas e a função de entrada antigas. Habilite autenticação anônima.
- **installer/AltLive-Installer.ps1** e **installer/AltLive-Installer.bat** baixam a última release oficial do GitHub, validam o SHA-256, fazem backup e instalam ou restauram o AltLive no Vencord local.
- **installer/Instalar.cs** contém o fonte do instalador original para revisão. Ele depende de um recurso de compilação chamado payload, ausente neste repositório.
- **tests/** contém simulações de presença e interface, além do teste SQL em PGlite.

## Desenvolvimento

A referência externa é o [Vencord no commit 6955774](https://github.com/Vendicated/Vencord/tree/69557744dcd57933f60172bb725d8967eb2b1b9f). No projeto Vencord, o plugin ocupa src/userplugins/altLive e usa @supabase/supabase-js 2.120.1. O auxiliar usa C++17, MSVC e Windows SDK. O preload e o auxiliar são componentes separados do plugin.

Para rodar os testes locais com Node.js e npm na raiz deste repositório, execute

    npm ci --ignore-scripts
    npm test

Os testes usam dados simulados e banco local em memória. Eles não validam uma transmissão real no Discord nem a instalação no Windows.

## Privacidade e limites

A configuração contém apenas a URL e a chave publicável do Supabase. Cada instalação inicia uma sessão anônima. A função alt_enter autoriza uma sala de presença por conta para novas conexões, com até 10 entradas por minuto em janela fixa. O cliente renova a autorização de duas horas a cada 45 minutos. A autorização do Realtime pode ficar em cache em conexões existentes.

O cliente espera três segundos entre pedidos. Cada transmissor processa até cinco tentativas por ID declarado e 30 no total por minuto, com até oito respostas simultâneas. São limites locais. A cota do banco limita entradas por conta, não todas as mensagens nem novas contas.

Um cliente modificado pode consultar a presença de um canal conhecido e declarar o ID de um participante. O transmissor verifica a lista local de voz e cifra o convite individualmente com ECDH P-256 e AES-GCM. Isso não autentica a identidade Discord. O pedido expira no cliente em 15 segundos. Quem já recebeu o link pode compartilhá-lo até a transmissão terminar.

## Licença

GPL-3.0-or-later. Consulte LICENSE.

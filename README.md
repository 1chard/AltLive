# AltLive 0.0.4

Plugin de compartilhamento de tela para Vencord no Discord Desktop para Windows. A transmissão usa VDO.Ninja e a descoberta de sessões por canal de voz usa Supabase Realtime.

## Instalação e segurança

Baixe o ZIP Windows x64 em [Releases](https://github.com/1chard/AltLive/releases/latest). Consulte a [política de segurança](SECURITY.md) para verificar a procedência e conhecer os alertas anteriores. No PowerShell, compare o resultado de `Get-FileHash .\AltLive-v0.0.4-Windows-x64.zip` com SHA256SUMS.txt. Pare se houver divergência ou alerta do antivírus.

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
  - `-ZipPath ".\AltLive-v0.0.4-Windows-x64.zip"` para instalar de um ZIP local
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

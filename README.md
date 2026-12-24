# AltLive 0.0.5

Compartilhe uma janela ou a tela inteira e assista às transmissões da sua chamada no Discord Desktop para Windows. O AltLive oferece prévias, áudio opcional, modo cinema e uma janela de vídeo que pode ficar sobre os outros aplicativos.

## Instalação

Use o Discord Stable no Windows 11 x64. [Baixe a versão 0.0.5](https://github.com/1chard/AltLive/releases/tag/v0.0.5) e escolha uma das opções abaixo.

| Opção | Arquivo | Quando usar |
| --- | --- | --- |
| **Nativa** | `AltLive-v0.0.5-Nativo.exe` | Para instalar diretamente no Discord, com ou sem Vencord |
| **Plugin do Vencord** | `AltLive-v0.0.5-Windows-x64.zip` | Para usar o AltLive como plugin, substituindo a compilação do Vencord |

Confira o SHA-256 do arquivo em `SHA256SUMS.txt` da mesma release. O instalador e o auxiliar de áudio não têm assinatura Authenticode. Se o hash divergir ou o antivírus emitir um alerta, interrompa a instalação. Veja a [política de segurança](SECURITY.md).

### Versão nativa

1. Encerre o Discord pelo ícone na bandeja do Windows.
2. Abra `AltLive-v0.0.5-Nativo.exe` e clique em **Instalar**.
3. Abra o Discord e procure **Compartilhar tela** acima do seu perfil.

**Se você usa Vencord**, pode mantê-lo instalado. A integração reconhece o carregador padrão e preserva os temas, as configurações e os demais plugins. Se o plugin AltLive estiver ativo, a versão nativa o pausa em memória para evitar dois painéis.

O instalador guarda os arquivos em `%APPDATA%\AltLiveDesktop`. Ele substitui o carregador `app.asar`, mantendo o original do Discord em `_app.asar` e, quando aplicável, o carregador anterior do Vencord em `AltLive-Vencord.original`. A instalação para se encontrar uma modificação desconhecida.

Para **atualizar, reparar ou desinstalar**, feche o Discord, abra o mesmo instalador e escolha a ação desejada. A desinstalação restaura a inicialização anterior. Uma atualização do Discord pode exigir reparo.

### Menu do instalador

Baixe `AltLive-Installer.ps1` e `AltLive-Installer.bat` da mesma release para a mesma pasta. Abra o BAT para escolher entre a versão nativa e o plugin. Para usar o PowerShell, abra a pasta do instalador e execute um dos comandos.

| Ação | Comando |
| --- | --- |
| Instalar ou atualizar a versão nativa | `.\AltLive-Installer.ps1 -Mode InstallNative` |
| Desinstalar a versão nativa | `.\AltLive-Installer.ps1 -Mode UninstallNative` |
| Instalar o plugin do Vencord | `.\AltLive-Installer.ps1 -Mode Install` |
| Restaurar o Vencord anterior | `.\AltLive-Installer.ps1 -Mode Restore` |
| Consultar versões instaladas | `.\AltLive-Installer.ps1 -Mode Status` |

Para usar o executável nativo local, acrescente `-NativePath .\AltLive-v0.0.5-Nativo.exe` ao comando de instalação ou desinstalação. Mantenha `SHA256SUMS.txt` ao lado do executável. Para o plugin, use `-ZipPath` com o caminho do ZIP.

### Instalação manual do plugin

Feche o Discord, extraia o ZIP e guarde uma cópia privada de `%APPDATA%\Vencord\dist`. Substitua essa pasta pela `dist` extraída e ative **AltLive** nas configurações do Vencord. Para remover o plugin instalado manualmente, feche o Discord e restaure a pasta salva.

## Compartilhar e assistir

- **Transmitir** — Selecione uma fonte, confira a prévia, a resolução, o áudio e a chamada. Clique em **Transmitir**. Fechar o painel mantém a captura.
- **Trocar janela** — A troca mantém o link, exige nova confirmação e desliga o áudio. Reative o som se quiser compartilhar o áudio da nova fonte.
- **Avisar no chat** — Se você ativar essa opção, o AltLive envia um aviso pela sua conta sem incluir o convite e tenta apagá-lo ao encerrar. O selo do perfil fica restrito à chamada.
- **Assistir** — Clique em **Assistir** ou no selo **AO VIVO**. Use o modo cinema, o miniplayer, o picture-in-picture ou a janela destacada. Nessa janela, use F11 para tela cheia, M para silenciar e as setas para ajustar o volume.
- **Encerrar** — Clique em **Encerrar** acima do perfil. Entrar, sair ou trocar de chamada também encerra a captura e os players.

## Privacidade

O áudio, a mensagem no chat e a exibição no perfil começam desligados. O áudio de um aplicativo pode incluir outras abas. A contagem de espectadores é aproximada. Exibir seu nome ao assistir é opcional.

A transmissão usa o serviço [VDO.Ninja](https://vdo.ninja). O Supabase Realtime coordena a descoberta na chamada. O AltLive confere a presença local e cifra o convite individualmente, mas a presença não autentica a identidade do Discord. **Quem receber um link direto pode assistir e repassá-lo.** Para interromper o acesso, encerre a transmissão.

## Compilação

Use Node.js 26, pnpm 12.15.0, PowerShell 7, MSVC x64, Windows SDK e o compilador C# do .NET Framework 4. Coloque o [Vencord no commit 6955774](https://github.com/Vendicated/Vencord/tree/69557744dcd57933f60172bb725d8967eb2b1b9f) em `Vencord/` e execute na raiz do repositório

```powershell
npm ci --ignore-scripts
npm test
./scripts/build.ps1
```

Os pacotes e a lista de hashes ficam em `build/out/`. O [GitHub Actions](https://github.com/1chard/AltLive/actions/workflows/release.yml) publica releases apenas para tags compatíveis com a versão de `package.json`.

## Licença

[GPL-3.0-or-later](LICENSE) · [Créditos e licenças de terceiros](NOTICE.md)

# CanalCast 0.0.1

Plugin de compartilhamento de tela para Vencord no Discord Desktop para Windows. A transmissão usa VDO.Ninja e a descoberta de sessões por canal de voz usa Supabase Realtime.

## Organização

- **plugin/** contém o plugin TypeScript e a interface React.
- **audio/window.cpp** contém o auxiliar de captura de áudio para Windows x64.
- **audio/vdo-audio.js** contém o script de preload da captura.
- **supabase/Configurar.sql** prepara um projeto Supabase dedicado. O SQL cria dados de acesso. Guarde o código retornado em privado.
- **installer/Instalar.cs** contém o fonte do instalador original para revisão. Ele depende de um recurso de compilação chamado payload, ausente neste repositório.
- **tests/** contém simulações de presença e interface, além do teste SQL em PGlite.

## Desenvolvimento

A referência externa é o [Vencord no commit 6955774](https://github.com/Vendicated/Vencord/tree/69557744dcd57933f60172bb725d8967eb2b1b9f). No projeto Vencord, o plugin ocupa src/userplugins/canalCast e usa @supabase/supabase-js 2.120.1. O auxiliar usa C++17, MSVC e Windows SDK. O preload e o auxiliar são componentes separados do plugin.

Para rodar os testes locais com Node.js e npm na raiz deste repositório, execute

    npm ci --ignore-scripts
    npm test

Os testes usam dados simulados e banco local em memória. Eles não validam uma transmissão real no Discord nem a instalação no Windows.

## Privacidade

Mantenha sala.json fora do Git. Esse arquivo contém o código privado do grupo. Compartilhar o áudio do sistema pode incluir notificações e sons de outros aplicativos. Use apenas fontes que tenha autorização para transmitir.

## Licença

GPL-3.0-or-later. Consulte LICENSE.

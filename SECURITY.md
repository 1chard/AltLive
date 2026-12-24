# Segurança do AltLive

## Como relatar um problema

Use [Report a vulnerability](https://github.com/1chard/AltLive/security/advisories/new) para enviar um relato privado. Indique a versão do AltLive, a versão do Windows, os passos para reproduzir, o impacto e o comportamento esperado. Para um alerta de antivírus, inclua fornecedor, nome da detecção, arquivo e SHA-256.

Remova tokens, links de transmissão, identificadores pessoais e capturas de conversas. Não publique essas informações em issues. A manutenção de segurança se concentra na versão mais recente. Não há prazo garantido de resposta.

## Antes de instalar

Use a [release oficial](https://github.com/1chard/AltLive/releases/latest). Compare o SHA-256 do arquivo baixado com SHA256SUMS.txt. Com GitHub CLI, verifique também a procedência com `gh attestation verify ARQUIVO --repo 1chard/AltLive`. Se a verificação falhar ou houver alerta, interrompa a instalação. Um hash confere a integridade do download. A atestação identifica o fluxo que produziu o pacote. Nenhum dos dois garante ausência de vulnerabilidades.

O instalador nativo troca o carregador de inicialização do Discord, guarda o original e reconhece o Vencord padrão. O ZIP do plugin substitui a compilação do Vencord e pode afetar plugins personalizados. Alterações no cliente podem violar os termos do Discord. O instalador nativo e o auxiliar não têm assinatura Authenticode. O [auxiliar antigo](https://www.virustotal.com/gui/file/e1d94b5e9f35484a33ddd1ed3d2ce21edceb62e17f7a87c1cb81b2f7132ff79d) e o [instalador legado](https://www.virustotal.com/gui/file/65b03c9ad0bfdc1413bae8bcadf84766c4741b021656a5ceda72714000372ea2) tiveram detecções inconclusivas. Os resultados se referem apenas àqueles hashes. O instalador legado fica fora da release. Mantenha as proteções do Windows ativas.

## Dados e permissões

- A lista de fontes e miniaturas é obtida localmente. A confirmação autoriza uma captura da fonte escolhida, com verificação de ID, título e origem do VDO.Ninja. A janela de captura bloqueia câmera e microfone. A página remota do VDO.Ninja recebe a mídia para transmiti-la ao espectador.
- O áudio é opcional. VdoWindowAudio.exe usa o loopback por processo do Windows e envia PCM por pipe ao plugin. A enumeração da árvore de processos ajuda a excluir o Discord. O modo aplicativo pode incluir outras abas. O modo sistema pode expor notificações e outras instâncias do Discord. Confira o indicador e encerre a transmissão antes de abrir conteúdo sensível.
- O Supabase recebe a sessão anônima, ID do canal, IDs declarados ao transmitir ou pedir acesso, chaves públicas temporárias e respostas cifradas. A sessão fica no armazenamento local do Vencord ou no banco IndexedDB AltLiveDesktop da versão nativa. O banco mantém a última sala, horário da janela e contador por conta.
- ECDH P-256 e AES-GCM protegem a entrega do convite. A lista de voz local não autentica a identidade do Discord. Quem conhece o ID do canal pode tentar consultar presença ou se passar por um participante. Um link copiado permanece utilizável durante a transmissão. Para interromper o acesso, encerre a transmissão. Ocultar o anúncio é insuficiente.
- Nunca inclua chaves administrativas, tokens ou configurações privadas em commits, artefatos ou relatórios. A chave publicável depende das permissões e políticas do banco.

## Limites da validação

Os testes simulam Discord e Electron. O CI verifica autorização, separação de salas, limites SQL e desligamento do auxiliar. Teste áudio, isolamento de chamada e reprodução em dois computadores antes de compartilhar informação sensível.

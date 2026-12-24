// Aviso no chat da própria chamada: sai quando a transmissão começa e some quando ela termina.
import { alertUser } from "./avisos";
import { capture } from "./capture";
import { keep, kept } from "./config";
import { session } from "./session";
import { canWrite, deleteMessage, sendMessage } from "./discord";

interface Notice { channel: string; message: string; }
/** Avisos no ar, guardados para serem apagados na próxima abertura se o Discord fechar ou a internet cair no meio. */
const SAVED = "avisos";

/** sent devolve o código da mensagem, ou vazio se não deu para enviar. */
let current: { channel: string; stream: string; sent: Promise<string>; } | undefined;
let checkedSaved = false;

const remember = (change: (list: Notice[]) => Notice[]) => keep(SAVED, change(kept<Notice[]>(SAVED) ?? []));

async function post(channel: string) {
    if (!/^\d{16,20}$/.test(channel) || !canWrite(channel)) {
        alertUser("Você não pode escrever no chat desta chamada. Copie o link e envie por outro lugar.");
        return "";
    }
    let message: string;
    try {
        message = await sendMessage(channel, "🔴 Estou ao vivo no AltLive. Entre nesta chamada e clique em Assistir no painel do AltLive.");
    } catch {
        alertUser("Não deu para avisar no chat da chamada. A transmissão continua.");
        return "";
    }
    remember(list => [...list, { channel, message }]);
    return message;
}

async function remove({ channel, message }: Notice) {
    if(!/^\d{16,20}$/.test(channel)||!/^\d{16,20}$/.test(message))return;
    try {
        await deleteMessage(channel, message);
    } catch (error) {
        // Sem internet, tenta de novo na próxima abertura. Já apagada ou sem acesso, não adianta insistir.
        const status = (error as { status?: number; })?.status ?? 0;
        if (status < 400 || status >= 500 || status === 429) return;
    }
    remember(list => list.filter(n => n.message !== message));
}

/** Deixa o chat igual à transmissão. Chamada a cada mudança de estado. */
export function syncChat() {
    if (!checkedSaved) {
        checkedSaved = true;
        kept<Notice[]>(SAVED)?.forEach(remove);
    }
    // Uma falha passageira na captura não apaga nem repete o aviso: cada transmissão tem o seu código.
    const channel = capture.active && capture.chat && session.live && capture.announceIn===session.room ? session.room : "";
    if (current && (current.channel !== channel || current.stream !== capture.id)) {
        const { channel: where, sent } = current;
        current = undefined;
        void sent.then(message => { if (message) void remove({ channel: where, message }); });
    }
    if (channel && !current) current = { channel, stream: capture.id, sent: post(channel) };
}

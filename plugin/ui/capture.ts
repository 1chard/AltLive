// Transmissão deste PC.
import { alertUser, notify } from "./avisos";
import { native } from "./config";
import { callOf, nameOf, user } from "./discord";
import { announce, setProfile, profiles, session, update } from "./session";

export interface Source { originalName:string; id: string; name: string; icon: string; preview: string; }

const newId = () => crypto.randomUUID().replaceAll("-", "");
const EMPTY = { opening: false, active: false, manual: false, audio: "off", viewers: 0, minimized: false, error: "", source: undefined as Source | undefined, height: 0, since: 0, chat:false, onProfile: false, room: "" };

export const capture = {
    ...EMPTY,
    id: newId(),
    /** O que foi transmitido por último já vem escolhido na próxima vez. */
    lastSource: "",
    /** Chamada que deve ser avisada, no chat e com o selo AO VIVO. Vazio: só quem tem o link assiste. */
    announceIn: ""
};
/** Muda quando a captura começa, termina ou o canal troca. Consultas antigas são descartadas. */
let epoch = 0;
let polling = false, pollAgain = false;

export const link = () => "https://vdo.ninja/?view=" + capture.id;
const inform = (title: string, body: string) => notify({ title, body });

export function person(uid: string, fallback: string) {
    // O convite traz o ID de quem transmite. Só vale o nome de quem está mesmo na chamada ou escolheu aparecer no perfil.
    const known = !!session.room && callOf(uid) === session.room || !!uid && profiles.streams.some(s => s.uid === uid);
    return { name: known && nameOf(uid) || fallback, avatar: known ? user(uid)?.getAvatarURL(undefined, 80, false) : undefined };
}

/** Nomes de quem está assistindo pela chamada. Quem abriu o link no navegador só entra na conta. */
export function watcherNames(most: number) {
    const names = capture.active ? session.watching(capture.id).map(nameOf).filter(Boolean) : [];
    if (!names.length) return "";
    const shown = names.slice(0, most), others = Math.max(names.length, capture.viewers) - shown.length;
    if (others) shown.push("mais " + others);
    return shown.length > 1 ? shown.slice(0, -1).join(", ") + " e " + shown.at(-1) : shown[0];
}

export function reset(error = "") {
    epoch++;
    setProfile(false);
    Object.assign(capture, EMPTY, { id: newId(), announceIn: "", error });
}

export async function start(source: Source, options: { chat:boolean; audio: boolean; height: number; announceIn: string; onProfile: boolean; }) {
    if (capture.opening || options.announceIn && options.announceIn!==session.room) return;
    reset();
    const mine = epoch;
    Object.assign(capture, { opening: true, chat:options.chat, lastSource: source.id, source, height: options.height, announceIn: options.announceIn, onProfile: options.onProfile, room: session.room, audio: options.audio ? "starting" : "off" });
    update();
    try {
        await native.publish(capture.id, { id: source.id, name:source.originalName, audio: options.audio, height: options.height });
    } catch {
        if (epoch !== mine) return;
        // Estado fora de sincronia com o processo principal: limpar libera a próxima tentativa.
        await native.stopPublisher().catch(() => { });
        if (epoch !== mine) return;
        reset("Não foi possível abrir o transmissor. Tente de novo.");
        update();
    }
}

/** Troca o que está no ar. O link, o canal e quem assiste continuam os mesmos. */
export async function change(source: Source) {
    const mine = epoch;
    try {
        await native.changeSource(source.id, source.originalName);
    } catch {
        if (epoch === mine) alertUser("Não deu para trocar. A janela pode ter sido fechada ou minimizada.");
        return;
    }
    if (epoch !== mine) return;
    Object.assign(capture, { source, audio:"off", lastSource: source.id });
    update();
    void poll();
}

export const soundOn = () => capture.audio === "on" || capture.audio === "starting";
export async function toggleSound() {
    await native.setAudio(!soundOn()).catch(() => { });
    void poll();
}

export async function stop() {
    reset();
    update();
    await native.stopPublisher().catch(() => { });
    void poll();
}

export function toggleAnnounce() {
    capture.announceIn = capture.announceIn ? "" : session.room;
    if(!capture.announceIn)capture.chat=capture.onProfile=false;
    // Depois de avisar uma chamada, a transmissão passa a ser dela e termina junto.
    if (capture.announceIn) capture.room = session.room;
    update();
    void poll();
}
export function toggleProfile() {
    capture.onProfile = !capture.onProfile;
    update();
    void poll();
}

/** A pessoa trocou de canal. A transmissão da chamada antiga termina: o vídeo nunca segue para outra sala. */
export function moved() {
    reset();
}

/** Confere a captura no processo principal e mantém o convite da sala igual a ela. */
export async function poll() {
    if (!(capture.opening || session.live)) return;
    if (polling) return void (pollAgain = true);
    polling = true;
    pollAgain = false;
    const mine = epoch;
    try {
        const now = await native.captureState();
        if (epoch !== mine) return;
        if (capture.opening && !now.open) {
            const { active } = capture;
            reset(now.failed || !active ? now.reason || "A transmissão não começou." : "");
            update();
            if (capture.error) inform(active ? "Transmissão interrompida" : "Transmissão não iniciada", capture.error);
            else if (now.reason) inform("Transmissão encerrada", now.reason);
        } else if (capture.opening && (now.active !== capture.active || now.manual !== capture.manual || now.audio !== capture.audio || now.viewers !== capture.viewers || now.minimized !== capture.minimized)) {
            if (now.active && !capture.active) capture.since = Date.now();
            const lostAudio = now.audio !== capture.audio && (now.audio === "failed" || now.audio === "blocked");
            Object.assign(capture, { active: now.active, manual: now.manual, audio: now.audio, viewers: now.viewers, minimized: now.minimized });
            update();
            if (lostAudio) inform("Transmitindo sem som", now.audio === "blocked"
                ? "O som do Discord não pode ser capturado. O vídeo continua."
                : "O som parou. O vídeo continua. Para tentar de novo, abra o painel e ligue o som.");
        }
        const publish = capture.active && !!capture.announceIn && capture.announceIn === session.room;
        if (session.phase === "online" && session.live !== publish)
            await announce(publish ? capture.id : "");
        setProfile(publish && capture.onProfile);
    } catch {
        // Falha isolada na consulta: tenta de novo no próximo ciclo.
    } finally {
        polling = false;
        if (pollAgain) void poll();
    }
}

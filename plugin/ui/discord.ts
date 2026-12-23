import { ChannelStore, SelectedChannelStore, UserStore, VoiceStateStore, PermissionStore, RestAPI, NavigationRouter } from "@webpack/common";
import { findByProps, findStore } from "@webpack";
// O que o VdoNinja usa de dentro do Discord. Se uma atualização do Discord mudar algo, é aqui que se conserta.
interface Request { url: string; body?: unknown; }

/** Tela da chamada: chat aberto ao lado e quem está em destaque. */
interface CallScreen { updateChatOpen(channel: string, open: boolean): void; selectParticipant(channel: string, who: string | null): void; }
interface CallStore { getSelectedParticipantId(channel: string): string | null | undefined; addChangeListener(fn: () => void): void; }
interface Api { post(request: Request): Promise<{ body: { id: string; }; }>; del(request: Request): Promise<unknown>; }


function attempt<T>(read:()=>T){try{return read();}catch{return undefined;}}
const found={
    get UserStore(){return UserStore;}, get ChannelStore(){return ChannelStore;}, get VoiceStateStore(){return VoiceStateStore;},
    get PermissionStore(){return PermissionStore;}, get SelectedChannelStore(){return SelectedChannelStore;},
    get api(){return RestAPI as unknown as Api;},
    calls:undefined as CallScreen|undefined, callStore:undefined as CallStore|undefined,
    voice:undefined as {selectVoiceChannel(id:string):void}|undefined,
    go:(path:string)=>NavigationRouter.transitionTo(path)
};
export function findCallScreen(){
    found.calls??=attempt(()=>findByProps("updateChatOpen","selectParticipant") as CallScreen);
    found.callStore??=attempt(()=>findStore("ChannelRTCStore") as unknown as CallStore);
    found.voice??=attempt(()=>findByProps("selectVoiceChannel") as typeof found.voice);
}
/* ---------- uso ---------- */
export const me = () => found.UserStore?.getCurrentUser()?.id ?? "";
export const user = (id: string) => id ? found.UserStore?.getUser(id) : undefined;
export const nameOf = (id: string) => { const u = user(id); return u?.globalName || u?.username || ""; };
/** Chamada em que a pessoa está. Vazio: nenhuma. */
export const callOf = (id: string) => id && found.VoiceStateStore?.getVoiceStateForUser(id)?.channelId || "";
export const myCall = () => found.SelectedChannelStore?.getVoiceChannelId() ?? "";
export const onCallChange = (fn: () => void) => found.SelectedChannelStore?.addChangeListener(fn);
/** Amigo, alguém com quem já conversou ou que está na mesma chamada. A sala de todos traz também gente que a pessoa não conhece. */

/* ---------- telas ---------- */
/** Tipos de canal: voz e palco. */
const VOICE = [2, 13];
/** Canal ou conversa que está na tela. */
export const onScreen = () => found.SelectedChannelStore?.getChannelId() ?? "";
/** Canal de voz de servidor: tem tela de chamada própria, com o chat ao lado. */
export const isVoiceRoom = (channel: string) => VOICE.includes(found.ChannelStore?.getChannel(channel)?.type ?? -1);
export const directWith = (id: string) => id && found.ChannelStore?.getDMFromUserId(id) || "";
/** Leva a pessoa até o canal. Não entra na chamada. */
export function visit(channel: string) {
    const known = found.ChannelStore?.getChannel(channel);
    if (known && onScreen() !== channel) attempt(() => found.go?.(`/channels/${known.guild_id || "@me"}/${channel}`));
}
export const joinCall = (channel: string) => { attempt(() => found.voice?.selectVoiceChannel(channel)); };
export const openCallChat = (channel: string) => { attempt(() => found.calls?.updateChatOpen(channel, true)); };
/** Põe a pessoa em destaque na tela da chamada. Vazio volta para a grade. */
export const spotlight = (channel: string, id: string) => { attempt(() => found.calls?.selectParticipant(channel, id || null)); };
export const inSpotlight = (channel: string) => found.callStore?.getSelectedParticipantId(channel) ?? "";
export const onScreenChange = (fn: () => void) => { SelectedChannelStore.addChangeListener(fn); return ()=>SelectedChannelStore.removeChangeListener(fn); };

/* ---------- mensagens ---------- */
const SEND_MESSAGES = 1n << 11n;
const SUPPRESS_EMBEDS = 1 << 2;
/** Início da contagem de tempo do Discord, em 2015. */
const EPOCH = 1_420_070_400_000;
const messages = (channel: string) => `/channels/${channel}/messages`;

export function canWrite(id: string) {
    const channel = found.ChannelStore?.getChannel(id);
    return !!channel && myCall()===id && (!channel.guild_id || !!found.PermissionStore?.can(SEND_MESSAGES, channel));
}
/** Devolve o código da mensagem. */
export async function sendMessage(channel: string, content: string) {
    const nonce = String(BigInt(Date.now() - EPOCH) << 22n);
    const { body } = await found.api!.post({ url: messages(channel), body: { content, flags: SUPPRESS_EMBEDS, nonce, tts: false } });
    return String(body.id);
}
export const deleteMessage = (channel: string, message: string) => found.api!.del({ url: messages(channel) + "/" + message });

/* ---------- quem está em cada linha da tela ---------- */
/** Tipo de canal: conversa entre duas pessoas. */
const DIRECT = 1;
let fiberKey = "";
function fiberOf(element: HTMLElement) {
    if (!(fiberKey in element)) fiberKey = Object.keys(element).find(k => k.startsWith("__reactFiber$")) ?? "";
    return fiberKey ? (element as any)[fiberKey] : undefined;
}
/** De quem é o quadro na tela da chamada. Quadro de transmissão do próprio Discord ou de atividade não conta. */
export function tileUser(element: HTMLElement): string {
    let node = fiberOf(element);
    for (let i = 0; node && i < 24; i++, node = node.return) {
        const participant = node.memoizedProps?.participant;
        if (participant) return participant.user && participant.id === participant.user.id ? String(participant.id) : "";
    }
    return "";
}
/** Os dados que o React guarda no elemento dizem de quem é a linha. */
export function rowUser(element: HTMLElement): string {
    // Na lista de conversas, a linha é da conversa: uma pessoa, ou um grupo, que não tem selo.
    const conversation = !!element.closest('a[href*="/channels/@me/"]');
    let node = fiberOf(element);
    for (let i = 0; node && i < 24; i++, node = node.return) {
        const p = node.memoizedProps;
        if (conversation) {
            if (p?.channel?.recipients) return p.channel.type === DIRECT ? String(p.channel.recipients[0]) : "";
            continue;
        }
        const id = p?.user?.id || p?.voiceState?.userId || p?.userId;
        if (typeof id === "string") return id;
    }
    return "";
}

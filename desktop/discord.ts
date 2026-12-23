// O que o VdoNinja usa de dentro do Discord. Se uma atualização do Discord mudar algo, é aqui que se conserta.
export interface User { id: string; username: string; globalName?: string | null; getAvatarURL(guild?: string, size?: number, animated?: boolean): string; }
interface Channel { id: string; type: number; guild_id?: string | null; }
interface Request { url: string; body?: unknown; }

interface Stores {
    UserStore: { getCurrentUser(): User | undefined; getUser(id: string): User | undefined; };
    VoiceStateStore: { getVoiceStateForUser(id: string): { channelId?: string | null; } | undefined; };
    SelectedChannelStore: { getVoiceChannelId(): string | null | undefined; getChannelId(): string | null | undefined; addChangeListener(fn: () => void): void; removeChangeListener(fn:()=>void):void; };
    ChannelStore: { getChannel(id: string): Channel | undefined; getDMFromUserId(id: string): string | undefined; };
    PermissionStore: { can(permission: bigint, channel: Channel): boolean; };
}
/** Tela da chamada: chat aberto ao lado e quem está em destaque. */
interface CallScreen { updateChatOpen(channel: string, open: boolean): void; selectParticipant(channel: string, who: string | null): void; }
interface CallStore { getSelectedParticipantId(channel: string): string | null | undefined; addChangeListener(fn: () => void): void; }
interface Api { post(request: Request): Promise<{ body: { id: string; }; }>; del(request: Request): Promise<unknown>; }

const NAMES: (keyof Stores)[] = ["UserStore", "VoiceStateStore", "SelectedChannelStore", "ChannelStore", "PermissionStore"];
/**
 * Sem as cinco últimas o VdoNinja funciona: só não leva a pessoa sozinho até a tela da chamada, nem sabe quem é amigo.
 */
export const found: Partial<Stores> & { api?: Api; relations?: { isFriend(id: string): boolean; }; calls?: CallScreen; callStore?: CallStore; voice?: { selectVoiceChannel(channel: string): void; }; go?: (path: string) => void; } = {};

/* ---------- procura ---------- */
interface Runtime { c?: Record<string, { exports?: any; }>; }
/** A página tem vários carregadores de módulos na mesma fila. Todos respondem ao mesmo pedido. */
function runtimes() {
    const list: Runtime[] = [];
    const queue = (window as { webpackChunkdiscord_app?: unknown[]; }).webpackChunkdiscord_app;
    if (!queue) return list;
    const { length } = queue;
    queue.push([[Symbol("VdoNinja")], {}, (runtime: Runtime) => { list.push(runtime); }]);
    if (queue.length > length) queue.pop();
    return list;
}

/** Uma peça estranha do Discord não pode parar a procura. */
function attempt<T>(read: () => T) {
    try { return read(); } catch { return undefined; }
}
function inspect(value: any) {
    if (!value || (typeof value !== "object" && typeof value !== "function")) return;
    // Pelo protótipo e pela lista de nomes, porque os textos traduzidos do Discord dizem ter qualquer nome que se pergunte.
    const name = Object.getPrototypeOf(value)?.constructor?.displayName, own = Object.keys(value);
    const has = (...keys: string[]) => keys.every(k => own.includes(k) && typeof value[k] === "function");
    if (NAMES.includes(name)) found[name as keyof Stores] ??= value;
    else if (name === "ChannelRTCStore") found.callStore ??= value;
    else if (name === "RelationshipStore") found.relations ??= value;
    // Há também uma biblioteca com estes mesmos nomes, que é uma função e não usa a conta da pessoa.
    else if (!found.api && typeof value === "object" && has("get", "post", "put", "patch", "del")) found.api = value;
    else if (!found.calls && has("updateChatOpen", "selectParticipant")) found.calls = value;
    else if (!found.voice && has("selectVoiceChannel")) found.voice = value;
    // A função que troca de tela não tem nome próprio, mas anota o que faz no registro do Discord.
    else if (!found.go && typeof value === "function" && value.length === 2 && Function.prototype.toString.call(value).includes("transitionTo - ")) found.go = value;
}
const complete = () => NAMES.every(name => found[name]);

function search() {
    for (const { c } of runtimes()) {
        for (const id in c) {
            const exports = attempt(() => c[id].exports);
            if (!exports || exports === window) continue;
            attempt(() => inspect(exports));
            if (typeof exports === "object") for (const key in exports) attempt(() => inspect(exports[key]));
        }
    }
}
/** Devolve true quando tudo foi achado e a pessoa já entrou na conta. */
export function findDiscord() {
    if (!complete() || !found.api) search();
    return complete() && !!found.UserStore!.getCurrentUser();
}
/** O Discord só prepara as peças da tela da chamada quando precisa delas. */
export function findCallScreen() {
    if (!found.calls || !found.callStore || !found.voice || !found.go) search();
}
export const missing = () => NAMES.filter(name => !found[name]).concat(found.api ? [] : ["api" as never]).join(", ");

/* ---------- uso ---------- */
export const me = () => found.UserStore?.getCurrentUser()?.id ?? "";
export const user = (id: string) => id ? found.UserStore?.getUser(id) : undefined;
export const nameOf = (id: string) => { const u = user(id); return u?.globalName || u?.username || ""; };
/** Chamada em que a pessoa está. Vazio: nenhuma. */
export const callOf = (id: string) => id && found.VoiceStateStore?.getVoiceStateForUser(id)?.channelId || "";
export const myCall = () => found.SelectedChannelStore?.getVoiceChannelId() ?? "";
export const onCallChange = (fn: () => void) => found.SelectedChannelStore?.addChangeListener(fn);
/** Amigo, alguém com quem já conversou ou que está na mesma chamada. A sala de todos traz também gente que a pessoa não conhece. */
export const knows = (id: string) => !!id && !!attempt(() => found.relations?.isFriend(id) || directWith(id) || myCall() && callOf(id) === myCall());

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
export const onScreenChange = (fn:()=>void)=>{const store=found.SelectedChannelStore!;store.addChangeListener(fn);return ()=>store.removeChangeListener(fn);};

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

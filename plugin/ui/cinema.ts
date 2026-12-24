// O vídeo dentro do Discord. Fica no quadro da pessoa na tela da chamada, ao lado da conversa ou em um player pequeno no canto.
import { SITE, viewer } from "../site";
import { alertUser } from "./avisos";
import { keep, kept, native } from "./config";
import { callOf, findCallScreen, inSpotlight, isVoiceRoom, joinCall, myCall, onScreen, onScreenChange, openCallChat, spotlight, tileUser, visit } from "./discord";
import { type GlyphName, iconElement } from "./icons";

/** tile: quadro da pessoa na chamada · call: tela da chamada inteira · side: ao lado da conversa · mini: canto da tela · wait: trocando de lugar */
type Place = "tile" | "call" | "side" | "mini" | "wait";
type Kind = "opening" | "playing" | "stalled" | "ended" | "failed";
export interface Sound { volume: number; muted: boolean; }
export interface Show {
    id: string;
    name: string;
    uid: string;
    /** A transmissão deste PC, como os outros veem. */
    own: boolean;
    /** Canal ou conversa onde o vídeo aparece grande. Fora dele, vira o player pequeno. */
    home: string;
    /** Abre a janela destacada. Devolve true quando a imagem apareceu nela. */
    popOut(options: Sound & { small: boolean; }): Promise<boolean>;
}

const IDLE_AFTER = 2000;
/** Espera por um segundo clique antes de tratar o primeiro. */
const DOUBLE_CLICK = 250;
/** O Windows aceita até meio segundo entre os dois cliques. O segundo pode chegar com o quadro já fora do destaque. */
const SLOW_DOUBLE_CLICK = 600;
/** Tempo para a tela do Discord terminar de trocar, antes de o vídeo ir para o canto. */
const PATIENCE = 400, FIRST_PATIENCE = 2000;
/** Tempo para conseguir o destaque, porque em computador lento a tela da chamada demora a montar. */
const ARRANGE_FOR = 12_000;
/** Logo depois de entrar na chamada, o Discord remonta a tela e esquece o destaque. Só vale quando ele se mantém por este tempo. */
const HELD_FOR = 1500;
/** O quadro responde em até 15 segundos. Passou disso, nem o site abriu. */
const SILENCE = 18_000;
/** Largura da tela da chamada para caberem o vídeo e o chat, e o mínimo que sobra para o vídeo. */
const ROOM_FOR_CHAT = 860, ROOM_FOR_VIDEO = 300;
const MINI = { min: 200, max: 960, start: 320 };

const EMPTY = { kind: "opening" as Kind, height: 0, fps: 0, pip: false };
let show: Show | undefined;
let state = { ...EMPTY };
let place: Place = "wait";
let since = 0, tileSeen = false, popping = false;
/**
 * O que falta arrumar quando a tela da chamada aparecer.
 * next: hora do próximo pedido. pause: espera entre eles, que vai crescendo. held: desde quando está em destaque.
 * from: tela em que a pessoa estava. again: quando pedir a tela da chamada de novo, se ela ainda não apareceu.
 * joined: a pessoa já estava na chamada. touched: ela clicou na chamada enquanto isso.
 */
let arrange: { chat: boolean; until: number; next: number; pause: number; held: number; from: string; again: number; joined: boolean; touched: boolean; } | undefined;
let volume = 100, muted = false;

/** Como no Discord, cada pessoa tem o seu volume. O geral vale para quem ainda não teve o volume ajustado. */
const MOST_VOLUMES = 100;
const volumes = new Map(Object.entries(kept<Record<string, number>>("volumes") ?? {}));
const GENERAL = "geral";
const volumeOf = (uid: string) => volumes.get(uid || GENERAL) ?? volumes.get(GENERAL) ?? kept<number>("volume") ?? 100;
let volumeTimer: ReturnType<typeof setTimeout> | undefined;
export function rememberVolume(uid: string, value: number) {
    // Sai e entra de novo, para os mais antigos ficarem no começo.
    volumes.delete(uid || GENERAL);
    volumes.set(uid || GENERAL, value);
    // Arrastar o controle muda o volume dezenas de vezes. Só o último vai para o disco.
    clearTimeout(volumeTimer);
    volumeTimer = setTimeout(() => keep("volumes", Object.fromEntries([...volumes].slice(-MOST_VOLUMES))), 400);
}

export const showing = () => show && { ...show, kind: state.kind };

/* ---------- peças ---------- */
let host: HTMLElement, frame: HTMLIFrameElement, tray: HTMLElement;
let redraw: (() => void)[] = [];
const draw = () => redraw.forEach(fn => fn());

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, ...children: (Node | string)[]) {
    const element = document.createElement(tag);
    element.className = className;
    element.append(...children);
    return element;
}
/** Botão com a dica do Discord em cima. Os cliques não chegam ao que estiver embaixo. */
function tool(icon: () => GlyphName, label: () => string, act: () => void, name = "") {
    const element = node("button", "vdo-cine-tool " + name);
    element.type = "button";
    element.onclick = e => { e.stopPropagation(); act(); };
    element.ondblclick = e => e.stopPropagation();
    let drawn = "";
    redraw.push(() => {
        if (drawn !== icon()) element.replaceChildren(iconElement(drawn = icon(), 24));
        if (element.dataset.tip === label()) return;
        element.dataset.tip = label();
        element.setAttribute("aria-label", label());
    });
    return element;
}
function soundTool() {
    const slider = node("input", "");
    Object.assign(slider, { type: "range", min: "0", max: "100", step: "1" });
    slider.setAttribute("aria-label", "Volume da transmissão");
    slider.oninput = () => setSound(Number(slider.value), false);
    redraw.push(() => {
        slider.value = String(muted ? 0 : volume);
        slider.style.setProperty("--vdo-level", slider.value + "%");
    });
    const box = node("div", "vdo-cine-slider", slider);
    for (const name of ["click", "dblclick", "pointerdown"]) box.addEventListener(name, e => e.stopPropagation());
    return node("div", "vdo-cine-sound",
        tool(() => muted || !volume ? "muted" : "sound", () => muted || !volume ? "Ativar som" : "Silenciar", () => setSound(volume || 100, !muted && volume > 0)), box);
}
/** Um conjunto vai na barra da tela da chamada, e outro na barra do próprio vídeo. */
function tools() {
    const pip = tool(() => "pip", () => "Picture-in-picture", () => void togglePip());
    const out = tool(() => "out", () => "Destacar", () => void popOut(false));
    const join = node("button", "vdo-cine-join", iconElement("phone", 18), "Entrar na chamada");
    join.type = "button";
    join.onclick = e => { e.stopPropagation(); enterCall(); };
    redraw.push(() => {
        pip.disabled = state.kind !== "playing";
        out.disabled = popping;
        join.hidden = !callToJoin();
    });
    return [
        join, soundTool(), pip, out,
        tool(() => "chat", () => host.dataset.chat === "off" ? "Mostrar chat" : "Ocultar chat", toggleChat, "vdo-cine-chat"),
        tool(() => "leave", () => "Parar de assistir", stop),
        tool(() => document.fullscreenElement ? "small" : "full", () => document.fullscreenElement ? "Sair da tela cheia" : "Tela cheia", toggleFull, "vdo-cine-full")
    ];
}

const TEXTS: Record<Exclude<Kind, "playing"> | "pip", (who: string) => [title: string, detail: string]> = {
    opening: who => [who ? "Abrindo a transmissão de " + who + "…" : "Abrindo a transmissão…", ""],
    stalled: () => ["A imagem parou. Reconectando…", ""],
    failed: () => ["Não deu para abrir a transmissão", "Ela pode ter acabado, ou a internet de um dos lados não deixou conectar."],
    ended: who => ["A transmissão acabou ou a conexão caiu", who ? "Se " + who + " ainda estiver ao vivo, tente de novo." : "Se ela ainda estiver no ar, tente de novo."],
    pip: () => ["Assistindo em picture-in-picture", ""]
};
function noticeBox() {
    const title = node("b", ""), detail = node("span", ""), wheel = node("i", "vdo-cine-wheel"), buttons = node("div", "vdo-cine-actions");
    const button = (label: string, act: () => void, main = false) => {
        const element = node("button", "vdo-button", label);
        element.type = "button";
        if (!main) element.dataset.kind = "secondary";
        element.onclick = e => { e.stopPropagation(); act(); };
        return element;
    };
    const again = button("Tentar de novo", retry, true), close = button("Fechar", stop), back = button("Voltar para cá", () => void togglePip());
    buttons.append(again, close, back);
    const box = node("div", "vdo-cine-notice vdo-ui", wheel, title, detail, buttons);
    box.setAttribute("role", "status");
    let drawn = "";
    redraw.push(() => {
        const now = state.pip ? "pip" : state.kind === "playing" ? "" : state.kind;
        if (now === drawn) return;
        drawn = now;
        box.hidden = !now;
        if (!now) return;
        const failed = now === "failed" || now === "ended";
        box.dataset.kind = now;
        [title.textContent, detail.textContent] = TEXTS[now](show!.own ? "" : show!.name);
        detail.hidden = !detail.textContent;
        wheel.hidden = failed || now === "pip";
        again.hidden = close.hidden = !failed;
        back.hidden = now !== "pip";
    });
    return box;
}

function build({ name, own }: Show) {
    redraw = [];
    frame = document.createElement("iframe");
    frame.referrerPolicy="no-referrer";
    frame.title = "Transmissão ao vivo";
    // Sem câmera, microfone, janelas novas nem downloads, e sem guardar nada no perfil do Discord.
    frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
    frame.setAttribute("credentialless", "");
    frame.allow = "autoplay; picture-in-picture; camera 'none'; microphone 'none'; display-capture 'none'";
    const label = own ? "Sua transmissão" : name || "Transmissão";
    const quality = node("span", "vdo-cine-quality"), live = node("span", "vdo-cine-live", "AO VIVO");
    redraw.push(() => {
        const text = state.height ? state.height + "P" + (state.fps ? " " + state.fps + "FPS" : "") : "";
        if (quality.textContent !== text) quality.textContent = text;
    });
    const title = node("button", "vdo-cine-title", iconElement("back", 18), node("span", "", label));
    title.type = "button";
    title.title = "Voltar para a transmissão";
    title.onclick = e => { e.stopPropagation(); goHome(); };
    const grip = node("div", "vdo-cine-grip");
    grip.onpointerdown = resize;

    host = node("div", "", frame, noticeBox(), title, node("div", "vdo-cine-pills", quality, live),
        node("div", "vdo-cine-bar", node("span", "vdo-cine-name", label), ...tools()), grip);
    host.id = "vdo-cinema";
    tray = node("div", "vdo-cine-tray", ...tools());

    let clicks: ReturnType<typeof setTimeout>;
    host.onclick = e => {
        if (place !== "tile") return;
        // O Discord trataria o clique como sendo no quadro da pessoa. Fazemos o mesmo, sem atrapalhar os dois cliques da tela cheia.
        e.stopPropagation();
        clearTimeout(clicks);
        if (e.detail > 1) return;
        const { uid } = show!, room = onScreen();
        arrange = undefined;
        clicks = setTimeout(() => {
            const before = inSpotlight(room);
            spotlight(room, before === uid ? "" : uid);
            clicked = { at: Date.now(), x: e.clientX, y: e.clientY, room, before };
        }, DOUBLE_CLICK);
    };
    host.ondblclick = e => {
        e.stopPropagation();
        clearTimeout(clicks);
        if (place === "mini") goHome();
        else toggleFull();
    };
    host.onmousemove = wake;
    host.onpointerdown = drag;
}

/* ---------- botões ---------- */
export function setSound(next: number, silent: boolean) {
    volume = Math.min(100, Math.max(0, Math.round(next)));
    muted = silent;
    if (show && !show.own) rememberVolume(show.uid, volume);
    sendSound();
    if (show) draw();
}
const sendSound = () => show && frame.contentWindow?.postMessage({ vdoVolume: muted ? 0 : volume / 100 }, SITE);

async function togglePip() {
    const now = show;
    if (state.pip) return void native.pictureInPicture(false);
    leaveFull();
    if (!await native.pictureInPicture(true) && show === now) void popOut(true);
}
async function popOut(small: boolean) {
    const now = show;
    if (!now || popping) return;
    popping = true;
    draw();
    leaveFull();
    const done = await now.popOut({ volume, muted, small }).catch(() => false);
    popping = false;
    if (show !== now) return;
    if (done) return stop();
    draw();
    alertUser("Não deu para passar o vídeo para a outra janela.");
}
function toggleChat() {
    host.dataset.chat = host.dataset.chat === "off" ? "on" : "off";
    draw();
}
function leaveFull() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => { });
}
function toggleFull() {
    if (document.fullscreenElement) return leaveFull();
    if (place === "tile") {
        spotlight(onScreen(), show!.uid);
        // Na tela da chamada vale a tela cheia do Discord, com o cabeçalho, os botões e as pessoas dele.
        const original = host.closest(CALL)?.querySelector<HTMLElement>(`${TRAY} > :last-child:not(.vdo-cine-tray) button`);
        if (original) return original.click();
    }
    void host.requestFullscreen().catch(() => { });
}
/** Chamada em que a pessoa está e este usuário não. */
function callToJoin() {
    if (!show || show.own) return "";
    const room = callOf(show.uid);
    return room && room !== myCall() ? room : "";
}
function enterCall() {
    const room = callToJoin();
    if (!room || !show) return;
    show.home = room;
    joinCall(room);
    goHome();
}
function retry() {
    state = { ...EMPTY };
    since = Date.now();
    draw();
    frame.src = address();
}
let idleTimer: ReturnType<typeof setTimeout>;
function wake() {
    host.dataset.idle = "false";
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { host.dataset.idle = "true"; }, IDLE_AFTER);
}

/* ---------- lugar ---------- */
const CALL = '[class*="callContainer_"]', TRAY = '[class*="edgeControlsEnd_"]';
const visible = (element: Element) => element.getClientRects().length > 0;

/** A fileira de pessoas, quando escondida, continua no lugar e só fica transparente. */
function inHiddenRow(tile: Element) {
    const row = tile.closest('[class*="participantsWrapper"]');
    return !!row && getComputedStyle(row).opacity === "0";
}

interface Spot { place: Place; parent: Element; before: Node | null; }
function findTile(uid: string) {
    if (!uid) return;
    const tiles = [...document.querySelectorAll<HTMLElement>('[class*="tileChild_"]')]
        // Quadros da tela de quem ainda não entrou na chamada são só enfeite.
        .filter(tile => !tile.closest('[class*="noInteraction_"]') && !inHiddenRow(tile) && (tile.contains(host) || visible(tile)) && tileUser(tile) === uid);
    return tiles.find(tile => tile.closest('[class*="focusedVideo_"]')) ?? tiles[0];
}
function findSpot(): Spot | undefined {
    const { uid, home } = show!, tile = findTile(uid);
    if (tile) {
        tileSeen = true;
        return { place: "tile", parent: tile, before: tile.querySelector(':scope > [class*="indicators_"]') };
    }
    if (!home || onScreen() !== home) return;
    if (isVoiceRoom(home)) {
        // Dentro da chamada, o quadro da pessoa pode demorar um instante ou estar escondido de propósito.
        if (myCall() === home && uid && (tileSeen || Date.now() - since < FIRST_PATIENCE)) return;
        const area = document.querySelector(CALL)?.querySelector('[class*="videoControls_"]')?.parentElement;
        return area ? { place: "call", parent: area, before: null } : undefined;
    }
    // Com o chat ocultado pelo botão, a conversa continua ali ao lado, só que invisível.
    const hidden = (main: Element) => host.dataset.chat === "off" && main.parentElement === host.parentElement;
    const chat = [...document.querySelectorAll('main[class*="chatContent_"]')].find(main => (visible(main) || hidden(main)) && !main.closest('[class*="channelChatWrapper_"]'));
    return chat ? { place: "side", parent: chat.parentElement!, before: chat.parentElement!.firstChild } : undefined;
}

/** Leva o vídeo sem recarregar. Só o jeito antigo de mover recomeça a transmissão. */
function move(node: Node, parent: Element, before: Node | null) {
    const target = parent as Element & { moveBefore?(node: Node, before: Node | null): void; };
    try {
        target.moveBefore!(node, before);
    } catch {
        Node.prototype.insertBefore.call(parent, node, before);
    }
}
function put(next: Place, parent: Element = corner(), before: Node | null = null) {
    release();
    place = next;
    host.dataset.place = next;
    if (host.parentElement !== parent) move(host, parent, before === host ? host.nextSibling : before);
    if (parent !== corner()) protect();
}

/** O Discord refaz pedaços da tela o tempo todo. Antes de um deles sumir com o vídeo dentro, o vídeo sai. */
let guarded: HTMLElement[] = [];
function protect() {
    for (let element = host.parentElement; element && element !== document.body; element = element.parentElement) {
        const parent = element;
        guarded.push(parent);
        parent.removeChild = function <T extends Node>(child: T) {
            if (child.contains(host)) rescue();
            return Node.prototype.removeChild.call(parent, child) as T;
        };
        parent.insertBefore = function <T extends Node>(child: T, before: Node | null) {
            if (!child.isConnected || !child.contains(host)) return Node.prototype.insertBefore.call(parent, child, before) as T;
            move(child, parent, before);
            return child;
        };
        parent.appendChild = child => parent.insertBefore(child, null);
    }
}
function release() {
    for (const parent of guarded as Partial<HTMLElement>[]) {
        delete parent.removeChild;
        delete parent.insertBefore;
        delete parent.appendChild;
    }
    guarded = [];
}
function rescue() {
    put("wait");
    settleSoon(PATIENCE);
}

/** Último clique simples no vídeo, para desfazer se era o começo de um clique duplo. */
let clicked: { at: number; x: number; y: number; room: string; before: string; } | undefined;
function finishDoubleClick(event: MouseEvent) {
    const last = clicked;
    clicked = undefined;
    if (!last || !show || event.detail !== 2 || Date.now() - last.at > SLOW_DOUBLE_CLICK || Math.hypot(event.clientX - last.x, event.clientY - last.y) > 8) return;
    spotlight(last.room, last.before);
    // Ainda em cima do vídeo, o próprio clique duplo cuida da tela cheia.
    if (event.target === host) return;
    event.stopPropagation();
    event.preventDefault();
    toggleFull();
}

let deadline = 0, settling: ReturnType<typeof setInterval> | undefined;
/** Procura o melhor lugar já e nos próximos instantes, enquanto a tela do Discord troca. */
function settleSoon(patience: number) {
    deadline = Math.max(deadline, Date.now() + patience);
    settling ??= setInterval(settle, 40);
}
function settle() {
    const changing = Date.now() <= deadline;
    if (!changing && !arrange) {
        clearInterval(settling);
        settling = undefined;
    }
    if (!show) return;
    if (arrange) arrangeCall(arrange);
    const spot = findSpot();
    if (spot) {
        if (place !== spot.place || host.parentElement !== spot.parent) put(spot.place, spot.parent, spot.before);
    } else if (place !== "mini") {
        const next = changing ? "wait" : "mini";
        if (place !== next) put(next);
    }
    dress();
    makeRoom();
}
const FIRST_PAUSE = 200, ASK_AGAIN = 1500;
/** Abre o chat e põe a pessoa em destaque. Enquanto a tela da chamada monta, o Discord pode ignorar o pedido, e aí repetimos. */
function arrangeCall(todo: NonNullable<typeof arrange>) {
    const { home, uid } = show!, screen = onScreen() === home ? document.querySelector(CALL)?.parentElement : undefined;
    const now = Date.now();
    if (now > todo.until) arrange = undefined;
    if (onScreen() === home) todo.again = Infinity;
    else if (now > todo.again) {
        // Com o Discord ainda abrindo, a primeira troca de tela pode se perder. Quem já foi para outro lugar fica lá.
        todo.again = Infinity;
        if (onScreen() === todo.from) visit(home);
    }
    if (!screen || now < todo.next) return;
    const first = !todo.next, chosen = inSpotlight(home);
    todo.next = now + todo.pause;
    todo.pause *= 1.5;
    findCallScreen();
    if (todo.chat && screen.offsetWidth >= ROOM_FOR_CHAT) openCallChat(home);
    todo.chat = false;
    const joined = myCall() === home;
    // Se a pessoa escolheu outro quadro enquanto isso, vale a escolha dela. O Discord às vezes também troca sozinho.
    if (!uid || !joined && !todo.joined || !first && todo.touched && chosen && chosen !== uid) arrange = undefined;
    // A ligação de voz pode oscilar por um instante.
    else if (!joined) return;
    else if (chosen === uid && host.closest('[class*="focusedVideo_"]')) {
        todo.held ||= now;
        todo.pause = FIRST_PAUSE;
        if (now - todo.held > HELD_FOR) arrange = undefined;
    } else {
        todo.held = 0;
        spotlight(home, uid);
    }
}
/** Em janelas menores o Discord põe o chat por cima da chamada. Com um vídeo aberto, a chamada encolhe para o chat não o cobrir. */
let squeezed: HTMLElement | undefined;
function makeRoom() {
    const call = place === "tile" || place === "call" ? host.closest<HTMLElement>(CALL) ?? undefined : undefined;
    if (squeezed && squeezed !== call) squeezed.style.marginRight = "";
    squeezed = call;
    if (!call) return;
    const chat = [...document.querySelectorAll('[class*="chatLayerWrapper_"] > [class*="floating_"]')].find(visible);
    const area = call.parentElement!.getBoundingClientRect(), covered = chat ? Math.round(area.right - chat.getBoundingClientRect().left) : 0;
    const margin = covered > 0 && area.width - covered >= ROOM_FOR_VIDEO ? covered + "px" : "";
    if (call.style.marginRight !== margin) call.style.marginRight = margin;
}
/** Com a pessoa em destaque, os botões do vídeo entram na barra da chamada, no lugar dos originais que valem só para a voz dela. */
function dress() {
    const inCall = place === "call" || place === "tile" && !!host.closest('[class*="focusedVideo_"]');
    const target = inCall ? host.closest(CALL)?.querySelector(TRAY) : undefined;
    if (tray.parentElement === (target ?? null)) return;
    tray.remove();
    target?.prepend(tray);
    tray.dataset.alone = String(target?.childElementCount === 1);
}
function goHome(first = false) {
    const { home } = show!;
    if (!home) return;
    const from = onScreen(), now = Date.now();
    findCallScreen();
    visit(home);
    arrange = isVoiceRoom(home) ? { chat: first, until: now + ARRANGE_FOR, next: 0, pause: FIRST_PAUSE, held: 0, from, again: now + ASK_AGAIN, joined: myCall() === home, touched: false } : undefined;
    settleSoon(FIRST_PATIENCE);
}

/* ---------- player pequeno ---------- */
const mini = { corner: "br", width: MINI.start, ...kept<object>("mini") };
let cornerBox: HTMLElement | undefined;
function corner() {
    if (cornerBox?.isConnected) return cornerBox;
    cornerBox = node("div", "");
    cornerBox.id = "vdo-cinema-corner";
    cornerBox.dataset.corner = mini.corner;
    cornerBox.style.setProperty("--vdo-width", mini.width + "px");
    document.body.append(cornerBox);
    return cornerBox;
}
/** Acompanha o ponteiro até soltar. */
function track(event: PointerEvent, onMove: (x: number, y: number) => void, onEnd: () => void) {
    const target = event.currentTarget as HTMLElement, box = corner();
    target.setPointerCapture(event.pointerId);
    target.onpointermove = e => onMove(e.clientX - event.clientX, e.clientY - event.clientY);
    target.onpointerup = target.onpointercancel = () => {
        target.onpointermove = target.onpointerup = target.onpointercancel = null;
        box.dataset.moving = "false";
        onEnd();
        keep("mini", { ...mini });
    };
}
function drag(event: PointerEvent) {
    if (place !== "mini" || event.button || (event.target as Element).closest("button,input")) return;
    const box = corner();
    let moved = false;
    track(event, (x, y) => {
        if (!moved && Math.hypot(x, y) < 4) return;
        moved = true;
        box.dataset.moving = "true";
        box.style.translate = `${x}px ${y}px`;
    }, () => {
        if (!moved) return;
        const from = box.getBoundingClientRect();
        mini.corner = (from.top + from.height / 2 < innerHeight / 2 ? "t" : "b") + (from.left + from.width / 2 < innerWidth / 2 ? "l" : "r");
        box.dataset.corner = mini.corner;
        box.style.translate = "";
        const to = box.getBoundingClientRect();
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        box.animate([{ translate: `${from.left - to.left}px ${from.top - to.top}px` }, { translate: "0 0" }], { duration: 260, easing: "cubic-bezier(.2,.9,.3,1)" });
    });
}
function resize(event: PointerEvent) {
    event.stopPropagation();
    if (event.button) return;
    const box = corner(), start = box.offsetWidth, side = mini.corner.endsWith("r") ? -1 : 1;
    track(event, x => {
        box.dataset.moving = "true";
        mini.width = Math.round(Math.min(MINI.max, Math.max(MINI.min, start + x * side)));
        box.style.setProperty("--vdo-width", mini.width + "px");
    }, () => { });
}

/* ---------- começo e fim ---------- */
const address = () => SITE + viewer(show!.id);

export async function play(next: Show) {
    if (show?.id === next.id) return goHome();
    stop();
    show = next;
    state = { ...EMPTY };
    since = Date.now();
    tileSeen = popping = false;
    // Como no Discord, a própria transmissão abre sem som, para não tocar em dobro.
    muted = next.own;
    volume = volumeOf(next.uid);
    build(next);
    draw();
    put("wait");
    wake();
    goHome(true);
    settle();
    try {
        await native.embed(next.id);
    } catch {
        if (show !== next) return;
        stop();
        return alertUser("Não foi possível abrir o vídeo. Tente de novo.");
    }
    if (show === next) frame.src = address();
}
export function stop() {
    if (!show) return;
    const { id } = show;
    show = arrange = undefined;
    leaveFull();
    release();
    clearTimeout(idleTimer);
    host.remove();
    cornerBox?.remove();
    clearInterval(settling);settling=undefined;
    redraw=[];
    tray.remove();
    place = "wait";
    makeRoom();
    void native.unembed(id).catch(() => { });
}
/** Confere de tempos em tempos se o vídeo continua no melhor lugar. */
export function refresh() {
    if (!show) return;
    if (!host.isConnected) put("wait");
    if (state.kind === "opening" && Date.now() - since > SILENCE) state.kind = "failed";
    settle();
    draw();
}

function onMessage(event: MessageEvent) {
    if (!show || event.origin !== SITE || event.source !== frame.contentWindow) return;
    const data = event.data?.vdoCinema;
    if (!data) return;
    const { kind, height, fps, pip } = data, number = (value: unknown) => Math.min(9999, Math.max(0, Math.trunc(Number(value)) || 0));
    if (kind !== "opening" && kind !== "playing" && kind !== "stalled" && kind !== "ended" && kind !== "failed") return;
    state = { kind, height: number(height), fps: number(fps), pip: pip === true };
    host.dataset.pip = String(state.pip);
    sendSound();
    draw();
}
export function setup() {
    Object.assign(mini,kept<object>("mini")??{});
    for(const [key,value] of Object.entries(kept<Record<string,number>>("volumes")??{}))volumes.set(key,value);
    const controller=new AbortController(), {signal}=controller;
    addEventListener("message",onMessage,{signal});
    document.addEventListener("fullscreenchange",()=>{if(show)draw();},{signal});
    addEventListener("pointerdown",e=>{if(arrange && (e.target as Element|null)?.closest?.(CALL))arrange.touched=true;},{capture:true,signal});
    addEventListener("click",finishDoubleClick,{capture:true,signal});
    const off=onScreenChange(()=>{if(show)settleSoon(PATIENCE);});
    return ()=>{controller.abort();off();stop();};
}

// O que aparece dentro da interface do Discord: botão acima do perfil, ícone na barra de mensagens e selos AO VIVO.
import { stopWatching, watch, watchingNow } from "./assistir";
import { alertUser, notify } from "./avisos";
import { capture, person, stop, watcherNames } from "./capture";
import { settings } from "./config";
import { callOf, me, nameOf, rowUser } from "./discord";
import { iconElement } from "./icons";
import { audienceSize, openPanel } from "./panel";
import { profiles, liveNow, session, type Stream } from "./session";

/* ---------- avisos ---------- */
/** Convites já avisados neste canal. Uma reconexão não repete o aviso. */
const seen = new Set<string>();
export const forgetNotices = () => seen.clear();

export function announceNew() {
    const fresh = session.streams.filter(s => !seen.has(s.id));
    if (!fresh.length) return;
    fresh.forEach(s => seen.add(s.id));
    if (!settings.avisos) return;
    if (fresh.length > 1) {
        const names = fresh.map(s => person(s.uid, s.nick).name);
        return notify({ title: fresh.length + " pessoas ao vivo no canal", body: names.join(", ") + ". Clique para escolher.", onClick: openPanel });
    }
    const [{ id, uid, nick }] = fresh;
    const { name, avatar } = person(uid, nick);
    notify({
        title: name + " está ao vivo", body: "Clique para assistir.", icon: avatar, topic: id,
        onClick: () => session.streams.some(s => s.id === id) ? void watch(id, name) : alertUser("Essa transmissão já terminou.")
    });
}

/* ---------- botão acima do perfil ---------- */
function button(className: string, onClick: () => void) {
    const element = document.createElement("button");
    element.type = "button";
    element.className = className;
    // Alguns destes ficam dentro de linhas que também são clicáveis.
    element.onclick = e => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
    };
    return element;
}
/** Só mexe na página quando algo mudou, para o Discord não redesenhar à toa. */
function setText(element: Element, text: string) {
    if (element.textContent !== text) element.textContent = text;
}
function setTitle(element: HTMLElement, title: string) {
    if (element.title !== title) element.title = title;
}
function setMode(element: HTMLElement, mode: string) {
    if (element.dataset.mode !== mode) element.dataset.mode = mode;
}

/** Atalho do lado direito: resolve com um clique, sem abrir o painel. */
function barAction() {
    if (capture.opening) return void stop();
    if (watchingNow()) return stopWatching();
    const [only, ...others] = liveNow();
    if (!only || others.length) return openPanel();
    void watch(only.id, person(only.uid, only.nick).name);
}
function createBar() {
    const bar = document.createElement("div"), main = button("vdo-bar-main", openPanel);
    bar.id = "vdo-voice";
    main.append(iconElement("screen"), document.createElement("span"));
    bar.append(main, button("vdo-bar-go", barAction));
    return bar;
}
function barState(): [mode: string, label: string, action: string] {
    const streams = liveNow();
    if (capture.active) return ["mine", capture.minimized ? "Janela minimizada" : capture.viewers ? capture.viewers + " assistindo" : capture.announceIn || capture.onProfile ? "Você está ao vivo" : "Ao vivo só com o link", "Encerrar"];
    if (capture.opening) return ["idle", capture.manual ? "Falta um clique" : "Iniciando…", "Cancelar"];
    if (watchingNow()) return ["watching", "Assistindo: " + watchingNow(), "Parar"];
    if (streams.length === 1) return ["watch", "Ao vivo: " + person(streams[0].uid, streams[0].nick).name, "Assistir"];
    if (streams.length) return ["watch", streams.length + " pessoas ao vivo", "Ver"];
    return ["idle", "Compartilhar tela", ""];
}

const PANELS = 'section[class*="panels_"],[class*="panels_"]';
/** A área do usuário só existe depois do login, com o Discord carregado. */
export const ready = () => !!document.querySelector(PANELS);

function decorateBar() {
    const panel = document.querySelector<HTMLElement>(PANELS);
    if (!panel) return;
    let bar = panel.querySelector<HTMLElement>("#vdo-voice");
    if (!bar) panel.prepend(bar = createBar());
    const [mode, label, action] = barState();
    const go = bar.querySelector<HTMLElement>(".vdo-bar-go")!;
    setMode(bar, mode);
    setText(bar.querySelector(".vdo-bar-main span")!, capture.active ? label+" · "+(capture.audio==="on"?"Com som":capture.audio==="starting"?"Ligando som":"Sem som") : label);
    setTitle(bar, capture.minimized ? "A janela que você mostra está minimizada. Quem assiste vê a imagem parada." : watcherNames(8) || label);
    setText(go, action);
    if (go.hidden !== !action) go.hidden = !action;
}

/* ---------- ícone na barra de mensagens ---------- */
function decorateChat() {
    const buttons = document.querySelector<HTMLElement>('main [class*="channelTextArea_"] [class*="buttons_"]');
    if (!buttons) return;
    let icon = buttons.querySelector<HTMLElement>(":scope > .vdo-chat");
    if (!icon) {
        icon = button("vdo-chat", openPanel);
        icon.append(iconElement("screen", 20), document.createElement("b"));
        buttons.prepend(icon);
    }
    const count = liveNow().length;
    setMode(icon, capture.active ? "mine" : count ? "watch" : "idle");
    setTitle(icon, capture.active ? "Você está ao vivo: " + audienceSize() : count ? "Ao vivo agora: " + count : "Compartilhar tela");
    setText(icon.lastElementChild!, count ? String(count) : "");
}

/* ---------- selos AO VIVO ---------- */
/** Põe, atualiza ou tira o selo de cada linha. streamOf diz o que a pessoa transmite ali: true para você. */
function mark(rows: string, className: string, active: boolean, streamOf: (uid: string) => Stream | true | undefined, place = (row: HTMLElement) => row) {
    if (!active) return document.querySelectorAll("." + className).forEach(n => n.remove());
    for (const row of document.querySelectorAll<HTMLElement>(rows)) {
        const uid = rowUser(row), stream = uid ? streamOf(uid) : undefined;
        let badge = row.querySelector<HTMLElement>("." + className);
        if (!stream) {
            badge?.remove();
            continue;
        }
        const code = uid + (stream === true ? "" : stream.id);
        // O Discord reaproveita linhas: a mesma pode passar a ser de outra pessoa.
        if (badge && badge.dataset.code !== code) {
            badge.remove();
            badge = null;
        }
        if (badge) continue;
        badge = button(className, () => stream === true ? openPanel() : void watch(stream.id, nameOf(uid) || stream.nick));
        badge.dataset.code = code;
        badge.textContent = "AO VIVO";
        badge.title = stream === true ? "Gerenciar sua transmissão" : "Assistir";
        place(row).append(badge);
    }
}
const streamIn = (room: Pick<typeof session,"live"|"streams">, uid: string) => uid === me() ? room.live || undefined : room.streams.find(s => s.uid === uid);
const busy = (room: Pick<typeof session,"live"|"streams">) => settings.selo && (room.live || room.streams.length > 0);

function decorateRows() {
    // Lista de voz: transmissão desta chamada, ou de quem escolheu aparecer no perfil.
    mark('[class*="voiceUser_"]', "vdo-live", busy(session) || busy(profiles),
        uid => (callOf(uid) === session.room ? streamIn(session, uid) : undefined) ?? streamIn(profiles, uid),
        row => row.querySelector<HTMLElement>('[class*="content_"]') ?? row);
    // Membros, conversas e perfil: quem escolheu aparecer no perfil.
    mark('[class*="nameAndDecorators_"],[class*="displayNameRow_"]', "vdo-tag", busy(profiles), uid => streamIn(profiles, uid));
}

export function decorate() {
    decorateBar();
    decorateChat();
    decorateRows();
}

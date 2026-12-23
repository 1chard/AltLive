// Captura e janelas do VDO.Ninja. Roda no processo principal. Tudo que é exportado vira chamada disponível para a página.
import { type ChildProcess, spawn } from "child_process";
import { randomUUID } from "crypto";
import { BrowserWindow, clipboard, desktopCapturer, type IpcMainInvokeEvent, screen, type WebContents, type WebFrameMain, webFrameMain } from "electron";
import { readFileSync } from "fs";
import { join } from "path";

import { globalSettings } from "./globalSettings";
import { CspPolicies } from "@main/csp";
CspPolicies[globalSettings.url] = ["connect-src"];
CspPolicies[globalSettings.url.replace("https:", "wss:")] = ["connect-src"];
CspPolicies["https://vdo.ninja"] = ["frame-src"];
export function settings(_e: IpcMainInvokeEvent) { requireDiscord(_e); return globalSettings; }
import { requireDiscord } from "./host";
const trace = (event:string) => { if(event==="publisher error") console.warn("[AltLive] Captura interrompida"); };
const events: [string,string,string | number][] = [];
export function takeEvents(_e:IpcMainInvokeEvent) { requireDiscord(_e); return events.splice(0); }
export function closeViewers(_e:IpcMainInvokeEvent) { requireDiscord(_e);
    cinema = undefined;
    for (const w of viewers.values()) if (!w.isDestroyed()) w.destroy();
}
export function viewerIds(_e:IpcMainInvokeEvent) { requireDiscord(_e); return [...viewers.keys()]; }
import { onSite, SITE, viewer } from "./site";

const ID = /^[a-f0-9]{32}$/;
const HEIGHTS = [480, 720, 1080, 1440, 2160];
/** Taxa de vídeo por espectador, em kbps. O padrão do site (2500) borra texto e jogos. Se a internet não der conta, o vídeo reduz sozinho. */
const BITRATE: Record<number, number> = { 0: 6000, 480: 2500, 720: 4000, 1080: 6000, 1440: 9000, 2160: 14000 };
const START_TIMEOUT = 30_000;

/** Captura o som e avisa quando a janela é minimizada. */
const helper = (...args: string[]) => spawn(join(__dirname, "VdoWindowAudio.exe"), [...args, String(process.pid)], { stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
const CHANGE_TIMEOUT = 12_000;

/* ---------- estado da transmissão ---------- */
type Audio = "off" | "starting" | "on" | "blocked" | "failed";
const IDLE = { active: false, manual: false, audio: "off" as Audio, viewers: 0, minimized: false, reason: "", failed: false };
const state = { ...IDLE };
let publisher: BrowserWindow | undefined;
/** Ajustes da transmissão em andamento. */
let controls: { change(id: string, name:string): Promise<void>; sound(on: boolean): void; } | undefined;
const viewers = new Map<string, BrowserWindow>();
let viewerBounds: Electron.Rectangle | undefined;
/** O vídeo que está dentro da página do Discord. */
let cinema: { id: string; frame?: WebFrameMain; } | undefined;
/** Convite da transmissão deste PC. */
let ownId = "";

export function captureState(_e: IpcMainInvokeEvent) { requireDiscord(_e);
    return { open: !!publisher, ...state };
}
export function showPublisher(_e: IpcMainInvokeEvent) { requireDiscord(_e);
    if (!publisher || publisher.isDestroyed()) return;
    publisher.show();
    publisher.focus();
}
/** Troca o que está no ar sem parar: o link e quem assiste continuam os mesmos. */
export async function changeSource(_e: IpcMainInvokeEvent, id: string, name:string) { requireDiscord(_e);
    if (!controls) throw Error("Nenhuma transmissão ativa");
    await controls.change(String(id), name);
}
export function setAudio(_e: IpcMainInvokeEvent, on: boolean) { requireDiscord(_e);
    controls?.sound(on === true);
}
export function stopPublisher(_e: IpcMainInvokeEvent) { requireDiscord(_e);
    if (publisher && !publisher.isDestroyed()) publisher.destroy();
}
function destroyAll() {
    events.length = 0;
    cinema = undefined;
    for (const w of [publisher, ...viewers.values()]) if (w && !w.isDestroyed()) w.destroy();
}
export function closeAll(_e: IpcMainInvokeEvent) { requireDiscord(_e);
    destroyAll();
}

// Recarregar ou travar o Discord apaga os controles da página. Sem isto a captura continuaria escondida.
const hosts = new WeakSet<WebContents>();
function bindToDiscord(host: WebContents) {
    if (hosts.has(host)) return;
    hosts.add(host);
    onNavigate(host, destroyAll);
    host.on("render-process-gone", destroyAll);
    host.once("destroyed", destroyAll);
    host.on("did-frame-navigate", (_event, url, _code, _status, isMain, process, routing) => {
        if (!isMain) enterFrame(host, url, process, routing);
    });
}
function onNavigate(wc: WebContents, fn: () => void) {
    wc.on("did-start-navigation", (event, _url, inPlace, main) => {
        const e = event as { isSameDocument?: boolean; isMainFrame?: boolean; };
        if ((e.isMainFrame ?? main) && !(e.isSameDocument ?? inPlace)) fn();
    });
}

/** Traz o Discord para a frente, quando a pessoa clica em uma notificação. */
export function showDiscord(e: IpcMainInvokeEvent) { requireDiscord(e);
    const w = BrowserWindow.fromWebContents(e.sender);
    if (!w) return;
    if (w.isMinimized()) w.restore();
    w.show();
    w.focus();
}

export function copyText(_e: IpcMainInvokeEvent, text: string) { requireDiscord(_e);
    if (/^https:\/\/vdo\.ninja\/\?view=[a-f0-9]{32}$/.test(text)) clipboard.writeText(text);
}

/* ---------- fontes ---------- */
const capture = (options: Partial<Electron.SourcesOptions>) => desktopCapturer.getSources({
    types: ["window", "screen"], thumbnailSize: { width: 0, height: 0 }, ...options
});
/** Avisos e camadas invisíveis que o Windows, a placa de vídeo e o notebook deixam abertos. Não há o que mostrar neles. */
const NOT_WINDOWS = /^(?:Program Manager|Backstop Window|New notification|Nova notificação|Windows Input Experience|Experiência de entrada do Windows|Microsoft Text Input Application|(?:NVIDIA GeForce|AMD DVR|Steam|Discord|Xbox Game Bar) Overlay(?: DT)?|(?:.+ )?OSD)$/i;
export async function sources(_e: IpcMainInvokeEvent) { requireDiscord(_e);
    return (await capture({ fetchWindowIcons: true }))
        .filter(({ id, name }) => id.startsWith("screen:") || !NOT_WINDOWS.test(name.trim()))
        .map(({ id, name, appIcon }) => ({ id, name, originalName:name, icon: appIcon && !appIcon.isEmpty() ? appIcon.toDataURL() : "" }));
}
export async function thumbnails(_e: IpcMainInvokeEvent) { requireDiscord(_e);
    const result = await capture({ thumbnailSize: { width: 320, height: 180 } });
    trace("sources " + result.length);
    return result.map(({ id, name, thumbnail }) => ({ id, name, preview: thumbnail.isEmpty() ? "" : "data:image/jpeg;base64," + thumbnail.toJPEG(80).toString("base64") }));
}

/* ---------- vídeo dentro do Discord ---------- */
const cinemaScript = () => readFileSync(join(__dirname, "vdo-cinema.js"), "utf8");
/** Avisa que a página vai abrir este vídeo em um quadro. */
export function embed(e: IpcMainInvokeEvent, id: string) { requireDiscord(e);
    if (typeof id!=="string" || !ID.test(id)) throw Error("Convite inválido");
    bindToDiscord(e.sender);
    cinema = { id };
    trace("open cinema");
}
export function unembed(_e: IpcMainInvokeEvent, id: string) { requireDiscord(_e);
    if (cinema?.id === id) cinema = undefined;
}
/** Só entra no quadro que a página abriu, e só no site do vídeo. */
function enterFrame(host: WebContents, url: string, process: number, routing: number) {
    if (!cinema || url !== SITE + viewer(cinema.id)) return;
    const frame = webFrameMain.fromId(process, routing);
    if (!frame || frame.parent !== host.mainFrame) return;
    cinema.frame = frame;
    frame.executeJavaScript(cinemaScript()).catch(() => trace("cinema script failed"));
}
/** O navegador só aceita picture-in-picture vindo de um clique, e o clique acontece fora do quadro. Devolve se deu certo. */
export async function pictureInPicture(_e: IpcMainInvokeEvent, on: boolean) { requireDiscord(_e);
    try {
        return await cinema?.frame?.executeJavaScript(`window.vdoCinema.pip(${on === true})`, true) === true;
    } catch {
        trace("pip failed");
        return false;
    }
}

/* ---------- janelas do VDO.Ninja ---------- */
function createWindow(title: string, options: Electron.BrowserWindowConstructorOptions) {
    const w = new BrowserWindow({
        width: 1100, height: 660, minWidth: 320, minHeight: 200, backgroundColor: "#101117", autoHideMenuBar: true,
        ...options,
        webPreferences: {
            backgroundThrottling: false, partition: "vdo-" + randomUUID(), sandbox: true, contextIsolation: true,
            nodeIntegration: false, webSecurity: true, ...options.webPreferences
        }
    });
    const wc = w.webContents;
    w.setTitle(title);
    wc.setUserAgent(wc.getUserAgent().replace(/\S*Discord\S*|Electron\/\S+/gi, "").replace(/ +/g, " "));
    // Precisa ser no objeto da janela. No conteúdo, o site troca o título e mostra o código do convite.
    w.on("page-title-updated", e => e.preventDefault());
    // A página pede confirmação para sair. Ignorar, senão a janela e o próprio Discord não fecham.
    wc.on("will-prevent-unload", e => e.preventDefault());
    wc.on("before-input-event", (e, input) => {
        if (input.type !== "keyDown") return;
        if (input.key === "F11") { e.preventDefault(); w.setFullScreen(!w.isFullScreen()); }
        else if (input.key === "Escape" && w.isFullScreen()) w.setFullScreen(false);
    });
    wc.setWindowOpenHandler(() => ({ action: "deny" }));
    const restrict = (e: { preventDefault(): void; }, url: string) => { if (!onSite(url)) e.preventDefault(); };
    wc.on("will-navigate", restrict);
    wc.on("will-redirect", restrict);
    wc.on("console-message", (event, _level, message) => {
        const text = String(message ?? (event as { message?: string; }).message);
        const issue = /NotAllowedError|NotReadableError|NotFoundError|TypeError|ReferenceError|OverconstrainedError|InvalidStateError|AbortError|Permission denied|NotSupportedError/i.exec(text);
        if (issue) trace(issue[0]);
    });
    wc.session.on("will-download", e => e.preventDefault());
    wc.session.webRequest.onHeadersReceived((details, cb) => {
        const headers = details.responseHeaders ?? {};
        const key = Object.keys(headers).find(k => k.toLowerCase() === "permissions-policy") ?? "Permissions-Policy";
        headers[key] = [...(headers[key] ?? []), "camera=(), microphone=()"];
        cb({ responseHeaders: headers });
    });
    wc.session.setPermissionRequestHandler((sender, permission, cb) => cb(sender === wc && permission === "fullscreen" && onSite(wc.getURL())));
    wc.session.setPermissionCheckHandler((sender, permission) => sender === wc && String(permission) === "fullscreen");
    return w;
}

const wait = (ms: number) => new Promise(resolve => {const timer=setTimeout(resolve,ms);timer.unref?.();});

/** O convite saiu da sala. Fecha a janela se o vídeo parou mesmo. Quem só se ocultou do canal continua no ar. */
export async function viewerEnded(_e: IpcMainInvokeEvent, id: string): Promise<"closed" | "live" | "gone"> { requireDiscord(_e);
    const w = viewers.get(id);
    for (let i = 0, still = 0; i < 14; i++) {
        if (!w || w.isDestroyed()) return "gone";
        const playing = await w.webContents.executeJavaScript(`[...document.querySelectorAll("video")].some(v=>v.srcObject?.getVideoTracks?.().some(t=>t.readyState==="live"&&!t.muted))`).catch(() => false);
        still = playing ? 0 : still + 1;
        if (still === 2 && !w.isDestroyed()) {
            w.destroy();
            return "closed";
        }
        await wait(1000);
    }
    return "live";
}

/** Uma falha passageira da internet não precisa virar erro na tela: tenta mais uma vez. */
async function load(w: BrowserWindow, address: string) {
    try {
        await w.loadURL(SITE + address);
    } catch (error) {
        // Só o código: a mensagem traz o endereço, com o convite.
        trace("load " + ((error as { code?: string; }).code ?? "error"));
        await wait(800);
        if (!w.isDestroyed()) await w.loadURL(SITE + address);
    }
}
export function closeViewer(_e: IpcMainInvokeEvent, id: string) { requireDiscord(_e);
    const w = viewers.get(id);
    if (w && !w.isDestroyed()) w.destroy();
}

/** Traz para a frente a janela em que este vídeo já está aberto. Devolve se havia uma. */
export function focusViewer(_e: IpcMainInvokeEvent, id: string) { requireDiscord(_e);
    const w = viewers.get(id);
    if (!w || w.isDestroyed()) return false;
    if (w.isMinimized()) w.restore();
    w.show();
    w.focus();
    return true;
}

interface Popout { name?: string; volume?: number; muted?: boolean; /** Pequena, no canto e por cima de tudo. */ small?: boolean; }
/** Tempo, em ms, que o vídeo dentro do Discord espera pela janela destacada. */
const POPOUT_TIMEOUT = 12_000;
/** Abre o vídeo em uma janela própria. Devolve true quando a imagem apareceu. */
export async function popOut(e: IpcMainInvokeEvent, id: string, { name, volume, muted, small }: Popout = {}) { requireDiscord(e);
    if (typeof id!=="string" || !ID.test(id)) throw Error("Convite inválido");
    bindToDiscord(e.sender);
    if (focusViewer(e, id)) return true;
    const page = e.sender, tell = (event:string, key:string, data:string|number) => {
        if (!page.isDestroyed()) {
            if (events.length >= 64) events.shift();
            events.push([event,key,data]);
        }
    };
    const who = String(name ?? "").replace(/\p{C}/gu, "").slice(0, 40), own = !!publisher && id === ownId;
    const w = createWindow(own ? "Sua transmissão, como os outros veem" : "Assistindo " + (who || "transmissão"), {
        ...(small ? corner(page) : viewers.size ? {} : viewerBounds), alwaysOnTop: small === true,
        webPreferences: {
            preload: join(__dirname, "vdo-viewer.js"),
            additionalArguments: ["--vdo-name=" + encodeURIComponent(who), "--vdo-own=" + Number(own), "--vdo-volume=" + percent(volume ?? 100), "--vdo-muted=" + Number(muted === true), "--vdo-top=" + Number(small === true)]
        }
    });
    let closed = false, showing: (playing: boolean) => void = () => { };
    const shown = new Promise<boolean>(resolve => { showing = resolve; });
    w.webContents.setAudioMuted(true);
    // O fundo do site é azulado. Em volta do vídeo, preto.
    w.webContents.on("dom-ready", () => { w.webContents.insertCSS("html, body, #main, #gridlayout { background: #000 !important; }").catch(() => { }); });
    w.webContents.on("ipc-message", (_event, channel, value, silent) => {
        if (w.isDestroyed()) return;
        if (channel === "vdo-fullscreen") w.setFullScreen(!w.isFullScreen());
        else if (channel === "vdo-close") w.destroy();
        else if (channel === "vdo-playing") showing(true);
        else if (channel === "vdo-top") w.setAlwaysOnTop(value === true, "floating");
        else if (channel === "vdo-back") tell("back", id, who);
        else if (channel === "vdo-sound") {
            w.webContents.setAudioMuted(silent === true);
            tell("sound", id, percent(value));
        }
    });
    viewers.set(id, w);
    w.on("close", () => { closed = true; if (!small) viewerBounds = w.getNormalBounds(); });
    w.once("closed", () => { closed = true; showing(false); if (viewers.get(id) === w) viewers.delete(id); });
    w.webContents.on("render-process-gone", () => { if (!w.isDestroyed()) w.destroy(); });
    trace("open viewer");
    try {
        await load(w, viewer(id));
    } catch {
        if (closed) return false;
        w.destroy();
        throw Error("Falha ao carregar VDO.Ninja");
    }
    const ok = await Promise.race([shown, wait(POPOUT_TIMEOUT).then(() => false)]);
    if (!ok && !w.isDestroyed()) w.destroy();
    return ok;
}
const percent = (value: unknown) => Math.min(100, Math.max(0, Math.trunc(Number(value)) || 0));
/** Canto de baixo, à direita, da tela em que o Discord está. */
function corner(page: WebContents) {
    const discord = BrowserWindow.fromWebContents(page);
    const { x, y, width, height } = screen.getDisplayMatching(discord?.getBounds() ?? { x: 0, y: 0, width: 1, height: 1 }).workArea;
    return { width: 480, height: 300, x: x + width - 500, y: y + height - 320 };
}

const SOURCE = /^(window|screen):(-?\d+):\d+$/;
interface Selection { id: string; name:string; audio?: boolean; height?: number; }

export async function publish(e: IpcMainInvokeEvent, id: string, selection: Selection) { requireDiscord(e);
    if (typeof id!=="string" || !ID.test(id) || typeof selection?.id!=="string" || !SOURCE.test(selection.id) || typeof selection.name !== "string") throw Error("Fonte inválida");
    if (publisher) throw Error("Já existe uma transmissão aberta");
    bindToDiscord(e.sender);


    /** O que está no ar, ou prestes a entrar. */
    let expected = selection.name, shown = selection.id, sound = selection.audio === true;
    const args = HEIGHTS.includes(selection.height!) ? ["--vdo-height=" + selection.height] : [];
    const w = createWindow("VDO • Preparando transmissão", {
        show: false,
        webPreferences: { preload: join(__dirname, "vdo-audio.js"), additionalArguments: args }
    });
    const wc = w.webContents;
    publisher = w;
    ownId = id;
    Object.assign(state, IDLE, { audio: sound ? "starting" : "off" });
    trace("open publisher");

    let used = false, granted = false, attached = false, closing = false, changing = false, deadline = 0;
    let audio: ChildProcess | undefined, watcher: ChildProcess | undefined;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    const alive = () => !closing && !w.isDestroyed();

    function allowFor(ms: number) {
        deadline = Date.now() + ms;
        clearTimeout(expiry);
        expiry = setTimeout(() => {
            if (!state.active) finish("O tempo acabou antes de a captura começar. Confira a internet e tente de novo.", true);
        }, ms);
    }
    function stopAudio() {
        const child = audio;
        audio = undefined;
        child?.kill();
    }
    function finish(reason = "", failed = false) {
        if (closing || w.isDestroyed()) return;
        closing = true;
        Object.assign(state, { active: false, manual: false, viewers: 0, reason, failed });
        trace(failed ? "publisher error" : "publisher finished");
        stopAudio();
        stopWatching();
        setImmediate(() => { if (!w.isDestroyed()) w.destroy(); });
    }
    w.on("close", () => finish());
    w.once("closed", () => {
        clearTimeout(expiry);
        stopAudio();
        stopWatching();
        // A prévia da própria transmissão perde o sentido.
        const own = viewers.get(id);
        if (own && !own.isDestroyed()) own.destroy();
        if (publisher !== w) return;
        publisher = undefined;
        controls = undefined;
        state.active = state.manual = false; state.audio = "off"; state.viewers = 0;

    });
    wc.on("render-process-gone", () => finish("O transmissor travou. Escolha a janela de novo.", true));
    onNavigate(wc, () => { if (used || changing || state.active) finish("A página do transmissor recarregou. Escolha a janela de novo.", true); });

    /* --- áudio: processo auxiliar envia PCM, e a página mistura no vídeo --- */
    function setSoundState(now: Audio) {
        state.audio = now;

        w.setTitle(`VDO • Transmitindo ${now === "on" ? "com" : "sem"} áudio • feche para parar`);
    }
    function audioLost(blocked: boolean) {
        stopAudio();
        if (alive() && sound) setSoundState(blocked ? "blocked" : "failed");
    }
    function startAudio() {
        const [, kind, handle] = SOURCE.exec(shown)!;
        let child: ChildProcess;
        try {
            // spawn lança na hora quando o antivírus ou o Windows bloqueia o arquivo. O vídeo segue sem som.
            child = helper(kind === "screen" ? "screen" : handle);
        } catch {
            trace("audio blocked");
            return audioLost(false);
        }
        audio = child;
        const ended = (code: number | null) => {
            if (child !== audio) return;
            trace("audio stopped " + code);
            audioLost(code === 2);
        };
        child.once("error", () => ended(-1));
        child.once("exit", ended);
        let tail = Buffer.alloc(0), started = false;
        child.stdout!.on("data", (chunk: Buffer) => {
            if (child !== audio || wc.isDestroyed() || wc.getURL() !== SITE + address) return;
            const bytes = Buffer.concat([tail, chunk]);
            const end = bytes.length - bytes.length % 4;
            tail = Buffer.from(bytes.subarray(end));
            if (!end) return;
            if (!started) { started = true; trace("pcm started"); }
            if (attached) wc.send("vdo-pcm", new Uint8Array(bytes.subarray(0, end)));
        });
    }

    /* --- janela minimizada: quem assiste vê a imagem parada, e quem transmite não percebe --- */
    function stopWatching() {
        const child = watcher;
        watcher = undefined;
        state.minimized = false;
        child?.kill();
    }
    function watchWindow() {
        stopWatching();
        const [, kind, handle] = SOURCE.exec(shown)!;
        if (kind === "screen") return;
        try {
            const child: ChildProcess = watcher = helper("watch", handle);
            child.once("error", () => { });
            child.stdout!.on("data", (chunk: Buffer) => {
                if (child !== watcher) return;
                state.minimized = String(chunk).endsWith("1");

            });
        } catch { }
    }

    wc.on("ipc-message", (_event, channel, count) => {
        if (!alive() || wc.getURL() !== SITE + address || (_event.senderFrame && _event.senderFrame !== wc.mainFrame)) return;
        if (channel === "vdo-window-stop") {
            trace("capture ended");
            if (state.active) finish("A transmissão terminou: a janela compartilhada fechou ou a captura parou.");
            else finish("Não deu para mostrar essa janela. Se ela foi fechada, abra de novo e escolha outra vez.", true);
        } else if (channel === "vdo-capturing" && granted && onSite(wc.getURL())) {
            clearTimeout(expiry);
            if (state.manual) w.hide();
            state.active = true;
            state.manual = false;
            trace("capture active");
            watchWindow();

        } else if (channel === "vdo-audio-attached") {
            attached = true;
            if (audio && sound) setSoundState("on");
            trace("audio attached");
        } else if (channel === "vdo-audio-failed") {
            trace("audio page failed");
            audioLost(false);
        } else if (channel === "vdo-viewers") {
            // A prévia aberta neste PC não conta como espectador.
            const total = Math.trunc(Number(count)) || 0;
            const now = Math.min(999, Math.max(0, total - Number(viewers.has(id)) - Number(cinema?.id === id)));
            if (now === state.viewers) return;
            state.viewers = now;

        } else if (channel === "vdo-encoder") trace("encoder " + (count === "card" ? "card" : "card failed"));
    });

    function restartAudio() {
        stopAudio();
        if (!sound) return setSoundState("off");
        // Sem dispositivo de som na página, não há onde tocar.
        if (!attached) return audioLost(false);
        setSoundState("on");
        startAudio();
    }
    controls = {
        sound(on) {
            if (!alive() || !state.active || changing) return;
            sound = on;
            trace("sound " + (on ? "on" : "off"));
            restartAudio();
        },
        async change(next, name) {
            if (!SOURCE.test(next)) throw Error("Fonte inválida");
            if (!alive() || !state.active || changing) throw Error("Transmissão ocupada");
            expected = name;
            sound = false; restartAudio();
            granted = false;
            changing = true;
            shown = next;
            used = false;
            deadline = Date.now() + CHANGE_TIMEOUT;
            trace("change source");
            try {
                await Promise.race([
                    wc.executeJavaScript("window.vdoChangeSource()", true),
                    wait(CHANGE_TIMEOUT).then(() => { throw Error("Tempo esgotado"); })
                ]);
                if (!alive() || !granted) throw Error("A transmissão terminou");
                restartAudio();
                watchWindow();
                trace("source changed");
            } catch {
                // O erro da página pode chegar sem texto.
                finish("Troca não confirmada. Escolha a fonte novamente.", true);
                trace("change failed");
                throw Error("Não foi possível trocar a janela");
            } finally {
                used = true;
                changing = false;
            }
        }
    };

    wc.session.setPermissionRequestHandler((sender, permission, cb, details) => {
        const types = "mediaTypes" in details ? details.mediaTypes : undefined;
        trace("permission " + permission + " " + (types?.join(",") ?? "-"));
        // Versões antigas do Electron pedem "media" sem dispositivos físicos para captura só de tela.
        const display = permission === "display-capture" || (permission === "media" && types?.length === 0);
        cb(sender === wc && onSite(wc.getURL()) && (permission === "fullscreen" || (display && !used && Date.now() < deadline)));
    });
    wc.session.setPermissionCheckHandler((sender, permission) => sender === wc && ["fullscreen", "display-capture"].includes(String(permission)));
    wc.session.setDisplayMediaRequestHandler(async (request, grant) => {
        trace("display request");
        // O Electron lança erro ao recusar. A recusa vale mesmo assim.
        const deny = (why: string) => { trace(why); try { grant({}); } catch { } };
        const valid = () => alive() && request.frame === wc.mainFrame && wc.getURL() === SITE + address && onSite(request.securityOrigin);
        if (used || !valid() || !request.videoRequested || Date.now() > deadline) return deny("rejected");
        used = true;
        try {
            const source = (await capture({})).find(s => s.id === shown && s.name === expected);
            if (!source || !valid() || Date.now() > deadline) {
                finish("A fonte mudou. Confirme novamente.", true);
                return deny("source changed");
            }
            granted = true;
            if (!changing) {
                w.setTitle("VDO • Transmitindo • feche para parar");
                if (sound) startAudio();
            }
            grant({ video: source });
        } catch {
            deny("display error");
            // Numa troca, a janela que já estava no ar continua.
            if (changing) return;
            finish("O Windows não liberou a captura. Tente outra janela ou a tela inteira.", true);
        }
    });

    const address = "/?push=" + id + "&screenshare&outboundvideobitrate=" + (HEIGHTS.includes(selection.height!) ? BITRATE[selection.height!] : BITRATE[0]);
    allowFor(START_TIMEOUT);
    try {
        await load(w, address);
        for (let i = 0; i < 60 && alive() && !used; i++) {
            if (wc.getURL() !== SITE + address) break;
            const started = await wc.executeJavaScript(`(()=>{
                const b=document.querySelector("button.mainScreenShareButton");
                if(!b||b.disabled||!b.getClientRects().length||typeof window.publishScreen!=="function")return false;
                b.click();return true;
            })()`, true);
            if (started) { trace("auto start"); return; }
            await wait(180);
        }
        if (!alive() || used) return;
        finish("O site não iniciou a captura. Confirme novamente.", true);
    } catch {
        if (alive()) finish("Não foi possível abrir o VDO.Ninja. Confira a internet e tente de novo.", true);
    }
}

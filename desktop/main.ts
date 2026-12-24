// Integração opcional com o Discord Desktop Stable.
import {app,ipcMain,session} from "electron";
import {join} from "path";
import {readFileSync} from "fs";
import * as actions from "../plugin/native";
import {requireDiscord} from "../plugin/host";
import {globalSettings} from "../plugin/globalSettings";
import {SITE} from "../plugin/site";

const isDiscord=(url:string)=>url.startsWith("https://discord.com/");
const script=readFileSync(join(__dirname,"page.js"),"utf8");
const css=readFileSync(join(__dirname,"page.css"),"utf8");
const clients=new WeakSet<Electron.WebFrameMain>();
ipcMain.handle("altlive:page",event=>{
    requireDiscord(event);
    const frame=event.senderFrame!;
    if(!isDiscord(frame.url)||!/^\/(?:channels|app|login)(?:\/|$)/.test(new URL(frame.url).pathname))throw Error("Página inválida");
    clients.add(frame);
    return {script,css,methods:Object.keys(actions)};
});
for(const [name,fn] of Object.entries(actions)){
    ipcMain.handle("altlive:"+name,(event,...args)=>{
        requireDiscord(event);
        if(!clients.has(event.senderFrame!)||!isDiscord(event.senderFrame!.url))throw Error("Janela inválida");
        return fn(event,...args);
    });
}

/* ---------- rede da sala e vídeo ---------- */
type Headers = Record<string, string[]>;
type Filter = { urls?: string[]; types?: string[]; } | null | undefined;
type Reply = { cancel?: boolean; responseHeaders?: Headers; statusLine?: string; };
type Listener = (details: { url: string; resourceType: string; responseHeaders?: Headers; }, done: (reply: Reply) => void) => void;

/** O Discord só deixa a página falar com os próprios servidores. Entram dois endereços: a sala e o quadro do vídeo. */
function openPolicy(headers: Headers, room: string): Headers {
    const name = Object.keys(headers).find(k => k.toLowerCase() === "content-security-policy");
    if (!name) return headers;
    const allow = (policy: string, rule: string, add: string) => policy.replace(RegExp(`(^|;)(\\s*${rule})(?=\\s)`, "i"), `$1$2 ${add}`);
    return {
        ...headers, [name]: headers[name].map(policy => {
            const open = allow(policy, "frame-src", SITE);
            return room ? allow(open, "connect-src", room + " " + room.replace("https:", "wss:")) : open;
        })
    };
}
function matches(filter: Filter, details: { url: string; resourceType: string; }) {
    if (filter?.types?.length && !filter.types.includes(details.resourceType)) return false;
    if (!filter?.urls?.length) return true;
    return filter.urls.some(pattern => pattern === "<all_urls>"
        || new RegExp("^" + pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(details.url));
}
/**
 * O Electron aceita um interessado só nos cabeçalhos. Quem pedir depois, como o Discord ou o Vencord,
 * continua atendido: roda primeiro, e a nossa liberação entra por cima.
 */
function openNetwork(room: string) {
    const { webRequest } = session.defaultSession;
    let other: { filter: Filter; listener: Listener; } | undefined;
    webRequest.onHeadersReceived((details: Parameters<Listener>[0], done: (reply: Reply) => void) => {
        const finish = (reply: Reply = {}) => {
            const headers = reply.responseHeaders ?? details.responseHeaders;
            done(details.resourceType === "mainFrame" && isDiscord(details.url) && headers
                ? { ...reply, responseHeaders: openPolicy(headers, room) } : reply);
        };
        if (other && matches(other.filter, details)) other.listener(details, finish);
        else finish();
    });
    webRequest.onHeadersReceived = (first: Filter | Listener, second?: Listener | null) => {
        const listener = typeof first === "function" ? first : second;
        other = listener ? { filter: typeof first === "function" ? undefined : first, listener } : undefined;
    };
}

app.once("ready", () => {
    try {
        session.defaultSession.registerPreloadScript({ type: "frame", id: "altlive-desktop", filePath: join(__dirname, "preload.js") });
        openNetwork(globalSettings.url);
    } catch (error) {
        console.warn("[AltLive] Falha ao iniciar a integração.");
    }
});

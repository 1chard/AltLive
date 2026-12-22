import { spawn, type ChildProcess } from "child_process";

import { globalSettings } from "./globalSettings";
import { CspPolicies } from "@main/csp";
import { BrowserWindow, desktopCapturer, IpcMainInvokeEvent } from "electron";
import { appendFileSync, readFileSync } from "fs";
import { join } from "path";
import { randomUUID } from "crypto";

let config: {url:string; key:string; code:string;} | undefined;
try {
    const {url,key,code} = globalSettings ?? JSON.parse(readFileSync(join(__dirname,"sala.json"),"utf8").replace(/^\uFEFF/,""));
    if (/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) && /^sb_publishable_[\w-]{16,}$/.test(key) && /^[a-f0-9]{32}$/.test(code)) {
        config = {url,key,code};
        CspPolicies[url] = ["connect-src"];
        CspPolicies[url.replace("https:", "wss:")] = ["connect-src"];
    }
} catch {}
export function settings(_e:IpcMainInvokeEvent) { return config; }

let senderWindow:BrowserWindow|undefined;
let capturing=false;
let failure="";
export function showPublisher(_e:IpcMainInvokeEvent){
    if(senderWindow && !senderWindow.isDestroyed()){senderWindow.show();senderWindow.focus();}
}
export function captureState(_e:IpcMainInvokeEvent) {
    return {open:!!senderWindow,active:capturing,failure};
}
export function stopPublisher(_e:IpcMainInvokeEvent){
    if(senderWindow && !senderWindow.isDestroyed()) senderWindow.destroy();
}
const windows = new Set<BrowserWindow>();
export function closeViewers(_e:IpcMainInvokeEvent){
    for(const w of windows)if(w!==senderWindow&&!w.isDestroyed())w.destroy();
}
export function closeAll(_e:IpcMainInvokeEvent) {
    for (const w of windows) if (!w.isDestroyed()) w.destroy();
}
function trace(event:string) {
    try {appendFileSync(join(__dirname,"vdo-status.log"),new Date().toISOString()+" "+event+"\n");} catch {}
}
const list = () => desktopCapturer.getSources({types:["window","screen"],thumbnailSize:{width:0,height:0}});
export async function sources(_e:IpcMainInvokeEvent) {
    return (await list()).map(({id,name})=>({id,name,preview:""}));
}
export async function thumbnails(_e:IpcMainInvokeEvent) {
    const result=await desktopCapturer.getSources({types:["window","screen"],thumbnailSize:{width:240,height:135}});
    trace("sources "+result.length);
    return result.map(({id,name,thumbnail})=>({id,name,preview:thumbnail.isEmpty()?"":thumbnail.toDataURL()}));
}
export async function video(_e:IpcMainInvokeEvent, address:string, selection?:{id:string;name:string;audio?:boolean;height?:number}) {
    if (!/^https:\/\/vdo\.ninja\/\?(push=[a-f0-9]{32}&screenshare|view=[a-f0-9]{32})$/.test(address)) throw Error("URL inválida");
    const publisher = address.includes("?push=");
    if(publisher && !selection) throw Error("Escolha uma fonte");
    const height=selection?.height;
    const args=height && [480,720,1080,1440,2160].includes(height)?["--vdo-height="+height]:[];
    const hwnd=publisher && selection?.audio===true ? selection.id.startsWith("screen:")?"screen": /^window:(\d+):\d+$/.exec(selection.id)?.[1] : undefined;
    if(publisher && senderWindow){senderWindow.focus();throw Error("Transmissor já aberto");}
    const preload=publisher?join(__dirname,"vdo-audio.js"):undefined;
    const w = new BrowserWindow({show:!publisher, width:1050,height:740,autoHideMenuBar:true,
        webPreferences:{preload,additionalArguments:hwnd?[...args,"--vdo-window-audio"]:args,backgroundThrottling:false,partition:"vdo-"+randomUUID(),sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true}
    });
    windows.add(w);
    w.once("closed",()=>windows.delete(w));
    const wc=w.webContents;
    let closing=false;
    function finish(reason=""){
        if(closing||w.isDestroyed())return;
        closing=true;
        if(senderWindow===w){
            failure=reason;capturing=false;
            trace(reason?"publisher error":"publisher finished");
        }
        stopAudio();
        setImmediate(()=>{if(!w.isDestroyed())w.destroy();});
    }
    w.on("close",e=>{e.preventDefault();finish();});

    if(publisher){
        failure="";
        senderWindow=w;
        capturing=false;
        w.once("closed",()=>{if(senderWindow===w){capturing=false;senderWindow=undefined;}});
        wc.on("render-process-gone",()=>finish("Transmissor interrompido. Selecione a janela novamente."));
        wc.on("did-start-navigation",(_evt,_url,same,main)=>{if(main&&!same&&used)finish();});
    }
    let audio:ChildProcess|undefined;
    let attached=false;
    const stopAudio=()=>{
        const child=audio; audio=undefined;
        if(child)child.kill();
    };
    w.once("closed",stopAudio);
    wc.on("render-process-gone",stopAudio);
    wc.on("did-start-navigation",(_e,_url,inPlace,main)=>{if(main&&!inPlace)stopAudio();});
    wc.on("ipc-message",(_event,channel)=>{if(channel==="vdo-window-stop"){trace("capture ended");finish(capturing?"":"Não foi possível iniciar. Selecione a fonte novamente.");}
        if(!closing && channel==="vdo-capturing" && senderWindow===w && granted && wc.getURL().startsWith("https://vdo.ninja/")){capturing=true;trace("capture active");}});
    function startAudio(id:string) {
        const child=spawn(join(__dirname,"VdoWindowAudio.exe"),[id,String(process.pid)],{stdio:["ignore","pipe","ignore"],windowsHide:true});
        audio=child;
        const fail=(code:number|null)=>{
            if(child!==audio)return;
            audio=undefined;
            trace("audio stopped "+code);
            if(!w.isDestroyed())w.setTitle(code===2?"AltLive • Áudio do Discord bloqueado • só vídeo":"AltLive • Áudio indisponível • só vídeo");
        };
        child.once("error",()=>fail(-1));
        child.once("exit",fail);
        let tail=Buffer.alloc(0),sent=false;
        child.stdout.on("data",(chunk:Buffer)=>{
            if(child!==audio || wc.isDestroyed() || !wc.getURL().startsWith("https://vdo.ninja/"))return;
            const bytes=Buffer.concat([tail,chunk]);
            const end=bytes.length-bytes.length%4;
            tail=Buffer.from(bytes.subarray(end));
            if(!end)return;
            if(!sent){sent=true;trace("pcm started");}
            if(!attached)return;
            wc.send("vdo-pcm",new Uint8Array(bytes.subarray(0,end)));
        });
    }
    wc.setUserAgent(wc.getUserAgent().replace(/\S*Discord\S*|Electron\/\S+/gi,"").replace(/ +/g," "));
    wc.on("page-title-updated",e=>e.preventDefault());
    w.setTitle(publisher?"AltLive • Transmitir":"AltLive • Assistir");
    wc.on("console-message",(_e,_level,message)=>{
        if(message==="VDO_AUDIO_ATTACHED" && hwnd && audio){attached=true;trace(message);w.setTitle(hwnd==="screen"?"AltLive • Vídeo + áudio do sistema":"AltLive • Vídeo + áudio do aplicativo");}
        if(message==="VDO_AUDIO_READY")trace(message);
        const issue=String(message).match(/NotAllowedError|NotReadableError|NotFoundError|TypeError|ReferenceError|OverconstrainedError|InvalidStateError|AbortError|Permission denied|NotSupportedError/i);
        if(issue) trace(issue[0]);
    });
    wc.setWindowOpenHandler(()=>({action:"deny"}));
    const restrict=(e:{preventDefault():void},u:string)=>{if(new URL(u).origin!=="https://vdo.ninja") e.preventDefault();};
    wc.on("will-navigate",restrict);
    wc.on("will-redirect",restrict);
    wc.session.on("will-download",e=>e.preventDefault());
    wc.session.webRequest.onHeadersReceived((details,cb)=>{
        const headers=details.responseHeaders??{};
        const key=Object.keys(headers).find(k=>k.toLowerCase()==="permissions-policy") || "Permissions-Policy";
        headers[key]=[...(headers[key]??[]),"camera=(), microphone=()"];
        cb({responseHeaders:headers});
    });
    wc.session.setPermissionRequestHandler((sender,p,cb,details)=>{
        const types="mediaTypes" in details ? details.mediaTypes : undefined;
        trace("permission "+p+" "+(types?.join(",")??"-"));
        // Older Electron versions send media with no physical input devices for display-only capture.
        const display=p==="display-capture" || (p==="media" && types?.length===0);
        cb(sender===wc && wc.getURL().startsWith("https://vdo.ninja/") &&
            (p==="fullscreen" || (publisher && display && !used && Date.now()<deadline)));
    });
    wc.session.setPermissionCheckHandler((sender,p)=>sender===wc && (String(p)==="fullscreen" || (publisher && String(p)==="display-capture")));
    let used=false,granted=false;
    const deadline=Date.now()+30000;
    if(publisher){
        const expiry=setTimeout(()=>{if(!capturing)finish("Tempo esgotado. Confira a conexão e selecione a janela novamente.");},30000);
        w.once("closed",()=>clearTimeout(expiry));
    }
    wc.session.setDisplayMediaRequestHandler(async (request, grant)=>{
        trace("display request");
        const valid=()=> !wc.isDestroyed() && request.frame===wc.mainFrame &&
          new URL(wc.getURL()).origin==="https://vdo.ninja" && new URL(request.securityOrigin).origin==="https://vdo.ninja";
        try {
            if (closing || !publisher || used || !selection || !valid() || !request.videoRequested || Date.now()>deadline) {
                trace("rejected");return grant({});
            }
            used=true;
            const source=(await list()).find(s=>s.id===selection.id && s.name===selection.name);
            if(closing || !source || !valid()) {
                trace("source changed");
                finish("A janela mudou. Confirme a fonte novamente.");
                return grant({});
            }
            trace("approved video");
            w.setTitle("AltLive • Captura autorizada • feche para parar");
            if(hwnd)startAudio(hwnd);
            granted=true;
            grant({video:source});
        } catch {trace("display error");grant({});}
    });
    trace(publisher?"open publisher":"open viewer");
    try {
        await w.loadURL(address);
        if(!publisher)return;
        // One start per explicit confirmation. Only the exact VDO publisher and expected control.
        for(let i=0;i<60 && !used && !closing && !w.isDestroyed();i++){
            if(wc.getURL()!==address)break;
            const started=await wc.executeJavaScript(`(()=>{
                const b=document.querySelector("button.mainScreenShareButton");
                if(!b||b.disabled||!b.getClientRects().length||typeof window.publishScreen!=="function")return false;
                b.click();return true;
            })()`,true);
            if(started){trace("auto start");return;}
            await new Promise(resolve=>setTimeout(resolve,180));
        }
        if(!used&&!closing)finish("O VDO.Ninja não preparou a captura. Tente novamente.");
    } catch {
        if(!closing&&!w.isDestroyed())finish("Não foi possível carregar o VDO.Ninja.");
        if(!publisher)throw Error("Falha ao carregar VDO.Ninja");
    }
}

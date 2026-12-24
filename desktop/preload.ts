import {contextBridge,ipcRenderer,webFrame} from "electron";
if(process.isMainFrame && location.origin==="https://discord.com" && /^\/(channels|app|login)(\/|$)/.test(location.pathname)){
    ipcRenderer.invoke("altlive:page").then(({script,css,methods})=>{
        const api=Object.fromEntries(methods.map((method:string)=>[method,(...args:unknown[])=>ipcRenderer.invoke("altlive:"+method,...args)]));
        contextBridge.exposeInMainWorld("AltLiveDesktop",api);
        webFrame.insertCSS(css);
        return webFrame.executeJavaScript(script);
    }).catch(()=>console.warn("[AltLive] Falha ao carregar o painel."));
}

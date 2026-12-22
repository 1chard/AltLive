import { ChatBarButton, ChatBarButtonFactory } from "@api/ChatButtons";
import { copyWithToast } from "@utils/discord";
import { openModal } from "@utils/modal";
import definePlugin from "@utils/types";
import { ChannelStore, SelectedChannelStore, Modal, React, useState, useEffect, UserStore, VoiceStateStore } from "@webpack/common";
import { createLinks } from "./links";
import { follow, announce, session as s, shutdown, update, requestWatch, checkViewer } from "./session";
import { native } from "./config";

let captureError="", audioStatus="";
let links=createLinks(), last="", shareRoom="", epoch=0, running=false;
let timer: ReturnType<typeof setInterval>, unsub:()=>void;
const watch=(id:string)=>{
    if(links.watch.endsWith("="+id))void native.video(links.watch).catch(()=>update("Não foi possível abrir o vídeo."));
    else if(s.streams.some(a=>a[0]===id))requestWatch(id);
};
function person(uid:string,fallback:string){
    const user=uid && VoiceStateStore.getVoiceStateForUser(uid)?.channelId===s.room ? UserStore.getUser(uid) : undefined;
    return {name:user?.globalName||user?.username||fallback,avatar:user?.getAvatarURL(undefined,64,false)};
}
function watchVoice(){
    const voice=SelectedChannelStore.getVoiceChannelId()||"";
    if(last!==voice){
        epoch++;shareRoom="";last=voice;links=createLinks();seen.clear();clearNotices();
    }
    follow(voice);
}
function useSession(){
    const [,refresh]=useState(0);
    useEffect(()=>s.subscribe(()=>refresh(n=>n+1)),[]);
}
async function poll(){
    if(!running || !(s.opening||s.capture||s.live))return;
    running=false;
    const revision=epoch;
    try {
        const state=await native.captureState();
        if(epoch!==revision)return;
        const was=s.capture;
        const sound=state.active ? state.audioStatus||"" : "";
        if(sound!==audioStatus){audioStatus=sound;update();}
        if(state.active!==was||state.open!==s.opening){
            captureError=state.failure||"";
            s.capture=state.active;
            s.opening=state.open;
            if(!state.open || (was&&!state.active)){
                shareRoom="";
                links=createLinks();
            }
            update();
        }
        const publish=!!shareRoom && shareRoom===s.room && state.active;
        if(s.online && !s.busy && s.live!==publish){
            await announce(publish?links.watch.split("=")[1]:"");
        }
    } catch {
        if(epoch===revision){shareRoom="";if(s.live)await announce("");update("Falha ao consultar a captura.");}
    } finally {running=true;}
}
function Icon(){
    return <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect x="2" y="3" width="20" height="14" rx="3"/><path d="M8 21h8m-4-4v4M9 10l3-3 3 3m-3-3v7"/>
    </svg>;
}
const btn:React.CSSProperties={background:"#343947",color:"#f4f5fa",padding:"11px 12px",borderRadius:8,cursor:"pointer",fontSize:14,fontWeight:550};
const primary={...btn,background:"#5358ce"};
const row:React.CSSProperties={display:"flex",alignItems:"center",gap:9};
const small={color:"#bdc3d5",fontSize:13};
type Source={id:string;name:string;preview:string};
function Picker({cancel}:{cancel:()=>void}){
    const [items,list]=useState<Source[]>([]), [pick,choose]=useState<Source>(),[filter,search]=useState("");
    const [height,setHeight]=useState(0);
    const [audio,sound]=useState(false);
    const [message,status]=useState("");
    const [loading,waiting]=useState(false);
    const token=React.useRef(0);
    useEffect(()=>{void load();return ()=>{token.current++;};},[]);
    async function load(){
        const seq=++token.current;
        waiting(true);
        status("Buscando janelas…");
        try{
            const data=await native.sources();
            if(seq!==token.current)return;
            list(data);status(data.length?"":"Nenhuma fonte disponível.");
            const previews=await native.thumbnails();
            if(seq!==token.current)return;
            const fill=(item:Source)=>previews.find(p=>p.id===item.id&&p.name===item.name)||item;
            list(data.map(fill));
            choose(old=>old?fill(old):old);
        }catch{if(seq===token.current)status("Prévia indisponível. Selecione pelo nome ou atualize.");}
        finally{if(seq===token.current)waiting(false);}
    }
    const room=s.online?s.room:"";
    async function start(){
        if(!pick||s.opening)return;
        const version=++epoch;
        captureError="";
        shareRoom=room;
        s.opening=true;
        cancel();
        update();
        try{await native.video(links.publish,{id:pick.id,name:pick.name,audio,height});}
        catch{if(epoch===version){s.opening=false;shareRoom="";update("Erro ao abrir o transmissor.");}}
    }
    const filtered=items.filter(i=>i.name.toLowerCase().includes(filter.toLowerCase()));
    return <>
        {pick?<>
            {pick.preview&&<img src={pick.preview} style={{width:"100%",maxHeight:145,objectFit:"contain",borderRadius:8,background:"#101117"}}/>}
            <b style={{overflowWrap:"anywhere"}}>{pick.id.startsWith("screen:")?"Tela inteira":"Janela"} · {pick.name}</b>

            <label style={{...row,justifyContent:"space-between"}}>Resolução máxima
                <select style={{...btn,background:"#292b31",color:"white"}} value={height} onChange={e=>setHeight(Number(e.currentTarget.value))}>
                    <option value={0}>Automática</option>
                    {[480,720,1080,1440,2160].map(h=><option key={h} value={h}>{h}p</option>)}
                </select>
            </label>
            <label style={btn}><input type="checkbox" checked={audio} onChange={e=>sound(e.currentTarget.checked)}/> {pick.id.startsWith("screen:")?"Incluir áudio do sistema":"Incluir áudio do aplicativo"}</label>
            {audio&&pick.id.startsWith("window:")&&<small style={small}>Outras abas do mesmo aplicativo podem ser ouvidas. Use o Discord Desktop separado.</small> }
            <button style={primary} onClick={start}>{room?"Transmitir e anunciar":"Transmitir sem anunciar"}</button>
            <button style={btn} onClick={()=>choose(undefined)}>Voltar</button>
        </>:<>
            <input autoFocus aria-label="Filtrar janelas e telas" style={{...btn,cursor:"text",minWidth:0}} placeholder="Filtrar janelas e telas" value={filter} onChange={e=>search(e.currentTarget.value)}/>
            <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8,maxHeight:"min(45vh, 440px)",overflowY:"auto"}}>
                {!filtered.length&&!loading&&items.length>0&&<small style={{...small,gridColumn:"1 / -1"}}>Nenhuma janela encontrada.</small>}
                {filtered.map(i=><button key={i.id} style={{...btn,padding:6,textAlign:"left",minWidth:0}} title={i.name} onClick={()=>{sound(false);choose(i);}}>
                    {i.preview?<img alt="" src={i.preview} style={{width:"100%",height:78,objectFit:"contain",background:"#101117",borderRadius:5}}/>:<div style={{height:78,textAlign:"center"}}>{loading?"Carregando…":"Sem prévia"}</div>}
                    <div style={{textOverflow:"ellipsis",whiteSpace:"nowrap",overflow:"hidden",fontSize:12,paddingTop:5}}>{i.id.startsWith("screen:")?"Tela inteira · ":""}{i.name}</div>
                </button>)}
            </div>
            <div style={row}><button style={btn} disabled={loading} onClick={load}>Atualizar</button><button style={btn} onClick={cancel}>Cancelar</button></div>
        </>}
        {message&&<small style={small}>{message}</small>}
    </>;
}
function Panel({close}:{close:()=>void}){
    useSession();
    const [selecting,setSelecting]=useState<string|null>(null);
    useEffect(()=>setSelecting(null),[s.room]);
    const panelStyle:React.CSSProperties={display:"grid",gap:11,background:"#191b24",padding:16,color:"#fff",lineHeight:1.4,maxHeight:"68vh",overflowY:"auto",gridTemplateColumns:"minmax(0,1fr)"};
    if(selecting===s.room&&!s.opening)return <div key="picker" style={panelStyle}><Picker cancel={()=>setSelecting(null)}/></div>;
    const name=s.room?ChannelStore.getChannel(s.room)?.name||"Canal de voz":"Compartilhar tela";
    return <div style={panelStyle}>
        <div style={{...row,justifyContent:"space-between"}}><b>{name}</b><small style={small}>0.0.4</small></div>
        <div role="status" style={{color:s.capture?"#76e8bc":"#bfc6ff",fontSize:14}}>{s.capture?(s.live?"● Ao vivo no canal":"● Captura ativa · sem anúncio"):s.opening?"Iniciando captura…":s.room?s.status:"Entre em uma chamada para anunciar."}</div>
        {s.room&&!s.active&&<button style={btn} onClick={()=>follow(s.room,true)}>Reconectar à sala</button>}
        {s.online&&<><b>Ao vivo · {s.streams.length}</b>
        {s.streams.map(([id,nick,uid])=>{
            const p=person(uid,nick);
            return <button key={id} style={{...btn,...row}} onClick={()=>watch(id)}>
                {p.avatar&&<img src={p.avatar} width={30} height={30} style={{borderRadius:30}}/>}
                <span style={{flex:1,textAlign:"left",overflowWrap:"anywhere"}}>{p.name}</span> Assistir ↗</button>;
        })}</>}
        {captureError&&<small role="alert" style={{color:"#ffb1ba"}}>{captureError}</small>}
        {s.capture&&<small role="status" style={small}>{audioStatus||"Somente vídeo"}</small>}
        {s.capture&&<button style={btn} onClick={()=>void native.showPublisher()}>Abrir controles do VDO.Ninja</button>}
        {s.opening?<button style={{...btn,background:"#a52f41"}} onClick={()=>void native.stopPublisher()}>{s.capture?"Encerrar transmissão":"Cancelar início"}</button>:<button style={primary} onClick={()=>setSelecting(s.room)}>Escolher janela ou tela</button>}
        {s.capture&&s.online&&<button style={btn} onClick={()=>{shareRoom=shareRoom?"":s.room;update();}}>{shareRoom?"Ocultar da sala":"Anunciar na sala"}</button>}
        <div style={{...row,flexWrap:"wrap"}}><button style={btn} onClick={()=>copyWithToast(links.watch)}>Copiar convite</button>
        <button style={btn} onClick={()=>watch(links.watch.split("=")[1])}>Testar como espectador</button></div>
        <small style={small}>Aprovação por presença, sem identidade verificada. Quem tiver o link pode assistir. Trocar de canal fecha o vídeo. Fechar este painel mantém a captura.</small>
        <button style={btn} onClick={close}>Fechar painel</button>
    </div>;
}
function openPanel(){openModal(props=><Modal {...props} title="AltLive" actions={[]}><Panel close={props.onClose}/></Modal>);}
function Chat(){
    useSession();
    return <ChatBarButton tooltip="Compartilhar via AltLive" onClick={openPanel}>
        <span style={{...row,gap:2,color:s.capture?"#3ba77e":s.streams.length?"#ed445b":"inherit"}}><Icon/>{s.streams.length||null}</span>
    </ChatBarButton>;
}
const render:ChatBarButtonFactory=({isMainChat})=>isMainChat?<Chat/>:null;
const seen=new Set<string>();
const notices=new Map<string,HTMLButtonElement>();
function clearNotices(){
    for(const n of notices.values())n.remove();
    notices.clear();
}
function notify(){
    for(const id of seen)if(!s.streams.some(a=>a[0]===id)){
        seen.delete(id);notices.get(id)?.remove();notices.delete(id);
    }
    for(const [id,nick,uid] of s.streams){
        if(seen.has(id))continue;
        seen.add(id);
        const p=person(uid,nick);
        const n=document.createElement("button");
        n.style.cssText="display:flex;align-items:center;gap:12px;color:white;background:#22242e;padding:14px;border:1px solid #444654;border-radius:12px;box-shadow:0 8px 30px #0005;text-align:left;cursor:pointer;width:310px;font-size:14px;line-height:1.45";
        if(p.avatar){const img=document.createElement("img");img.src=p.avatar;img.style.cssText="width:36px;height:36px;border-radius:50%";n.append(img);}
        const label=document.createElement("span");
        label.textContent=p.name+" está ao vivo";
        const action=document.createElement("strong");action.textContent="Assistir ↗";action.style.cssText="margin-left:auto;color:#c3ccff;white-space:nowrap";
        n.append(label,action);
        let stack=document.getElementById("vdo-notices");
        if(!stack){
            stack=document.createElement("div");stack.id="vdo-notices";stack.setAttribute("aria-live","polite");
            stack.style.cssText="position:fixed;right:20px;bottom:84px;display:grid;gap:8px;z-index:10000;max-height:45vh;overflow:hidden";
            document.body.append(stack);
        }
        stack.prepend(n);notices.set(id,n);
        const dismiss=()=>{n.remove();if(notices.get(id)===n)notices.delete(id);};
        n.onclick=()=>{watch(id);dismiss();};
        setTimeout(dismiss,8000);
    }
}
function rowUser(element:HTMLElement):string{
    const key=Object.keys(element).find(k=>k.startsWith("__reactFiber$"));
    if(!key)return "";
    let node=(element as any)[key];
    for(let i=0;node&&i<12;i++,node=node.return){
        const p=node.memoizedProps;
        const id=p?.user?.id||p?.voiceState?.userId||p?.userId;
        if(typeof id==="string")return id;
    }
    return "";
}
function decorate(){
    const panel=document.querySelector<HTMLElement>('section[class*="panels_"],[class*="panels_"]');
    if(panel){
        let bar=panel.querySelector<HTMLButtonElement>("#vdo-voice");
        if(!bar){
            bar=document.createElement("button");bar.id="vdo-voice";bar.onclick=openPanel;
            bar.style.cssText="display:flex;align-items:center;justify-content:center;gap:7px;flex-shrink:0;min-height:28px;width:calc(100% - 16px);margin:4px 8px 2px;padding:5px 8px;cursor:pointer;border-radius:7px;font-size:13px;font-weight:600";
            panel.prepend(bar);
        }
        const label=s.capture?(s.live?"● Ao vivo":"● Transmissão privada")+" · "+(audioStatus||"Somente vídeo"):s.streams.length?"● Assistir · "+s.streams.length+" ao vivo":"AltLive · Compartilhar tela";
        if(bar.textContent!==label){
            bar.textContent=label;
            bar.style.background=s.capture?"#155f4c":s.streams.length?"#952e42":"var(--background-modifier-hover,#383b46)";
            bar.style.color=s.capture||s.streams.length?"white":"var(--text-normal,#eee)";
        }
    }
    if(!s.live&&!s.streams.length){document.querySelectorAll(".vdo-live").forEach(n=>n.remove());return;}
    const mine=UserStore.getCurrentUser()?.id;
    for(const el of document.querySelectorAll<HTMLElement>('[class*="voiceUser_"]')){
        const uid=rowUser(el);
        const own=uid===mine&&s.live;
        const id=own?links.watch.split("=")[1]:s.streams.find(a=>uid&&a[2]===uid)?.[0];
        let badge=el.querySelector<HTMLButtonElement>(".vdo-live");
        if(!id||VoiceStateStore.getVoiceStateForUser(uid)?.channelId!==s.room){badge?.remove();continue;}
        if(!badge){
            badge=document.createElement("button");badge.className="vdo-live";
            badge.textContent="AO VIVO";
            badge.style.cssText="flex-shrink:0;align-self:center;position:relative;z-index:2;background:#c22c44;color:white;font-size:10px;line-height:16px;font-weight:800;padding:0 5px;border-radius:4px;margin:0 5px;white-space:nowrap;cursor:pointer";
            (el.querySelector('[class*="content_"]')||el).append(badge);
        }
        badge.title=own?"Gerenciar transmissão":"Assistir via AltLive";
        badge.onclick=e=>{e.preventDefault();e.stopPropagation();if(own)openPanel();else watch(id);};
    }
}
export default definePlugin({
    name:"AltLive",
    description:"0.0.4 • Transmissões de tela por canal, com prévias e avisos ao vivo.",
    authors:[{name:"AltLive Prototype",id:0n}],
    chatBarButton:{icon:Icon,render},
    start(){
        running=true;
        SelectedChannelStore.addChangeListener(watchVoice);
        unsub=s.subscribe(()=>{notify();decorate();});
        watchVoice();decorate();
        timer=setInterval(()=>{void poll();checkViewer();decorate();},800);
    },
    stop(){
        clearInterval(timer);epoch++;unsub?.();running=false;
        SelectedChannelStore.removeChangeListener(watchVoice);
        shutdown();s.opening=s.capture=false;
        last=shareRoom="";links=createLinks();
        clearNotices();seen.clear();
        document.querySelectorAll("#vdo-voice,.vdo-live,#vdo-notices").forEach(n=>n.remove());
    }
});

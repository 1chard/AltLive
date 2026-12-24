// Assistir: escolhe onde o vídeo abre, passa para a janela destacada e de volta, e fecha quando a transmissão acaba.
import { alertUser, dismiss, notify } from "./avisos";
import { capture } from "./capture";
import * as cinema from "./cinema";
import { native, settings } from "./config";
import { callOf, directWith, isVoiceRoom, me, onScreen } from "./discord";
import { requestWatch, setPlayer } from "../session";
import { present } from "../lobby";
import { nameOf } from "./discord";
import { session } from "./session";

/** room: chamada de onde veio o convite. from: sala em que ele foi visto. */
interface Watching { name: string; uid: string; room: string; key:string; }
/** O que está aberto dentro do Discord. */
let inside: Watching & { id: string; } | undefined;
/** Vídeos em janelas destacadas. checking: já conferindo se terminou. */
const windows = new Map<string, Watching>();

const chatOnScreen = () => [...document.querySelectorAll('main[class*="chatContent_"]')].some(main => main.getClientRects().length);

/**
 * Canal ou conversa em que o vídeo aparece grande, sempre com o chat ao lado.
 * here: a pessoa clicou em um link no chat e continua nele.
 */
function homeFor(uid: string, room: string, here: boolean) {
    if (room) return room;
    const call = callOf(uid);
    if (!here && call && isVoiceRoom(call)) return call;
    return chatOnScreen() ? onScreen() : directWith(uid);
}


let epoch=0, request=0, checking=false;
const valid=(v:Watching)=>!v.uid || v.uid===me() || (v.room===session.room && present(v.uid,v.room) && present(me(),v.room));
export async function watch(id:string,name="",here=false){
    dismiss(id);
    if(!/^[a-f0-9]{32}$/.test(id)){
        if(session.streams.some(s=>s.id===id))requestWatch(id);
        return;
    }
    await play(id,{name,uid:id===capture.id?me():"",room:session.room,key:""},here);
}
async function play(id:string,v:Watching,here=false,back=false){
    const turn=epoch, pending=++request;
    if(!back && await native.focusViewer(id).catch(()=>false))return;
    if(turn!==epoch || pending!==request || ended(v))return;
    inside={...v,id};
    const own=id===capture.id;
    await cinema.play({id,name:v.name,uid:v.uid,own,home:homeFor(v.uid,v.key?v.room:"",here),
        popOut:async options=>{
            if(!valid(v)||cinema.showing()?.id!==id)return false;
            const ok=await native.popOut(id,{...options,name:v.name});
            if(!ok)return false;
            if(turn!==epoch||ended(v)||cinema.showing()?.id!==id){void native.closeViewer(id);return false;}
            windows.set(id,v);return true;
        }});
}
export const watchingNow=()=>{const s=cinema.showing();return s&&!s.own?s.name||"transmissão":"";};
export const stopWatching=cinema.stop;
export function leftCall(){
    epoch++;inside=undefined;windows.clear();session.look("");cinema.stop();
}
function ended(v:Watching){
    return !valid(v) || !!v.key && session.phase==="online" && !session.streams.some(s=>s.uid===v.uid && s.id===v.key);
}
export function closeEnded(){
    cinema.refresh();
    const now=cinema.showing();
    if(now && inside && (ended(inside)||now.own&&!capture.opening)){
        if(settings.avisos&&!now.own)notify({title:(inside.name||"A pessoa")+" encerrou a transmissão"});
        cinema.stop();inside=undefined;
    }
    for(const [id,v] of windows)if(ended(v)){windows.delete(id);void native.closeViewer(id);}
    session.look(!settings.identificar?"":(cinema.showing()?.kind==="playing" && inside?.key)||[...windows.values()][0]?.key||"");
}
export async function events(){
    if(checking||!windows.size)return;
    const turn=epoch;checking=true;
    try{
        const [ids,queue]=await Promise.all([native.viewerIds(),native.takeEvents()]);
        if(turn!==epoch)return;
        for(const id of windows.keys())if(!ids.includes(id))windows.delete(id);
        for(const [event,id,value] of queue){
            const v=windows.get(id);
            if(!v||!valid(v))continue;
            if(event==="sound"&&id!==capture.id)cinema.rememberVolume(v.uid,Number(value));
            if(event==="back"){
                windows.delete(id);void native.showDiscord();
                await play(id,v,false,true);void native.closeViewer(id);
            }
        }
    }catch{alertUser("Não foi possível atualizar a janela.");}finally{checking=false;}
}
export function setupWatching(){
    const off=cinema.setup();
    setPlayer((id,uid,key)=>{
        if(session.streams.some(s=>s.uid===uid&&s.id===key))void play(id,{uid,key,name:nameOf(uid),room:session.room});
    });
    return ()=>{setPlayer();leftCall();off();};
}

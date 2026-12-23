import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { native } from "./config";
import * as Store from "@api/DataStore";

import { Lobby } from "./lobby";

let lobby:Lobby|undefined;
let playApproved: ((id:string,uid:string,key:string)=>void) | undefined;
export function setPlayer(fn?:typeof playApproved){playApproved=fn;}
let sendState=()=>{};
export function visibility(profile:boolean, watching:string){
    if(!lobby || (lobby.profile===profile && lobby.watching===watching))return;
    lobby.profile=profile; lobby.watching=watching; sendState();
}
export function watchers(){return lobby?.watchers()??[];}
export function requestWatch(to:string){
    void lobby?.watch(to).catch(()=>update("Erro ao solicitar acesso."));
}
let stopRenewal=()=>{};
let pending = Promise.resolve();
let client: SupabaseClient | undefined;
let channel: RealtimeChannel | undefined;
let desired = "", version = 0;
const listeners = new Set<() => void>();
export const session = {
    device: "", room: "", status: "Desconectado", active: false, online: false, busy: false, live: false,
    streams: [] as string[][],
    subscribe(fn: () => void) {
        listeners.add(fn);
        return () => { listeners.delete(fn); };
    }
};
export function update(status?: string) {
    if (status) session.status = status;
    listeners.forEach(fn => fn());
}

export function leave(status = "Desconectado") {
    const old = client, previous = channel;
    version++;
    stopRenewal();
    channel = undefined;
    desired = "";
    sendState=()=>{};lobby?.dispose();lobby=undefined;
    Object.assign(session, { active: false, online: false, busy: false, live: false, streams: [] });
    update(status);
    if (old && previous) pending = pending.then(async () => { await old.removeChannel(previous); }).catch(() => {});
}

function sync(c: RealtimeChannel) {
    if (channel !== c || !session.online) return;
    session.streams = lobby?.sync(Object.values(c.presenceState()).flat()) ?? [];
    update();
}
export async function announce(id: string) {
    const c = channel;
    if (!c || !session.online || session.busy) return;
    const n = ++version;
    desired = id;
    session.busy = true;
    update("Sincronizando…");
    try {
        const active=lobby;
        if(!active)throw Error();
        await active.publish(id);
        if(channel!==c)return;
        if(await c.track(active.state())!=="ok")throw Error();
        if (version !== n) return;
        session.busy = false;
        session.live = !!id;
        sync(c);
        update(id ? "Ao vivo • aprovação pela chamada" : "Na sala • sem anúncio");
    } catch {
        if (version === n) leave("Falha ao sincronizar. Entre novamente.");
    }
}

async function connect(room: string) {
    if (session.active) return;
    session.active = true;
    update("Identificando instalação…");
    const n = ++version;
    try {
        const config = await native.settings();
        if (n !== version) return;
        if (!config) return leave("Configuração global indisponível.");
        const {url,key}=config;
        session.room=room;
        const db = client ??= createClient(url,key,{
            auth:{persistSession:true,detectSessionInUrl:false,storageKey:"VdoNinja03-"+new URL(url).hostname,
                storage:{
                    getItem:async k=>(await Store.get<string>(k))??null,
                    setItem:async (k,v)=>{await Store.set(k,v);},
                    removeItem:async k=>{await Store.del(k);}
                }}
        });
        const saved=await db.auth.getSession();
        if(n!==version) return;
        if(saved.error) return leave("Falha ao recuperar a sessão. Confira a rede.");
        const auth=saved.data.session ? saved : await db.auth.signInAnonymously();
        if(n!==version) return;
        const user=auth.data.session?.user;
        if(!user || auth.error) return leave("Confira a chave e a autenticação anônima no Supabase.");
        session.device=user.id;
        const {data,error}=await db.rpc("alt_enter",{p_voice:room});
        if(n!==version) return;
        if(error) return leave("Confira Configurar.sql e a rede.");
        if(data!=="alt3:"+room) return leave("Limite de entradas. Aguarde um minuto e reconecte.");
        await db.realtime.setAuth();
        if(n!==version) return;
        const c = channel = db.channel(data, { config: { private: true } });
        const renew=setInterval(async()=>{
            if(channel!==c)return;
            try{
                const r=await db.rpc("alt_enter",{p_voice:room});
                if(channel===c&&(r.error||r.data!==data))leave("Reconecte à sala.");
            }catch{if(channel===c)leave("Falha na renovação da sala.");}
        },45*60*1000);
        stopRenewal=()=>clearInterval(renew);
        let queue=Promise.resolve();
        const send=()=>{
            queue=queue.then(async()=>{
                if(channel!==c||!lobby||!session.online)return;
                if(await c.track(lobby.state())!=="ok") throw Error();
            }).catch(()=>{if(channel===c)leave("Falha na solicitação. Reconecte à sala.");});
        };
        sendState=send;
        lobby=new Lobby(room,send,(id,uid,key)=>{
            if(channel!==c)return;
            playApproved?.(id,uid,key);
        },update);
        c.on("presence", { event: "sync" }, () => sync(c)).subscribe(status => {
            if (channel !== c) return;
            if (status !== "SUBSCRIBED") return leave("Conexão encerrada. Verifique a rede e entre novamente.");
            session.online = true;
            void announce(desired);
        });
    } catch {
        if (version === n) leave("Erro de conexão. Verifique a configuração.");
    }
}
export function shutdown(){
    revision++; target = "";
    session.room = "";
    leave();
    if(client) {
        void client.auth.stopAutoRefresh();
        void client.realtime.disconnect();
        client=undefined;
    }
    void native.closeAll();
}

let target = "";
let revision = 0;
export function follow(voice: string, retry=false) {
    const next = /^[0-9]{16,20}$/.test(voice) ? voice : "";
    if (target===next && !retry) return;
    const changed = next!==target;
    target=next;
    const turn=++revision;
    session.room=next;
    if(changed){void native.closeAll();}
    leave(next ? "Conectando ao canal…" : "Entre em um canal de voz.");
    if(next) pending=pending.then(async()=>{
        if(turn===revision && target===next) await connect(next);
    });
}

import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { native } from "./config";
import * as Store from "@api/DataStore";

export function invitations(state: Record<string, unknown[]>, mine: string) {
    const result = new Map<string,[string,string]>();
    for (const p of Object.values(state).flat()) {
        if (!p || typeof p !== "object") continue;
        const { id, nick, uid } = p as Record<string, unknown>;
        if (typeof id === "string" && /^[a-f0-9]{32}$/.test(id) && id !== mine &&
            typeof nick === "string" && /^[\p{L}\p{N} _.-]{1,24}$/u.test(nick))
            result.set(id, [nick,typeof uid==="string" && /^\d{16,20}$/.test(uid)?uid:""]);
    }
    return [...result].map(([id,[name,uid]])=>[id,name,uid]);
}

export let identity="";
export function setIdentity(id:string){identity=id;}
let pending = Promise.resolve();
let client: SupabaseClient | undefined;
let channel: RealtimeChannel | undefined;
let nick = "", desired = "", version = 0;
const listeners = new Set<() => void>();
export const session = {
    capture:false, opening:false, device: "", room: "", status: "Desconectado", active: false, online: false, busy: false, live: false,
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
    channel = undefined;
    desired = nick = "";
    Object.assign(session, { active: false, online: false, busy: false, live: false, streams: [] });
    update(status);
    if (old && previous) pending = pending.then(async () => { await old.removeChannel(previous); }).catch(() => {});
}

function sync(c: RealtimeChannel) {
    if (channel !== c || !session.online) return;
    session.streams = invitations(c.presenceState(), desired);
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
        if (await c.track({ nick, id, ...(id && identity ? {uid:identity} : {}) }) !== "ok") throw Error();
        if (version !== n) return;
        session.busy = false;
        session.live = !!id;
        sync(c);
        update(id ? "Convite anunciado" : "Na sala • sem anúncio");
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
        if (!config) return leave("Confira sala.json na pasta dist e reinicie o Discord.");
        const {url,key,code}=config;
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
        nick="PC-"+user.id.slice(0,8);
        const {data,error}=await db.rpc("vdo_enter",{p_code:code,p_voice:room});
        if(n!==version) return;
        if(error) return leave("Confira Configurar.sql e a rede.");
        if(typeof data!=="string" || !data.startsWith("vdo4:") || !data.endsWith(":"+room))
            return leave("Código recusado. Confira sala.json e reinicie.");
        await db.realtime.setAuth();
        if(n!==version) return;
        const c = channel = db.channel(data, { config: { private: true } });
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
    target = "";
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
    if(changed){session.capture=session.opening=false;void native.closeAll();}
    leave(next ? "Conectando ao canal…" : "Entre em um canal de voz.");
    if(next) pending=pending.then(async()=>{
        if(turn===revision && target===next) await connect(next);
    });
}

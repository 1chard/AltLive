import { SelectedChannelStore, UserStore, VoiceStateStore } from "@webpack/common";

export const current = () => UserStore.getCurrentUser()?.id || "";
export function present(uid:string, room:string) {
    return !!room && /^\d{16,20}$/.test(uid) && SelectedChannelStore.getVoiceChannelId()===room &&
        VoiceStateStore.getVoiceStateForUser(uid)?.channelId===room;
}
const alg={name:"ECDH",namedCurve:"P-256"};
const encode=(bytes:ArrayBuffer)=>btoa(String.fromCharCode(...new Uint8Array(bytes)));
const decode=(s:string)=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const valid=(p:unknown):p is string=>typeof p==="string" && /^B[A-Za-z0-9+/]{86}=$/.test(p);
async function pair(){
    const keys=await crypto.subtle.generateKey(alg,false,["deriveKey"]) as CryptoKeyPair;
    return {secret:keys.privateKey,pub:encode(await crypto.subtle.exportKey("raw",keys.publicKey))};
}
async function shared(secret:CryptoKey,peer:string){
    const pub=await crypto.subtle.importKey("raw",decode(peer),alg,false,[]);
    return crypto.subtle.deriveKey({name:"ECDH",public:pub},secret,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
type Peer={profile?:boolean; watching?:string;uid:string;live:string;ask?:{to:string;key:string};answers?:Record<string,string>};
type Keys=Awaited<ReturnType<typeof pair>>;
export class Lobby {
    private host?:Keys;
    private link="";
    private request?:Keys & {to:string;uid:string};
    private peers:Peer[]=[];
    private answers=new Map<string,string>();
    private working=new Set<string>();
    private timer?:ReturnType<typeof setTimeout>;
    private epoch=0;
    private busy=false;
    private nextWatch=0;
    private grants:{uid:string;time:number}[]=[];
    constructor(private room:string,private send:()=>void,private play:(id:string,uid:string,key:string)=>void,private status:(msg:string)=>void){}
    dispose(){
        this.epoch++;clearTimeout(this.timer);this.host=this.request=undefined;
        this.answers.clear();this.peers=[];this.link="";
    }
    async publish(id:string){
        this.host=undefined;this.link="";this.answers.clear();
        const n=this.epoch;
        if(id){
            const keys=await pair();
            if(this.epoch===n){this.host=keys;this.link=id;}
        }
    }
    profile=false;
    watching="";
    watchers(){return [...new Set(this.peers.filter(p=>this.host && p.watching===this.host.pub && this.allowed(p.uid)).map(p=>p.uid))];}
    state(){
        const r=this.request;
        return {profile:!!this.host && this.profile,watching:this.watching,uid:r||this.host||this.watching?current():"",live:this.host?.pub||"",ask:r?{key:r.pub,to:r.to}:null,answers:Object.fromEntries(this.answers)};
    }
    private allowed(uid:string){
        return uid!==current() && present(current(),this.room) && present(uid,this.room);
    }
    async watch(to:string){
        const n=this.epoch,peer=this.peers.find(p=>p.live===to);
        if(!peer||!this.allowed(peer.uid))return this.status("Participante fora da chamada.");
        if(Date.now()<this.nextWatch)return this.status("Aguarde 3 segundos antes de tentar novamente.");
        this.nextWatch=Date.now()+3000;
        const keys=await pair();
        if(n!==this.epoch||!this.allowed(peer.uid))return;
        this.request={...keys,to,uid:peer.uid};
        clearTimeout(this.timer);
        this.timer=setTimeout(()=>{
            this.request=undefined;this.send();this.status("Sem aprovação. Confira a chamada e tente de novo.");
        },15000);
        this.status("Pedindo acesso ao transmissor…");this.send();
    }
    sync(raw:unknown[]){
        this.peers=raw.slice(0,200).filter((p):p is Peer=>!!p&&typeof p==="object"&&typeof (p as Peer).uid==="string"&&this.allowed((p as Peer).uid));
        const active=new Set(this.peers.filter(p=>p.ask?.to===this.host?.pub).map(p=>p.ask?.key));
        for(const k of this.answers.keys())if(!active.has(k))this.answers.delete(k);
        for(const p of this.peers){
            if(this.host&&p.ask?.to===this.host.pub&&valid(p.ask.key)&&this.working.size+this.answers.size<8)
                void this.grant(this.host,p.uid,p.ask.key);
            const r=this.request;
            if(r&&p.live===r.to&&p.uid===r.uid&&p.answers?.[r.pub]&&!this.busy)void this.receive(r,p.answers[r.pub]);
        }
        return this.peers.filter(p=>valid(p.live)).map(p=>[p.live,"Participante",p.uid,p.profile===true?"profile":""]);
    }
    private async grant(host:Keys,uid:string,key:string){
        if(this.working.has(key)||this.answers.has(key))return;
        const time=Date.now();
        this.grants=this.grants.filter(g=>time-g.time<60000);
        if(this.grants.length>=30||this.grants.filter(g=>g.uid===uid).length>=5)return;
        this.grants.push({uid,time});
        this.working.add(key);
        try{
            const aes=await shared(host.secret,key);
            const iv=crypto.getRandomValues(new Uint8Array(12));
            const data=await crypto.subtle.encrypt({name:"AES-GCM",iv},aes,new TextEncoder().encode(this.link));
            if(this.host!==host||!this.allowed(uid)||!this.peers.some(p=>p.uid===uid&&p.ask?.key===key&&p.ask.to===host.pub))return;
            this.answers.set(key,encode(iv.buffer)+encode(data));this.send();
        }catch{/* Ignore invalid public keys. */}finally{this.working.delete(key);}
    }
    private async receive(r:Keys & {to:string;uid:string},value:string){
        if(typeof value!=="string"||value.length!==80)return;
        this.busy=true;
        try{
            const aes=await shared(r.secret,r.to);
            const clear=await crypto.subtle.decrypt({name:"AES-GCM",iv:decode(value.slice(0,16))},aes,decode(value.slice(16)));
            const id=new TextDecoder().decode(clear);
            if(this.request!==r||!this.allowed(r.uid)||!this.peers.some(p=>p.live===r.to&&p.uid===r.uid)||!/^[a-f0-9]{32}$/.test(id))return;
            clearTimeout(this.timer);this.request=undefined;this.send();
            this.status("Acesso aprovado.");this.play(id,r.uid,r.to);
        }catch{/* Ignore invalid replies. */}finally{this.busy=false;}
    }
}

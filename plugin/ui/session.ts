import { session as base, follow, visibility, watchers } from "../session";
import { present } from "../lobby";
export { announce, update } from "../session";
export const subscribe=base.subscribe;
export const reconnect=()=>follow(base.room,true);
export interface Stream {id:string; nick:string; uid:string; profile:boolean}
export const liveNow=(): Stream[] => base.streams.filter(([, ,uid])=>present(uid,base.room)).map(([id,nick,uid,flag])=>({id,nick,uid,profile:flag==="profile"}));
let profile=false, looking="";
export function setProfile(on:boolean){profile=on;visibility(profile,looking);}
export const session={
    get room(){return base.room;},
    get live(){return base.live;},
    get status(){return base.status;},
    get phase(){return base.online?"online":!base.room?"idle":base.active?"connecting":"error";},
    get streams(){return liveNow();},
    watching:(_id:string)=>watchers(),
    look(key:string){looking=key;visibility(profile,key);}
};
export const profiles={

    get ready(){return !!base.room;},
    get streams(){return liveNow().filter(s=>s.profile);},
    get live(){return base.live && profile;}
};

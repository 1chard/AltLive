import "./style.css";
import "./cinema.css";
import { SelectedChannelStore } from "@webpack/common";
import { follow, shutdown, session } from "../session";
import { closeEnded, events, leftCall, setupWatching } from "./assistir";
import { moved, poll, reset } from "./capture";
import { syncChat } from "./chat";
import { native, restore } from "./config";
import { myCall } from "./discord";
import { openLink } from "./links";
import { announceNew, decorate, forgetNotices } from "./overlay";
import { closePanel } from "./ui";

let generation=0;
let cleanup=()=>{};
function followCall(){
    const next=myCall();
    if(next===session.room)return;
    closePanel();forgetNotices();leftCall();moved();follow(next);
}
function refresh(){
    for(const step of [syncChat,announceNew,closeEnded,decorate]){
        try{step();}catch{console.warn("[AltLive]",step.name);}
    }
}
export function start(){
    const turn=++generation;
    void Promise.all([restore(),native.closeAll()]).then(()=>{
        if(turn!==generation)return;
        const off=setupWatching(), unsubscribe=session.subscribe(refresh);
        SelectedChannelStore.addChangeListener(followCall);
        addEventListener("click",openLink,true);
        followCall();refresh();
        const timer=setInterval(()=>{followCall();void poll();void events();refresh();},800);
        cleanup=()=>{
            clearInterval(timer);unsubscribe();off();
            SelectedChannelStore.removeChangeListener(followCall);
            removeEventListener("click",openLink,true);
        };
    });
}
export function stop(){
    generation++;cleanup();cleanup=()=>{};
    closePanel();forgetNotices();reset();syncChat();shutdown();
    document.querySelectorAll("#vdo-voice,.vdo-chat,.vdo-live,.vdo-tag,#vdo-avisos").forEach(n=>n.remove());
}

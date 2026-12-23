import {findDiscord} from "./discord";
import {start,stop} from "../plugin/ui/index";
import {ready} from "../plugin/ui/overlay";
import {alertUser} from "../plugin/ui/avisos";
let tries=0;
function wait(){
    if(ready()){
        if(document.querySelector("#vdo-voice"))return;
        if(findDiscord()){
            start();
            addEventListener("pagehide",stop,{once:true});
            return;
        }
        if(++tries===30)alertUser("AltLive não encontrou os controles do Discord. Verifique a versão.");
    }
    setTimeout(wait,tries>=30?30000:1000);
}
wait();

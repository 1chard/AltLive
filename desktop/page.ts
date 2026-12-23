import {findDiscord} from "./discord";
import {start,stop} from "../plugin/ui/index";
import {ready} from "../plugin/ui/overlay";
import {alertUser} from "../plugin/ui/avisos";
let tries=0;
// A API de parada encerra apenas a instância em memória. A opção salva permanece intacta.
function pauseDuplicate(){
    const manager=(window as any).Vencord?.Plugins;
    const plugin=manager?.plugins?.AltLive;
    if(!plugin?.started)return true;
    if(!manager.stopPlugin?.(plugin))return false;
    return !plugin.started;
}
function wait(){
    if(ready()){
        if(findDiscord()){
            if(!pauseDuplicate() || document.querySelector("#vdo-voice"))return;
            start();
            const timer=setInterval(()=>{
                if(!pauseDuplicate())clearInterval(timer);
            },1500);
            addEventListener("pagehide",()=>{clearInterval(timer);stop();},{once:true});
            return;
        }
        if(++tries===30)alertUser("AltLive não encontrou os controles do Discord. Verifique a versão.");
    }
    setTimeout(wait,tries>=30?30000:1000);
}
wait();

import type { IpcMainInvokeEvent } from "electron";
export function requireDiscord(e:IpcMainInvokeEvent){
    const frame=e.senderFrame;
    if(!frame || frame!==e.sender.mainFrame || !/^https:\/\/(?:ptb\.|canary\.)?discord\.com\//.test(frame.url))
        throw Error("Origem inválida");
}

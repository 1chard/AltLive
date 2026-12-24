import {found} from "./discord";
export * as React from "react";
export {useEffect,useLayoutEffect,useRef,useState} from "react";
export {createRoot} from "react-dom/client";
export const SelectedChannelStore={
    getVoiceChannelId:()=>found.SelectedChannelStore?.getVoiceChannelId(),
    addChangeListener:(fn:()=>void)=>found.SelectedChannelStore?.addChangeListener(fn),
    removeChangeListener:(fn:()=>void)=>found.SelectedChannelStore?.removeChangeListener(fn)
};
export const VoiceStateStore={getVoiceStateForUser:(id:string)=>found.VoiceStateStore?.getVoiceStateForUser(id)};
export const UserStore={getCurrentUser:()=>found.UserStore?.getCurrentUser()};
export const native=(window as any).AltLiveDesktop;
export const chatSupported=true;

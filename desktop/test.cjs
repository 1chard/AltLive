const {JSDOM}=require("jsdom"),fs=require("node:fs"),assert=require("node:assert/strict");
const {window:w}=new JSDOM('<!doctype html><body><section class="panels_test"></section></body>',{url:"https://discord.com/channels/@me",runScripts:"outside-only",pretendToBeVisual:true});
const document=w.document,wait=ms=>new Promise(r=>setTimeout(r,ms));
const store=(displayName,methods={})=>Object.assign(Object.create({constructor:{displayName}}),methods);
const mock={
   UserStore:store("UserStore",{getCurrentUser:()=>({id:"111111111111111111"})}),
   VoiceStateStore:store("VoiceStateStore"),ChannelStore:store("ChannelStore"),PermissionStore:store("PermissionStore"),
   SelectedChannelStore:store("SelectedChannelStore",{getVoiceChannelId:()=>"",getChannelId:()=>"app",addChangeListener(){},removeChangeListener(){}})
};
let published=0;
const source={id:"screen:1:0",name:"Teste",originalName:"Teste",icon:""};
Object.assign(w,{TextEncoder,TextDecoder,MessageChannel,ResizeObserver:class{observe(){}disconnect(){}},
  webpackChunkdiscord_app:Object.assign([],{push:arr=>arr[2]({c:{stores:{exports:mock}}})}),
  AltLiveDesktop:{closeAll:async()=>{},sources:async()=>[source],thumbnails:async()=>[],publish:async(id,s)=>{assert.equal(s.audio,false);published++}}});
(async()=>{
 const old=document.createElement("button");old.id="vdo-voice";if(!process.argv.includes("--clean"))document.body.append(old);
 const plugin={started:true},other={started:true};
 if(!process.argv.includes("--clean"))w.Vencord={Plugins:{plugins:{AltLive:plugin,Other:other},stopPlugin(p){assert.equal(p,plugin);p.started=false;old.remove();return true;}}};
 w.eval(fs.readFileSync("build/desktop/page.js","utf8"));
 await wait(160);
 assert.equal(document.querySelectorAll("#vdo-voice").length,1);assert.equal(plugin.started,process.argv.includes("--clean"));assert(other.started);
 document.querySelector(".vdo-bar-main").click();
 await wait(650);
 const src=document.querySelector(".vdo-source");
 assert(src);src.click();await wait(100);
 assert.equal(published,0);
 const confirm=[...document.querySelectorAll("button")].find(b=>b.textContent==="Transmitir");
 assert(confirm);confirm.click();await wait(100);assert.equal(published,1);
 console.log(w.Vencord?"Com Vencord":"Sem Vencord", "painel pronto • painel React, seleção, confirmação e áudio desligado OK");
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{w.close();process.exit(process.exitCode||0)});

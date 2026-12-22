const es=require("esbuild"),vm=require("node:vm"),assert=require("node:assert/strict");
const {document}=new (require("jsdom").JSDOM)('<html><body><section class="panels_a"></section><div class="voiceUser_b"><div class="content_c"></div></div></body></html>').window;
const row=document.querySelector(".voiceUser_b"), uid="123456789012345678",room="999999999999999999",id="f".repeat(32);
row.__reactFiber$demo={memoizedProps:{user:{id:uid}}};
const source=require('fs').readFileSync("plugin/index.tsx","utf8")+"\nexport {poll,Panel,Picker};export function demo(v:string){shareRoom=v;}";
const script=es.transformSync(source,{loader:"tsx",format:"cjs"}).code;
let cb,playing="",active=true,tracked="";
const s={capture:false,opening:false,room,online:true,streams:[],subscribe(f){cb=f;return ()=>{}}};
const fake={
 "@utils/types":{default:p=>p,__esModule:true},
 "@webpack/common":{UserStore:{getCurrentUser:()=>({id:"111111111111111111"}),getUser:()=>({globalName:"Ana",getAvatarURL:()=>"avatar.png"})},VoiceStateStore:{getVoiceStateForUser:()=>({channelId:room})},SelectedChannelStore:{getVoiceChannelId:()=>room,addChangeListener(){},removeChangeListener(){}}},
 "./links":{createLinks:()=>({watch:"https://vdo.ninja/?view="+"a".repeat(32)})},
 "./session":{session:s,follow(){},checkViewer(){},requestWatch(id){playing="https://vdo.ninja/?view="+id},update(){cb()},shutdown(){},announce:async key=>{tracked=key;s.live=!!key;cb()}},
 "./config":{native:{video:async u=>{playing=u},captureState:async()=>({open:active,active})}}
};
const mod={exports:{}};
vm.runInNewContext(script,{module:mod,exports:mod.exports,require:n=>fake[n]||{},document,setTimeout:()=>{},setInterval:()=>1,clearInterval:()=>{}});
(async()=>{

 const hooks=fake["@webpack/common"];
 let values=[],idx=0;
 hooks.React={createElement:(tag,props,...children)=>({tag,props,children}),useRef:()=>({current:0})};
 hooks.ChannelStore={getChannel:()=>({name:"Sala"})};
 hooks.useEffect=()=>{};
 hooks.useState=d=>{const i=idx++;return [i in values?values[i]:d,v=>values[i]=v]};
 const render=(fn,props)=>{idx=0;return JSON.stringify(fn(props))};
 const main=render(mod.exports.Panel,{});
 assert(main.includes("Escolher janela ou tela"));
 values[1]=room;
 const focused=render(mod.exports.Panel,{});
 assert(!focused.includes("Copiar convite")&&!focused.includes("Ao vivo"));
 const screen={id:"screen:1",name:"Tela"};
 values=[[screen],undefined,"",720,true];
 const list=render(mod.exports.Picker,{});
 assert(list.includes("Filtrar janelas")&&list.includes("Cancelar"));
 values[1]=screen;
 const confirm=render(mod.exports.Picker,{});
 assert(confirm.includes("Incluir áudio do sistema")&&confirm.includes("Transmitir e anunciar"));
 assert(!/Teste privado|Inclui sons|Ao iniciar|Filtrar janelas/.test(confirm));
 console.log("Picker OK");
 const p=mod.exports.default;p.start();
 assert(document.querySelector("#vdo-voice"));
 s.streams=[[id,"PC-test",uid]];cb();cb();
 assert.equal(document.querySelectorAll("#vdo-notices button").length,1);assert(document.body.textContent.includes("Ana está ao vivo"));
 assert(document.querySelector("#vdo-notices img"));
 document.querySelector(".vdo-live").click();assert.equal(playing,"https://vdo.ninja/?view="+id);
 s.streams=[];cb();assert.equal(document.querySelectorAll(".vdo-live,#vdo-notices button").length,0);
 s.opening=true;await mod.exports.poll();assert.equal(tracked,"");
 mod.exports.demo(room);await mod.exports.poll();assert.equal(tracked,"a".repeat(32));active=false;await mod.exports.poll();assert.equal(tracked,"");
 p.stop();assert(!document.querySelector("#vdo-voice"));console.log("UI fixtures + auto start/stop + private OK");
})();

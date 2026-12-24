const es=require("esbuild"),vm=require("node:vm"),assert=require("node:assert/strict");
const {EventEmitter}=require("node:events");
const script=es.buildSync({entryPoints:["plugin/native.ts"],bundle:true,platform:"node",format:"cjs",external:["electron","@main/csp"],write:false}).outputFiles[0].text;
const source={id:"screen:1:0",name:"Teste"};
let win,child,spawns=0;
class Window extends EventEmitter {
    constructor(){
        super(); win=this;
        this.webContents=Object.assign(new EventEmitter(),{
            mainFrame:{},getURL:()=>this.url,isDestroyed:()=>!!this.closed,
            getUserAgent:()=>"AltLive",setUserAgent(){},setWindowOpenHandler(){},
            executeJavaScript:async()=>true,
            session:{on(){},webRequest:{onHeadersReceived(){}},
                setPermissionRequestHandler(fn){this.permission=fn},
                setPermissionCheckHandler(){},setDisplayMediaRequestHandler(fn){this.capture=fn}}
        });
    }
    setTitle(){}
    async loadURL(url){this.url=url}
    isDestroyed(){return !!this.closed}
    destroy(){this.closed=true;this.emit("closed")}
}
const fake={
    electron:{BrowserWindow:Window,desktopCapturer:{getSources:async()=>[source]}},
    "@main/csp":{CspPolicies:{}},fs:{appendFileSync(){}},
    child_process:{spawn(file,args){
        spawns++;assert.equal(args[0],"screen");
        return child=Object.assign(new EventEmitter(),{stdout:new EventEmitter(),kill(){this.killed=true}});
    }}
};
const m={exports:{}};
vm.runInNewContext(script,{module:m,require:k=>fake[k]||require(k),__dirname,URL,setTimeout,clearTimeout,setImmediate,Buffer,process});
const api=m.exports,id="a".repeat(32);
const sender=Object.assign(new EventEmitter(),{mainFrame:{url:"https://discord.com/channels/@me"},isDestroyed:()=>false});
const event={sender,senderFrame:sender.mainFrame};
async function request(origin="https://vdo.ninja"){
    const wc=win.webContents;let answer;
    await wc.session.capture({securityOrigin:origin,frame:wc.mainFrame,videoRequested:true},v=>answer=v);
    return answer.video;
}
(async()=>{
    await assert.rejects(api.publish(event,id),/fonte/i);
    await assert.rejects(api.publish(event,"https://invalid.example",source));
    await assert.rejects(api.publish({...event,senderFrame:{url:"https://discord.com/"}},id,source),/Origem/);
    await api.publish(event,id,source);
    const wc=win.webContents;
    for(const kind of ["audio","video"])wc.session.permission(wc,"media",ok=>assert.equal(ok,false),{mediaTypes:[kind]});
    assert.equal(await request("https://invalid.example"),undefined);
    assert.equal(await request(),source);
    assert.equal(await request(),undefined);
    assert.equal(spawns,0);
    api.stopPublisher(event);
    await api.publish(event,id,{...source,audio:true,name:"Outra"});
    assert.equal(await request(),undefined);
    assert.equal(spawns,0);
    await new Promise(r=>setImmediate(r));
    await api.publish(event,id,{...source,audio:true});
    assert.equal(spawns,0);
    assert.equal(await request(),source);
    assert.equal(spawns,1);
    win.webContents.emit("ipc-message",{},"vdo-audio-attached");
    win.webContents.emit("ipc-message",{},"vdo-capturing");
    api.setAudio(event,false);
    assert(child.killed);
    api.setAudio(event,true);
    assert.equal(spawns,2);
    win.webContents.executeJavaScript=async()=>{assert.equal(await request(),source);assert.equal(await request(),undefined);return true};
    await api.changeSource(event,source.id,source.name);
    assert.equal(api.captureState(event).audio,"off");
    assert(child.killed);
    win.webContents.executeJavaScript=async()=>{assert.equal(await request(),undefined);return true};
    await assert.rejects(api.changeSource(event,source.id,"mudou"));
    assert.equal(api.captureState(event).active,false);
    await new Promise(r=>setImmediate(r));
    await api.publish(event,id,{...source,audio:true});
    await request();
    win.webContents.emit("ipc-message",{},"vdo-window-stop");
    assert(child.killed);
    await new Promise(r=>setImmediate(r));
    assert.equal(api.captureState(event).open,false);
    assert.equal(api.captureState(event).audio,"off");
    console.log("Capture consent, origin, single-use, audio opt-in and teardown OK");
})().catch(e=>{api.closeAll(event);console.error(e);process.exitCode=1});

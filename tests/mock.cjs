const assert=require("node:assert/strict"), vm=require("node:vm"), es=require("esbuild");
const script=es.buildSync({entryPoints:["plugin/session.ts"],bundle:true,external:["@webpack/common","@supabase/supabase-js","./config","@api/DataStore"],platform:"node",format:"cjs",write:false}).outputFiles[0].text;
let users=new Map(),allowed=new Set(),logins=0;
function sync(){for(const c of users.keys())c.sync()}
let count=0,played=[],denied=false;
function instance(code="valid",store=new Map()){
 const uid=String(++count).repeat(18);
 const common={UserStore:{getCurrentUser:()=>({id:uid})},SelectedChannelStore:{getVoiceChannelId:()=>module.exports.session.room},VoiceStateStore:{getVoiceStateForUser:id=>({channelId:denied&&uid.startsWith("1")&&id.startsWith("2")?"":module.exports.session.room})}};
 const module={exports:{}};
 const createClient=(url,key,{auth:{storage,storageKey:k}})=>({auth:{getSession:async()=>({data:{session:await storage.getItem(k)}}),signInAnonymously:async()=>{logins++;const session={user:{id:crypto.randomUUID()}};await storage.setItem(k,session);return {data:{session}}},stopAutoRefresh(){}},realtime:{setAuth:async()=>{},disconnect(){}},
 async rpc(name,{p_code,p_voice}){assert.equal(name,"vdo_enter");return {data:p_code==="valid"?"vdo4:group:"+p_voice:null}}, from(){return this},select(){return this},eq(field,val){if(field==="user_id")this.uid=val;return this},maybeSingle(){return {data:allowed.has(this.uid)}},
 channel(topic,opt){this.topic=topic;assert(opt.config.private);return this},
 on(_,__,fn){this.sync=fn;return this},subscribe(fn){this.event=fn;fn("SUBSCRIBED")},
 track:async function(data){assert(!JSON.stringify(data).includes("b".repeat(32)));users.set(this,data);sync();return "ok"},
 presenceState(){return {a:[...users.keys()].filter(c=>c.topic===this.topic).map(c=>users.get(c))}},
 removeChannel:async function(){users.delete(this);sync()}});
 vm.runInNewContext(script,{URL,crypto,module,TextEncoder,TextDecoder,atob,btoa,setTimeout,clearTimeout,require:id=>id==="@webpack/common"?common:id==="./config"?{native:{settings:()=>({url:"https://test.supabase.co",key:"sb_publishable_1234567890123456",code}),video(url){played.push(url);return Promise.resolve()},closeAll(){},closeViewers(){}}}:id==="@api/DataStore"?{get:k=>store.get(k),set:(k,v)=>store.set(k,v)}:{createClient}});
 return module.exports;
}
(async()=>{
const a=instance(),b=instance(),c=instance("wrong"),v="123456789012345678",w="999999999999999999",id="b".repeat(32);
const tick=()=>new Promise(resolve=>setImmediate(resolve));
a.follow(v);b.follow(v);c.follow(v);await tick();
assert.equal(users.size,2);assert.equal(c.session.online,false);
await a.announce(id);assert.equal(b.session.streams.length,1);assert.equal(b.session.streams[0][2],"111111111111111111");
const wait=ms=>new Promise(r=>setTimeout(r,ms));
denied=true;
b.requestWatch(b.session.streams[0][0]);
await wait(100);
assert([...users.values()].some(x=>x.ask));
assert(![...users.values()].some(x=>Object.keys(x.answers).length));
assert.equal(played.length,0);
denied=false;
b.requestWatch(b.session.streams[0][0]);
for(let i=0;i<100&&!played.length;i++)await wait(20);
assert.deepEqual(played,["https://vdo.ninja/?view="+id]);
console.log("Voice denial, encrypted approval and hidden URL OK");
b.follow(w);assert.equal(b.session.streams.length,0);await tick();
assert.equal(b.session.online,true);assert.equal(b.session.streams.length,0);
a.follow(w);await tick();assert.equal(a.session.live,false);assert.equal(b.session.streams.length,0);
await a.announce(id);assert.equal(b.session.streams.length,1);assert.equal(b.session.streams[0][2],"111111111111111111");
a.follow(v);a.follow(w);a.follow(v);await tick();assert.equal(a.session.room,v);assert.equal(b.session.streams.length,0);
a.follow("");b.follow("");await tick();assert.equal(users.size,0);assert.equal(logins,3);
console.log("Presence OK");
})();

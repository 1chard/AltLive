const {ipcRenderer,contextBridge}=require("electron");
if (process.isMainFrame && location.origin==="https://vdo.ninja") {
    let sink;
    ipcRenderer.on("vdo-pcm",(_,buf)=>{if(sink)sink(buf);});
    contextBridge.exposeInMainWorld("vdoWindowAudio",{
        height:Number(process.argv.find(x=>x.startsWith("--vdo-height="))?.split("=")[1])||0,
        audio:process.argv.includes("--vdo-window-audio"),
        active(){ipcRenderer.send("vdo-capturing");},
        listen(fn){ if(typeof fn==="function" && !sink) sink=fn; },
        stop(){sink=null;ipcRenderer.send("vdo-window-stop");}
    });
    contextBridge.executeInMainWorld({func:()=>{
        const devices=navigator.mediaDevices;
        const original=devices.getDisplayMedia.bind(devices);
        devices.getDisplayMedia=async options=>{
            const ctx=new AudioContext({sampleRate:48000});
            void ctx.resume();
            try {
                const stream=await original(options);
                const track=stream.getVideoTracks()[0];
                if(!track || track.readyState!=="live") throw Error("Janela indisponível");
                const height=window.vdoWindowAudio.height;
                if(height){
                    try {await track.applyConstraints({height:{max:height,ideal:height}});}
                    catch(error){stream.getTracks().forEach(t=>t.stop());throw error;}
                }
                if(!window.vdoWindowAudio.audio){
                    void ctx.close();
                    let done=false;
                    const finish=()=>{if(done)return;done=true;clearInterval(watch);window.vdoWindowAudio.stop();};
                    const watch=setInterval(()=>{if(track.readyState==="ended")finish();},400);
                    track.addEventListener("ended",finish,{once:true});
                    window.addEventListener("pagehide",finish,{once:true});
                    window.vdoWindowAudio.active();
                    return stream;
                }
                const dest=ctx.createMediaStreamDestination();
                const player=ctx.createScriptProcessor(1024,0,2);
                const len=32768, ring=new Float32Array(len);
                let read=0,write=0,playing=false,closed=false;
                window.vdoWindowAudio.listen(bytes=>{
                    const samples=new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2);
                    for(let i=0;i<samples.length;i++)ring[write++%len]=samples[i]/32768;
                    if(write-read>19200)read=write-7680;
                });
                player.onaudioprocess=e=>{
                    const l=e.outputBuffer.getChannelData(0),r=e.outputBuffer.getChannelData(1);
                    if(!playing && write-read>=5760)playing=true;
                    for(let i=0;i<l.length;i++){
                        if(write-read<2)playing=false;
                        l[i]=playing?ring[read++%len]:0;
                        r[i]=playing?ring[read++%len]:0;
                    }
                };
                player.connect(dest);
                const audio=dest.stream.getAudioTracks()[0];
                stream.addTrack(audio);
                const video=stream.getVideoTracks()[0];
                const stop=()=>{
                    if(closed)return;
                    closed=true;clearInterval(timer);player.disconnect();audio.stop();
                    window.vdoWindowAudio.stop();void ctx.close();
                };
                const timer=setInterval(()=>{if(video.readyState==="ended")stop();},500);
                video.addEventListener("ended",stop,{once:true});
                window.addEventListener("pagehide",stop,{once:true});
                window.vdoWindowAudio.active();
                console.info("VDO_AUDIO_ATTACHED");
                return stream;
            } catch(e) {window.vdoWindowAudio.stop();void ctx.close();throw e;}
        };
        console.info("VDO_AUDIO_READY");
    }});
}

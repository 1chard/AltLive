// Preload só da janela oculta do transmissor: limita a resolução, mistura o áudio, troca a janela mostrada e avisa o plugin.
const { ipcRenderer, contextBridge, webFrame } = require("electron");
if (process.isMainFrame && location.origin === "https://vdo.ninja") {
    let sink;
    ipcRenderer.on("vdo-pcm", (_, buf) => { if (sink) sink(buf); });
    contextBridge.exposeInMainWorld("vdoWindowAudio", {
        height: Number(process.argv.find(x => x.startsWith("--vdo-height="))?.split("=")[1]) || 0,
        active() { ipcRenderer.send("vdo-capturing"); },
        attached() { ipcRenderer.send("vdo-audio-attached"); },
        audioFailed() { ipcRenderer.send("vdo-audio-failed"); },
        viewers(count) { ipcRenderer.send("vdo-viewers", Number(count) || 0); },
        encoder(event) { ipcRenderer.send("vdo-encoder", String(event)); },
        listen(fn) { if (typeof fn === "function" && !sink) sink = fn; },
        stop() { sink = null; ipcRenderer.send("vdo-window-stop"); }
    });
    const install = () => {
        const bridge = window.vdoWindowAudio;
        const devices = navigator.mediaDevices;
        const original = devices.getDisplayMedia.bind(devices);
        let capturing = false;
        /** Vídeo no ar e a troca de janela, definida quando a captura começa. */
        let current, change;
        /** Vídeos já entregues ao site. Depois de uma troca, todos valem pelo atual. */
        const ours = new WeakSet();
        const senders = new Set(), peers = new Set();
        const latest = track => track && ours.has(track) ? current : track;

        // Um espectador novo pode receber do site a janela antiga. Aqui ela vira a atual.
        const { addTrack, addTransceiver } = RTCPeerConnection.prototype;
        const { replaceTrack } = RTCRtpSender.prototype;
        function count() {
            bridge.viewers([...peers].filter(pc => pc.connectionState === "connected").length);
            shareWork();
        }

        /* --- Cada pessoa recebe um vídeo codificado só para ela. Para uma, o processador dá conta. Para mais, a placa de vídeo entrega mais quadros e pesa menos. --- */
        const CARD_FROM = 2, CARD_TRIES = 3, CARD_TRIAL = 2500, CARD = "video/H265", PROCESSOR = "video/VP8";
        /** Quantas vezes já se tentou a placa em cada conexão. */
        const tries = new WeakMap();
        function shareWork() {
            const live = [...senders].filter(s => s.transport?.state === "connected");
            if (live.length >= CARD_FROM) for (const s of live) if ((tries.get(s) ?? 0) < CARD_TRIES) void useCard(s);
        }
        /** O formato precisa ser pedido pelo nome também na volta: sem nome, o motor fica no que está. */
        async function setCodec(sender, name) {
            const options = sender.getParameters(), codec = options.codecs?.find(c => c.mimeType === name), kbps = Number(new URLSearchParams(location.search).get("outboundvideobitrate"));
            if (!codec || !options.encodings?.[0]) throw Error("Formato indisponível");
            options.encodings[0].codec = codec;
            // Ao trocar, o limite de taxa voltaria ao padrão, bem mais baixo.
            if (kbps) options.encodings[0].maxBitrate = kbps * 1000;
            await sender.setParameters(options);
        }
        async function progress(sender) {
            const all = [...(await sender.getStats()).values()], out = all.find(x => x.type === "outbound-rtp"), source = all.find(x => x.type === "media-source");
            return { sent: out?.framesEncoded ?? 0, seen: source?.frames ?? 0, lost: (out?.pliCount ?? 0) + (out?.firCount ?? 0) };
        }
        async function useCard(sender) {
            const attempt = (tries.get(sender) ?? 0) + 1;
            tries.set(sender, CARD_TRIES);
            try {
                // O motor só oferece este formato quando a placa sabe fazer. Quem assiste e não consegue ler continua no de sempre.
                const offered = RTCRtpSender.getCapabilities("video")?.codecs, agreed = sender.getParameters().codecs;
                if (![offered, agreed].every(list => list?.some(c => c.mimeType === CARD))) return;
                await setCodec(sender, CARD);
            } catch {
                // O site também mexe nestes ajustes, e os dois pedidos podem se cruzar.
                tries.set(sender, attempt);
                return;
            }
            // Duas conferidas: a placa precisa entregar ao menos um quarto dos quadros da tela, e eles precisam chegar inteiros.
            for (let check = 0; check < 2; check++) {
                const before = await progress(sender).catch(() => undefined);
                await new Promise(resolve => setTimeout(resolve, CARD_TRIAL));
                const now = await progress(sender).catch(() => undefined);
                if (!before || !now || sender.transport?.state !== "connected") return;
                if (now.seen - before.seen < 5 || (now.sent - before.sent) * 4 > now.seen - before.seen && now.lost - before.lost < 5) continue;
                bridge.encoder("card failed");
                return void setCodec(sender, PROCESSOR).catch(() => { });
            }
            bridge.encoder("card");
        }
        function follow(pc, track, sender) {
            if (!track || !ours.has(track)) return;
            senders.add(sender);
            if (peers.has(pc)) return;
            peers.add(pc);
            pc.addEventListener("connectionstatechange", () => {
                if (pc.connectionState === "closed") peers.delete(pc);
                count();
            });
        }
        RTCPeerConnection.prototype.addTrack = function (track, ...streams) {
            const sender = addTrack.call(this, latest(track), ...streams);
            follow(this, track, sender);
            return sender;
        };
        RTCPeerConnection.prototype.addTransceiver = function (kind, ...rest) {
            const transceiver = addTransceiver.call(this, typeof kind === "string" ? kind : latest(kind), ...rest);
            if (typeof kind !== "string") follow(this, kind, transceiver.sender);
            return transceiver;
        };
        RTCRtpSender.prototype.replaceTrack = function (track) {
            if (track && ours.has(track)) senders.add(this);
            return replaceTrack.call(this, latest(track));
        };
        // Fechar a conexão por código não gera evento.
        setInterval(() => {
            for (const pc of peers) if (pc.connectionState === "closed") peers.delete(pc);
            count();
        }, 3000);
        Object.defineProperty(window, "vdoChangeSource", { value: () => change ? change() : Promise.reject(Error("Sem captura")) });

        // Junta os blocos PCM recebidos numa trilha de áudio. Devolve como desligar.
        function addAudio(stream) {
            const ctx = new AudioContext({ sampleRate: 48000 });
            void ctx.resume();
            const dest = ctx.createMediaStreamDestination();
            const player = ctx.createScriptProcessor(1024, 0, 2);
            const len = 32768, ring = new Float32Array(len);
            let read = 0, write = 0, playing = false;
            bridge.listen(bytes => {
                const samples = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
                for (let i = 0; i < samples.length; i++) ring[write++ % len] = samples[i] / 32768;
                if (write - read > 19200) read = write - 7680; // atraso máximo de 200 ms
            });
            player.onaudioprocess = e => {
                const l = e.outputBuffer.getChannelData(0), r = e.outputBuffer.getChannelData(1);
                if (!playing && write - read >= 5760) playing = true;
                for (let i = 0; i < l.length; i++) {
                    if (write - read < 2) playing = false;
                    l[i] = playing ? ring[read++ % len] : 0;
                    r[i] = playing ? ring[read++ % len] : 0;
                }
            };
            player.connect(dest);
            const track = dest.stream.getAudioTracks()[0];
            stream.addTrack(track);
            return () => { player.disconnect(); track.stop(); void ctx.close(); };
        }

        devices.getDisplayMedia = async options => {
            // Uma segunda tentativa pelos controles do site não pode derrubar a captura em andamento.
            if (capturing) throw new DOMException("Já existe uma captura ativa", "NotAllowedError");
            capturing = true;
            let track;
            async function capture() {
                const stream = await original(options);
                const video = stream.getVideoTracks()[0];
                if (!video || video.readyState !== "live") throw Error("Janela indisponível");
                if (bridge.height) {
                    try { await video.applyConstraints({ height: { max: bridge.height, ideal: bridge.height } }); }
                    catch (e) { console.warn("Resolução original mantida", e.name); }
                }
                return [stream, video];
            }
            try {
                const [stream, video] = await capture();
                current = track = video;
                ours.add(video);
                // A trilha de som existe sempre, muda no começo: assim o som pode ser ligado no meio da transmissão.
                // Sem dispositivo de som o vídeo segue mudo.
                let removeAudio;
                try { removeAudio = addAudio(stream); bridge.attached(); }
                catch { bridge.audioFailed(); }
                let done = false;
                const finish = () => {
                    if (done) return;
                    done = true;
                    change = undefined;
                    clearInterval(timer);
                    removeAudio?.();
                    bridge.stop();
                };
                const timer = setInterval(() => { if (track.readyState === "ended") finish(); }, 400);
                const ended = e => { if (e.target === track) finish(); };
                track.addEventListener("ended", ended, { once: true });
                change = async () => {
                    // A janela antiga só sai do ar quando a nova já está pronta.
                    const [, next] = await capture();
                    // Uma janela que acabou de fechar ainda é entregue, e a captura dela morre logo depois.
                    await new Promise(resolve => setTimeout(resolve, 150));
                    if (next.readyState !== "live") throw Error("Janela indisponível");
                    if (done) { next.stop(); throw Error("A transmissão terminou"); }
                    const old = track;
                    ours.add(next);
                    current = track = next;
                    next.addEventListener("ended", ended, { once: true });
                    await Promise.all([...senders].map(s => replaceTrack.call(s, next).catch(() => senders.delete(s))));
                    // O site guarda a captura em lugares próprios. Sem eles, os espectadores já foram trocados acima.
                    const site = typeof session === "object" ? session : undefined;
                    for (const s of new Set([stream, site?.streamSrc, site?.videoElement?.srcObject])) {
                        if (!s?.getTracks?.().includes(old)) continue;
                        s.removeTrack(old);
                        s.addTrack(next);
                    }
                    old.stop();
                };
                window.addEventListener("pagehide", finish, { once: true });
                bridge.active();
                return stream;
            } catch (e) {
                track?.stop();
                bridge.stop();
                throw e;
            }
        };
    };
    // executeInMainWorld existe a partir do Electron 35.
    if (contextBridge.executeInMainWorld) contextBridge.executeInMainWorld({ func: install });
    else void webFrame.executeJavaScript("(" + install + ")()");
}

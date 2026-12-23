// Roda dentro do quadro do vdo.ninja que fica na página do Discord: conta o que está acontecendo e obedece aos botões.
(() => {
    const page = location.ancestorOrigins[0] ?? "";
    if (window.vdoCinema || !/^https:\/\/(?:ptb\.|canary\.)?discord\.com$/.test(page)) return;

    /** Tempos, em ms: até desistir de abrir, até avisar que a imagem parou e até dar a transmissão por encerrada. */
    const GIVE_UP = 15_000, STALLED = 1000, ENDED = 15_000;
    const start = Date.now();
    let volume = 0, lastPlay = 0, frames = 0, countedAt = 0, fps = 0, last = "";

    // O fundo do site é azulado, e o do Discord, preto.
    const black = new CSSStyleSheet();
    black.replaceSync("html, body, #main, #gridlayout { background: #000 !important; }");
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, black];

    const media = () => [...document.querySelectorAll("video,audio")];
    const live = v => v.videoWidth && v.srcObject?.getVideoTracks?.().some(t => t.readyState === "live" && !t.muted);
    const applyVolume = () => { for (const m of media()) if (m.volume !== volume) m.volume = volume; };

    function kind(playing, now) {
        if (playing) lastPlay = now;
        if (!lastPlay) return now - start < GIVE_UP ? "opening" : "failed";
        const still = now - lastPlay;
        return still <= STALLED ? "playing" : still < ENDED ? "stalled" : "ended";
    }
    function tick() {
        const now = Date.now(), video = media().find(live);
        applyVolume();
        if (video && now - countedAt >= 1000) {
            const total = video.getVideoPlaybackQuality().totalVideoFrames;
            // A primeira contagem não tem com o que comparar. Vídeo novo recomeça do zero.
            fps = countedAt && total >= frames ? Math.round((total - frames) * 1000 / (now - countedAt)) : 0;
            frames = total;
            countedAt = now;
        }
        const state = { kind: kind(!!video, now), height: video?.videoHeight ?? 0, fps, pip: !!document.pictureInPictureElement };
        const text = JSON.stringify(state);
        if (text === last) return;
        last = text;
        parent.postMessage({ vdoCinema: state }, page);
    }

    window.vdoCinema = {
        async pip(on) {
            if (!on) {
                if (document.pictureInPictureElement) await document.exitPictureInPicture();
                return true;
            }
            const video = media().find(live);
            if (video) await video.requestPictureInPicture();
            return !!video;
        }
    };
    addEventListener("message", event => {
        if (event.source !== parent || event.origin !== page) return;
        const next = event.data?.vdoVolume;
        if (typeof next !== "number") return;
        // Sem isto o site ainda leria a mensagem como um comando dele.
        event.stopImmediatePropagation();
        volume = Math.min(1, Math.max(0, next));
        applyVolume();
    }, true);
    document.addEventListener("enterpictureinpicture", tick, true);
    document.addEventListener("leavepictureinpicture", event => {
        tick();
        // Fechar a janelinha pausa o vídeo, e uma transmissão ao vivo pausada ficaria congelada.
        setTimeout(() => { if (event.target.paused) event.target.play().catch(() => { }); }, 100);
    }, true);
    // O site pede confirmação para sair, o que impediria o Discord de recarregar e de fechar.
    addEventListener("beforeunload", event => event.stopImmediatePropagation(), true);
    setInterval(tick, 250);
    tick();
})();

// Preload só da janela destacada: diz o que está acontecendo e põe os botões ao alcance do mouse.
const { ipcRenderer } = require("electron");
if (process.isMainFrame && location.origin === "https://vdo.ninja") {
    const argument = name => process.argv.find(x => x.startsWith(name + "="))?.slice(name.length + 1) ?? "";
    const who = decodeURIComponent(argument("--vdo-name"));
    const own = argument("--vdo-own") === "1";
    let volume = Number(argument("--vdo-volume") || 100), muted = argument("--vdo-muted") === "1", onTop = argument("--vdo-top") === "1";

    /** Tempos, em ms: até desistir de abrir, até avisar que a imagem parou e até dar a transmissão por encerrada. */
    const GIVE_UP = 15_000, STALLED = 1000, ENDED = 15_000, HIDE_BAR = 2500;
    const TEXTS = {
        opening: [own ? "Abrindo a sua transmissão…" : who ? "Abrindo a transmissão de " + who + "…" : "Abrindo a transmissão…", ""],
        failed: ["Não deu para abrir a transmissão", "Ela pode ter acabado, ou a internet de um dos lados não deixou conectar."],
        stalled: ["A imagem parou. Reconectando…", ""],
        ended: ["A transmissão acabou ou a conexão caiu", who ? "Se " + who + " ainda estiver ao vivo, tente de novo." : "Se ela ainda estiver no ar, tente de novo."]
    };
    const CSS = `
        :host { all: initial; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none; }
        * { box-sizing: border-box; font-family: "gg sans", "Segoe UI", system-ui, sans-serif; }
        .tela { position: fixed; inset: 0; pointer-events: none; color: #fff; font-size: 14px; }
        .aviso { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 10px; padding: 24px; text-align: center; background: #101117; pointer-events: auto; }
        .aviso[data-kind="stalled"] { background: rgb(16 17 23 / 72%); }
        .aviso b { font-size: 18px; font-weight: 600; }
        .aviso span { max-width: 420px; color: #b5bac1; line-height: 1.45; }
        .roda { width: 34px; height: 34px; margin-bottom: 6px; border: 3px solid rgb(255 255 255 / 18%); border-top-color: #fff; border-radius: 50%; animation: gira .9s linear infinite; }
        .botoes { display: flex; gap: 10px; margin-top: 10px; }
        button { height: 36px; padding: 0 16px; border: 0; border-radius: 8px; background: rgb(255 255 255 / 14%); color: #fff; font-size: 14px; font-weight: 500; cursor: pointer; }
        button:hover { background: rgb(255 255 255 / 24%); }
        button.principal { background: #5865f2; }
        button.principal:hover { background: #4752c4; }
        button:focus-visible, input:focus-visible { outline: 2px solid #00b0f4; outline-offset: 2px; }
        .barra { position: absolute; inset: auto 0 0; display: flex; align-items: center; gap: 10px; padding: 34px 14px 12px; background: linear-gradient(transparent, rgb(0 0 0 / 72%)); opacity: 0; transition: opacity .15s; }
        .barra[data-on="true"] { opacity: 1; pointer-events: auto; }
        .selo { flex: none; padding: 0 7px; border-radius: 6px; background: #d22d39; font-size: 11px; font-weight: 700; line-height: 20px; }
        .nome { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
        .icone { flex: none; display: grid; place-items: center; width: 36px; padding: 0; background: none; }
        .icone[aria-pressed="true"] { background: rgb(255 255 255 / 26%); }
        input { width: 110px; height: 20px; margin: 0; accent-color: #fff; cursor: pointer; }
        [hidden] { display: none !important; }
        @keyframes gira { to { transform: rotate(1turn); } }
        @media (max-width: 520px) { input { width: 60px; } .selo { display: none; } .barra { gap: 4px; } }`;
    const PATHS = {
        sound: "M11 5 6.5 9H3v6h3.5L11 19zM15.5 9a4.5 4.5 0 0 1 0 6M18.5 6a9 9 0 0 1 0 12",
        muted: "M11 5 6.5 9H3v6h3.5L11 19zM16 9.5l5 5M21 9.5l-5 5",
        full: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
        pin: "M9 3.5h6l-.8 7 3.3 3.5h-11l3.3-3.5zM12 14v7",
        back: "M13 4h5a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-5M10 10 3.5 3.5M10 5v5H5"
    };

    const make = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text) node.textContent = text;
        return node;
    };
    function icon(name) {
        const ns = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(ns, "svg"), path = document.createElementNS(ns, "path");
        for (const [k, v] of Object.entries({ width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" })) svg.setAttribute(k, v);
        path.setAttribute("d", PATHS[name]);
        svg.append(path);
        return svg;
    }
    function button(label, className, onClick) {
        const node = make("button", className, className === "icone" ? "" : label);
        node.type = "button";
        node.title = label;
        node.setAttribute("aria-label", label);
        node.addEventListener("click", onClick);
        return node;
    }

    const host = make("vdo-tela");
    const root = host.attachShadow({ mode: "closed" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    root.adoptedStyleSheets = [sheet];
    const screen = make("div", "tela");
    const notice = make("div", "aviso"), wheel = make("div", "roda"), heading = make("b"), detail = make("span"), actions = make("div", "botoes");
    notice.setAttribute("role", "status");
    actions.append(button("Tentar de novo", "principal", () => location.reload()), button("Fechar", "", () => ipcRenderer.send("vdo-close")));
    notice.append(wheel, heading, detail, actions);
    const bar = make("div", "barra");
    const speaker = button("Ligar ou desligar o som (M)", "icone", () => { setSound(volume || 100, !muted && volume > 0); });
    const slider = make("input");
    Object.assign(slider, { type: "range", min: "0", max: "100", step: "5", title: "Volume (setas para cima e para baixo)" });
    slider.setAttribute("aria-label", "Volume");
    slider.addEventListener("input", () => setSound(Number(slider.value), false));
    const full = button("Tela cheia (F11 ou dois cliques)", "icone", () => ipcRenderer.send("vdo-fullscreen"));
    full.append(icon("full"));
    const pin = button("Manter no topo", "icone", () => { onTop = !onTop; ipcRenderer.send("vdo-top", onTop); drawPin(); });
    pin.append(icon("pin"));
    const drawPin = () => pin.setAttribute("aria-pressed", String(onTop));
    const back = button("Voltar para o Discord", "icone", () => ipcRenderer.send("vdo-back"));
    back.append(icon("back"));
    bar.append(make("span", "selo", "AO VIVO"), make("span", "nome", own ? "Sua transmissão, como os outros veem" : who), speaker, slider, pin, back, full);
    screen.append(notice, bar);
    root.append(screen);

    /* ---------- som ---------- */
    const media = () => [...document.querySelectorAll("video,audio")];
    function applyVolume() {
        for (const m of media()) if (m.volume !== volume / 100) m.volume = volume / 100;
    }
    function setSound(next, silent) {
        volume = Math.min(100, Math.max(0, next));
        muted = silent;
        applyVolume();
        ipcRenderer.send("vdo-sound", volume, muted);
        drawSound();
        showBar();
    }
    function drawSound() {
        const off = muted || !volume;
        speaker.replaceChildren(icon(off ? "muted" : "sound"));
        slider.value = String(muted ? 0 : volume);
    }

    /* ---------- barra ---------- */
    let hideTimer;
    function showBar() {
        bar.dataset.on = "true";
        document.documentElement.style.cursor = "";
        clearTimeout(hideTimer);
        hideTimer = setTimeout(() => {
            if (bar.matches(":hover")) return showBar();
            bar.dataset.on = "false";
            // Em tela cheia, a seta parada em cima do vídeo atrapalha.
            document.documentElement.style.cursor = "none";
        }, HIDE_BAR);
    }

    /* ---------- estado ---------- */
    let start = Date.now(), lastPlay = 0, kind = "";
    const playing = () => media().some(v => v.videoWidth && v.srcObject?.getVideoTracks?.().some(t => t.readyState === "live" && !t.muted));
    function show(next) {
        if (next === kind) return;
        kind = next;
        notice.hidden = !next;
        if (!next) return;
        notice.dataset.kind = next;
        [heading.textContent, detail.textContent] = TEXTS[next];
        detail.hidden = !detail.textContent;
        wheel.hidden = actions.hidden = false;
        if (next === "failed" || next === "ended") wheel.hidden = true;
        else actions.hidden = true;
    }
    function tick() {
        const now = Date.now();
        // O site pode refazer a página inteira por dentro.
        if (!host.isConnected && document.documentElement) document.documentElement.append(host);
        applyVolume();
        if (playing()) {
            if (!lastPlay) {
                // O vídeo de dentro do Discord sai agora. O som passa de um para o outro sem tocar em dobro.
                ipcRenderer.send("vdo-playing");
                ipcRenderer.send("vdo-sound", volume, muted);
            }
            lastPlay = now;
            return show("");
        }
        if (!lastPlay) return show(now - start < GIVE_UP ? "opening" : "failed");
        if (now - lastPlay > STALLED) show(now - lastPlay < ENDED ? "stalled" : "ended");
    }

    drawSound();
    drawPin();
    show("opening");
    const timer = setInterval(tick, 250);
    if (document.documentElement) tick();
    else new MutationObserver((_, observer) => {
        if (!document.documentElement) return;
        observer.disconnect();
        tick();
    }).observe(document, { childList: true });
    addEventListener("pagehide", () => clearInterval(timer), { once: true });
    addEventListener("mousemove", showBar, true);
    addEventListener("dblclick", e => {
        if (!e.composedPath().includes(bar)) ipcRenderer.send("vdo-fullscreen");
    }, true);
    addEventListener("keydown", e => {
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        const step = e.key === "ArrowUp" ? 10 : e.key === "ArrowDown" ? -10 : 0;
        if (!step && (e.key.toLowerCase() !== "m" || e.repeat)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (step) setSound(volume + step, false);
        else setSound(volume || 100, !muted && volume > 0);
    }, true);
}

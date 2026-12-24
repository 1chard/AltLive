// O painel: escolher o que mostrar, controlar a transmissão e ver quem está ao vivo.
import type { ReactNode, WheelEvent } from "react";
import {useEffect,useLayoutEffect,useRef,useState} from "@webpack/common";

import { watch } from "./assistir";
import { capture, change, link, person, soundOn, type Source, start, stop, toggleAnnounce, toggleProfile, toggleSound, watcherNames } from "./capture";
import { chatSupported, choose, HEIGHTS, native, settings, VERSION } from "./config";
import { Glyph, type GlyphName } from "./icons";
import { update, profiles, liveNow, reconnect, session, subscribe } from "./session";
import { Button, cl, copy, Modal, openModal, Switch } from "./ui";

const isScreen = (id: string) => id.startsWith("screen:");
const quality = (height: number) => !height ? "Automática" : height === 2160 ? "4K" : height + "p";
export const audienceSize = () => !capture.viewers ? "ninguém assistindo ainda" : capture.viewers === 1 ? "1 pessoa assistindo" : capture.viewers + " pessoas assistindo";

export function useLive() {
    const [, refresh] = useState(0);
    useEffect(() => subscribe(() => refresh(n => n + 1)), []);
}

function Elapsed({ since }: { since: number; }) {
    const [, tick] = useState(0);
    useEffect(() => {
        const timer = setInterval(() => tick(n => n + 1), 1000);
        return () => clearInterval(timer);
    }, []);
    const s = Math.max(0, Math.floor((Date.now() - since) / 1000));
    const pad = (n: number) => String(n).padStart(2, "0");
    return <>{s >= 3600 ? Math.floor(s / 3600) + ":" + pad(Math.floor(s / 60) % 60) : Math.floor(s / 60)}:{pad(s % 60)}</>;
}

/* ---------- escolher: um clique na imagem transmite ---------- */
/** Com muitas janelas os nomes ficam curtos, e a busca passa a ajudar. */

/** Quantos espaços vazios aparecem enquanto a lista carrega. */
const SKELETON = 10;
/** Espaço entre imagens, altura do nome e a menor largura em que ainda dá para reconhecer a janela. */
const GAP = 10, NAME = 26, SMALLEST = 96;
const SCROLLBAR = 12;

/** Escolhe o maior tamanho de imagem em que todas aparecem de uma vez. Só rola se nem no menor tamanho couber. */
function fitGrid(grid: HTMLElement, total: number) {
    const { style, scrollLeft } = grid;
    const dialog = grid.closest<HTMLElement>('[role="dialog"]');
    const tooTall = (n: HTMLElement) => n.scrollHeight > n.clientHeight + 1;
    // Quem já sobra com a lista vazia não serve de medida.
    style.height = "0";
    const boxes: HTMLElement[] = [];
    for (let n = grid.parentElement; n; n = n === dialog ? null : n.parentElement) if (!tooTall(n)) boxes.push(n);
    const width = grid.clientWidth - 8;
    const size = (columns: number) => (width - (columns - 1) * GAP) / columns;
    const fits = (rows: number, column: number, extra = 0) => {
        style.height = Math.ceil(rows * (column * 9 / 16 + NAME) + (rows - 1) * GAP + 8) + extra + "px";
        return !boxes.some(tooTall) && !(dialog && dialog.offsetHeight > innerHeight);
    };

    const most = Math.max(1, Math.floor((width + GAP) / (SMALLEST + GAP)));
    for (let columns = Math.min(most, Math.max(3, Math.min(5, total))); columns <= most; columns++) {
        if (!fits(Math.ceil(total / columns), size(columns))) continue;
        style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
        return;
    }
    // Janela pequena demais para tantas imagens: a lista anda para o lado.
    let rows = Math.ceil(total / most);
    while (!fits(rows, SMALLEST, SCROLLBAR) && rows > 1) rows--;
    style.gridTemplateColumns = `repeat(${Math.ceil(total / rows)}, ${SMALLEST}px)`;
    grid.scrollLeft = scrollLeft;
}
/** Nesse caso, a roda do mouse move a lista. */
function scrollSideways(e: WheelEvent<HTMLElement>) {
    if (!e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY;
}

/** Quem dá dois cliques por hábito não pode acertar, com o segundo, o que apareceu no lugar da lista. */
function swallowSecondClick() {
    const events = ["mousedown", "mouseup", "click", "dblclick"] as const;
    const swallow = (e: MouseEvent) => {
        if (e.detail < 2) return;
        e.preventDefault();
        e.stopPropagation();
    };
    events.forEach(name => addEventListener(name, swallow, true));
    setTimeout(() => events.forEach(name => removeEventListener(name, swallow, true)), 700);
}

/** Telas primeiro, depois a última janela transmitida, depois as outras. */
const rank = (id: string) => isScreen(id) ? 0 : id === capture.lastSource ? 1 : 2;


/** changing: já existe uma transmissão, e o clique troca o que ela mostra. */
function Picker({ changing, done }: { changing: boolean; done: () => void; }) {
    const [items, setItems] = useState<Source[]>([]);
    const [filter, setFilter] = useState("");
    const [sound, setSound] = useState(false);
    const [announced, setAnnounced] = useState(true);
    const [onProfile, setOnProfile] = useState(false);
    const [chat,setChat]=useState(false);
    const [selected,select]=useState<Source>();
    const [height, setHeight] = useState(settings.resolucao);
    const [more, setMore] = useState(false);
    const [loaded, setLoaded] = useState(false);
    const [problem, setProblem] = useState("");
    /** A lista na tela e quando ela mudou de lugar pela última vez. */
    const list = useRef(items);
    const movedAt = useRef(0);

    useEffect(() => {
        let closed = false, busy = false;
        let retry: ReturnType<typeof setTimeout> | undefined;
        const show = (next: Source[]) => {
            setItems(list.current = next);
        };
        async function load() {
            if (busy) return;
            busy = true;
            try {
                const found = (await native.sources()).filter(s => !changing || s.id !== capture.source?.id);
                if (closed) return;
                // Quem já está na tela fica no mesmo lugar. A última janela transmitida vem antes das outras.
                const old = new Map(list.current.map((s, i) => [s.id, { place: i, name:s.originalName, preview: s.preview }]));
                const place = (id: string) => old.get(id)?.place ?? 1e4 * (1 + rank(id));
                // O número da tela vem do identificador, para não trocar entre uma leitura e outra.
                const screens = found.map(s => s.id).filter(isScreen).sort();
                const next = found.map(s => ({
                    ...s,
                    name: !isScreen(s.id) ? s.name : screens.length > 1 ? "Tela inteira " + (screens.indexOf(s.id) + 1) : "Tela inteira",
                    preview: old.get(s.id)?.name===s.originalName ? old.get(s.id)!.preview : ""
                })).sort((a, b) => place(a.id) - place(b.id) || (isScreen(a.id) && isScreen(b.id) ? screens.indexOf(a.id) - screens.indexOf(b.id) : 0));
                if (next.length !== old.size || next.some(s => !old.has(s.id))) movedAt.current = Date.now();
                show(next);
                setProblem("");
                const previews = new Map<string, string>((await native.thumbnails().catch(() => [])).map(p => [p.id+"|"+p.name, p.preview] as const));
                if (!closed) show(next.map(s => ({ ...s, preview: previews.get(s.id+"|"+s.originalName) || s.preview })));
            } catch {
                if (closed) return;
                setProblem("Não foi possível listar as janelas. Tentando de novo…");
                retry = setTimeout(load, 3000);
            } finally {
                busy = false;
                if (!closed) setLoaded(true);
            }
        }
        void load();
        // Quem sai para abrir uma janela encontra a lista atualizada quando volta. Atualizar sempre pesaria no Discord.
        const refresh = () => {if(grid.current)void load();};
        addEventListener("focus", refresh);
        const timer=setInterval(()=>{if(document.hasFocus() && grid.current)refresh();},5000);
        return () => {
            closed = true; clearInterval(timer);
            clearTimeout(retry);
            removeEventListener("focus", refresh);
        };
    }, []);

    const grid = useRef<HTMLDivElement>(null);
    // Segue o total, não a busca: filtrar não muda o tamanho das imagens nem a altura do painel.
    const fit = useRef(() => { });
    fit.current = () => { if (grid.current) fitGrid(grid.current, items.length || SKELETON); };
    // A cada desenho, porque um aviso no topo do painel também muda o espaço.
    useLayoutEffect(() => fit.current());
    useEffect(() => {
        let last = 0;
        const observer = new ResizeObserver(([{ contentRect: { width } }]) => {
            if (width !== last) fit.current();
            last = width;
        });
        if(grid.current?.parentElement)observer.observe(grid.current.parentElement);
        const refit = () => fit.current();
        addEventListener("resize", refit);
        return () => {
            observer.disconnect();
            removeEventListener("resize", refit);
        };
    }, []);

    const searchable = items.length>0 || !!filter;
    const tip = changing ? "Quem está assistindo continua conectado."
        : !session.room ? "Fora de chamada, só assiste quem receber o link."
        : searchable ? "" : "Não achou a janela? Minimizadas não aparecem.";
    const words = searchable ? filter.trim().toLowerCase() : "";
    const shown = items.filter(i => i.name.toLowerCase().includes(words));

    function go(source: Source) {
        // A lista acabou de mudar de lugar: o clique pode ter sido para outra janela.
        if (Date.now() - movedAt.current < 350) return;
        swallowSecondClick();
        select(source);
    }
    function confirm(source:Source){
        if (changing) void change(source);
        else void start(source, { audio:sound, height, chat:chat && announced && !!session.room, announceIn: announced ? session.room : "", onProfile: announced && onProfile && profiles.ready });
        done();
    }

    if(selected)return <section className={cl("card")}>
        <div className={cl("stage")}>
            {selected.preview && <div className={cl("stage-thumb")}><img alt="" src={selected.preview}/></div>}
            <div className={cl("stage-info")}>
                <b>{selected.name}</b>
                <span>{changing?"O link continua o mesmo. A troca desliga o som.":sound?isScreen(selected.id)?"Inclui o som do sistema, exceto este Discord.":"Inclui o som do aplicativo e de outras abas.":"Somente vídeo"}</span>
                {!changing && <small>{announced && session.room?"Anúncio na chamada. "+(chat?"Envia aviso pelo seu usuário, sem o link.":"Sem mensagem no chat."):"Sem anúncio."}</small>}
                <div className={cl("stage-buttons")}>
                    <Button onClick={()=>confirm(selected)}>{changing?"Confirmar troca":"Transmitir"}</Button>
                    <Button kind="secondary" onClick={()=>select(undefined)}>Voltar</Button>
                </div>
            </div>
        </div>
        <small className={cl("hint")}>Quem receber o link pode assistir. A presença na chamada não comprova identidade.</small>
    </section>;
    return <>
        <div ref={grid} className={cl("grid")} aria-busy={!loaded} onWheel={scrollSideways}>
            {shown.map(i => <button key={i.id} type="button" className={cl("source")} title={i.name} aria-label={(changing ? "Trocar para " : "Selecionar ") + i.name} onClick={() => go(i)}>
                <span className={cl("thumb")}>
                    {i.preview ? <img alt="" src={i.preview} />
                        : i.icon ? <img className={cl("thumb-icon")} alt="" src={i.icon} />
                        : <Glyph name="screen" size={28} />}
                    <span className={cl("do")}><b>{changing ? "Trocar" : "Selecionar"}</b></span>
                </span>
                <span className={cl("source-name")}>{i.icon ? <img alt="" src={i.icon} /> : <Glyph name="screen" size={16} />}<span>{i.name}</span></span>
            </button>)}
            {!loaded && !items.length && Array.from({ length: SKELETON }, (_, i) => <span key={i} className={cl("source")} aria-hidden="true"><span className={cl("thumb", "wait")} /></span>)}
            {loaded && !shown.length && <p className={cl("empty")}>{problem || (words ? "Nada com esse nome. Janelas minimizadas não aparecem." : "Nenhuma janela aberta.")}</p>}
        </div>

        <div className={cl("options")}>
            {changing ? <Button kind="secondary" onClick={done}>Cancelar</Button> : <>
                <Toggle icon={sound ? "sound" : "muted"} label="Som" checked={sound} onChange={setSound}
                    title="Janela: o som daquele programa. Tela inteira: o som do PC, menos o deste Discord." />
                {session.room && <AnnounceToggle checked={announced} onChange={on => { setAnnounced(on); if(!on){setChat(false);setOnProfile(false);} }} />}
                {chatSupported && session.room && announced && <Toggle icon="bell" label="Avisar no chat" title="Envia uma mensagem pela sua conta sem incluir o link" checked={chat} onChange={setChat}/> }
                {announced && profiles.ready && <ProfileToggle checked={onProfile} onChange={on => { setOnProfile(on); }} />}
                <label className={cl("option")} title="Automática busca a melhor imagem e se ajusta à internet de cada um">
                    Qualidade
                    <select className={cl("select")} value={height} onChange={e => { const next = Number(e.currentTarget.value); setHeight(next); choose("resolucao", next); }}>
                        {[0, ...HEIGHTS].map(h => <option key={h} value={h}>{quality(h)}</option>)}
                    </select>
                </label>
                <button type="button" className={cl("more")} aria-expanded={more} title="Mais opções" aria-label="Mais opções" onClick={() => setMore(!more)}><Glyph name="gear" /></button>
            </>}
            {tip && <small className={cl("tip")}>{tip}</small>}
            {searchable && <label className={cl("search")}>
                <Glyph name="search" size={16} />
                <input type="search" aria-label="Procurar" placeholder="Procurar" value={filter} onChange={e => setFilter(e.currentTarget.value)} onKeyDown={e => {
                    if (e.key === "Enter" && words && shown.length) go(shown[0]);
                }} />
            </label>}
        </div>
        {more && !changing && <Preferences />}
    </>;
}

/* ---------- opções que quase ninguém precisa mudar ---------- */
function Preference({ name, icon, label, title }: { name: "avisos" | "selo" | "identificar"; icon: GlyphName; label: string; title: string; }) {
    const [on, setOn] = useState(settings[name]);
    return <Toggle icon={icon} label={label} title={title} checked={on} onChange={next => { setOn(next); choose(name, next); }} />;
}
function Preferences() {
    return <div className={cl("options", "preferences")}>
        <Preference name="identificar" icon="person" label="Exibir meu nome ao assistir" title="Informa à sala qual transmissão você assiste. Desligado por padrão." />
        <Preference name="avisos" icon="bell" label="Me avisar" title="Avisa quando alguém da chamada entra ao vivo ou encerra, mesmo com o Discord em segundo plano" />
        <Preference name="selo" icon="person" label="Mostrar AO VIVO nas listas" title="Marca nas listas e nos perfis quem está transmitindo" />
        <small className={cl("tip")}>AltLive {VERSION}</small>
    </div>;
}

function Toggle({ icon, label, title, checked, onChange }: { icon: GlyphName; label: string; title: string; checked: boolean; onChange: (on: boolean) => void; }) {
    return <label className={cl("option")} title={title} data-on={checked}>
        <Glyph name={icon} /><span className={cl("ellipsis")}>{label}</span><Switch checked={checked} onChange={onChange} />
    </label>;
}
function AnnounceToggle({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void; }) {
    return <Toggle icon={checked ? "bell" : "quiet"} label="Anunciar na chamada" checked={checked} onChange={onChange}
        title={checked ? "O AltLive verifica a presença antes de entregar o convite." : "Ninguém é avisado: só assiste quem receber o link"} />;
}

function ProfileToggle({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void; }) {
    return <Toggle icon="person" label="Mostrar no perfil" checked={checked} onChange={onChange}
        title={checked ? "O selo aparece para participantes desta chamada com AltLive" : "Seu perfil não mostra que você está ao vivo"} />;
}

/* ---------- sua transmissão ---------- */
function Mine({ onChange, close }: { onChange: () => void; close: () => void; }) {
    const { active, manual, source, audio, since, announceIn, onProfile, minimized } = capture;
    const noSound = audio === "blocked" ? "Som do Discord bloqueado" : audio === "failed" ? "Som indisponível" : "";
    const watchers = audienceSize(), names = watcherNames(4);
    /** Ninguém foi avisado: o próximo passo é mandar o link. */
    const alone = active && !announceIn && !onProfile;
    function end() {
        swallowSecondClick();
        // Cancelar volta para a escolha. Encerrar é o fim: não sobra nada para fazer aqui.
        if (active) close();
        void stop();
    }
    const picture = source?.preview ? <img alt="" src={source.preview} /> : <Glyph name="screen" size={32} />;
    return <section className={cl("card")} aria-label="Sua transmissão">
        <div className={cl("stage")}>
            <button type="button" className={cl("stage-thumb")} disabled={!active} title={active ? "Ver como os outros veem" : undefined} onClick={() => { close(); void watch(capture.id); }}>
                {picture}
                <span className={cl("pill")} data-on={active}>{active ? <>AO VIVO <Elapsed since={since} /></> : manual ? "ESPERANDO" : "INICIANDO"}</span>
            </button>
            <div className={cl("stage-info")}>
                <b title={source?.name}>{source?.name}</b>
                <span role="status">{manual ? "Confirme na janela do VDO.Ninja"
                    : minimized ? "A janela está minimizada, e quem assiste vê a imagem parada"
                    : alone && !capture.viewers ? "Ninguém foi avisado. Envie o link para quem você quer."
                    : active ? watchers[0].toUpperCase() + watchers.slice(1) : "Preparando sua transmissão…"}</span>
                {active && !minimized && names && <small className={cl("names")}>{names}</small>}
                <div className={cl("stage-buttons")}>
                    {manual && <Button onClick={() => void native.showPublisher()}>Abrir a janela</Button>}
                    {alone && <Button onClick={() => void copy(link(), "Link copiado")}>Copiar link</Button>}
                    <Button kind="danger" onClick={end}>{active ? "Encerrar" : "Cancelar"}</Button>
                    {active && <Button kind="secondary" onClick={onChange}>Trocar janela</Button>}
                    {active && !alone && <Button kind="secondary" onClick={() => void copy(link(), "Link copiado")}>Copiar link</Button>}
                </div>
            </div>
        </div>
        {active && <div className={cl("options", "stage-options")}>
            <Toggle icon={soundOn() ? "sound" : "muted"} label={noSound || "Som"} title={noSound ? "O vídeo continua. Ligue para tentar de novo." : "Liga ou desliga na hora, sem parar o vídeo"} checked={soundOn()} onChange={() => void toggleSound()} />
            {session.room && <AnnounceToggle checked={!!announceIn} onChange={toggleAnnounce} />}
            {chatSupported && announceIn && <Toggle icon="bell" label="Avisar no chat" checked={capture.chat} title="Envia mensagem sem link pela sua conta" onChange={on=>{capture.chat=on;update();}}/>}
            {announceIn && profiles.ready && <ProfileToggle checked={onProfile} onChange={toggleProfile} />}
        </div>}
    </section>;
}

/* ---------- quem está ao vivo ---------- */
function People({ close }: { close: () => void; }) {
    return <div className={cl("people")}>
        {liveNow().map(({ id, nick, uid }) => {
            const { name, avatar } = person(uid, nick);
            return <button key={id} type="button" className={cl("person")} aria-label={"Assistir " + name} onClick={() => { close(); void watch(id, name); }}>
                <span className={cl("avatar")}>{avatar ? <img alt="" src={avatar} /> : <Glyph name="screen" size={16} />}</span>
                <span className={cl("grow", "ellipsis")}><b>{name}</b> está ao vivo</span>
                <span className={cl("watch")}>Assistir</span>
            </button>;
        })}
    </div>;
}

/* ---------- painel ---------- */
function Panel({ picking, setChanging, close }: { picking: boolean; setChanging: (value: boolean) => void; close: () => void; }) {
    const { phase, status } = session;
    return <div className={cl("panel")}>
        {phase==="online" && /acesso|aprovação|Aguarde|fora da chamada/i.test(status) && <small role="status" className={cl("hint")}>{status}</small>}
        {(phase === "error") && <div className={cl("notice")} data-kind={phase} role="status">
            <Glyph name="warning" />
            <span className={cl("grow")}>{status}</span>
            <Button kind="secondary" onClick={reconnect}>Tentar agora</Button>
        </div>}
        {capture.error && <p role="alert" className={cl("notice")} data-kind="error"><Glyph name="warning" /><span>{capture.error}</span></p>}

        {capture.opening && !picking && <Mine onChange={() => setChanging(true)} close={close} />}
        {liveNow().length > 0 && !(picking && capture.active) && <People close={close} />}
        {picking && <Picker key={session.room+String(capture.active)} changing={capture.active} done={() => setChanging(false)} />}
        {capture.active && !picking && <small className={cl("hint")}>Quem receber o link pode assistir. Pode fechar este painel. {capture.room ? "Trocar de canal encerra a transmissão." : "Entrar em uma chamada encerra esta captura."} <button type="button" className={cl("text")} onClick={() => void native.showPublisher()}>Controles do VDO.Ninja</button></small>}
    </div>;
}

let panelOpen = false;
function PanelModal({ onClose }: { onClose: () => void; }): ReactNode {
    useLive();
    useEffect(() => {
        panelOpen = true;
        return () => { panelOpen = false; };
    }, []);
    const [changing, setChanging] = useState(false);
    const { opening, active, manual } = capture;
    // Terminou enquanto escolhia outra janela: a próxima transmissão começa do zero.
    useEffect(() => { if (!active) setChanging(false); }, [active]);
    const picking = opening ? active && changing : true;
    const title = picking ? changing && active ? "Clique no que você quer mostrar agora" : "Clique no que você quer mostrar"
        : active ? "Você está ao vivo" : manual ? "Falta um clique" : "Iniciando…";

    // Escolher pede largura, para as imagens caberem sem rolar. O resto fica melhor compacto.
    return <Modal wide={picking} title={title} onClose={onClose}>
        <Panel picking={picking} setChanging={setChanging} close={onClose} />
    </Modal>;
}

export function openPanel() {
    if (!panelOpen) openModal(close => <PanelModal onClose={close} />);
}

// Peças de tela próprias, com as cores do tema do Discord.
import type { ReactNode } from "react";
import { React, createRoot, useEffect, useRef } from "@webpack/common";

import { alertUser, say } from "./avisos";
import { native } from "./config";

export const cl = (...names: string[]) => names.map(name => "vdo-" + name).join(" ");

export function Button({ kind = "primary", onClick, children }: { kind?: "primary" | "secondary" | "danger"; onClick: () => void; children: ReactNode; }) {
    return <button type="button" className={cl("button")} data-kind={kind} onClick={onClick}>{children}</button>;
}
export function Switch({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void; }) {
    return <input type="checkbox" role="switch" className={cl("switch")} checked={checked} onChange={e => onChange(e.currentTarget.checked)} />;
}

export async function copy(text: string, done: string) {
    try {
        await native.copyText(text);
        say(done);
    } catch {
        alertUser("Não deu para copiar. Tente de novo.");
    }
}

export let closePanel=()=>{};
function boundary(){return class Boundary extends React.Component<{ onError: () => void; children: ReactNode; }> {
    state = { failed: false };
    static getDerivedStateFromError() { return { failed: true }; }
    componentDidCatch(error: unknown) {
        console.error("[VdoNinja]", error);
        this.props.onError();
    }
    render() { return this.state.failed ? null : this.props.children; }
}

}
/** Mostra uma janela por cima do Discord. render recebe a função que fecha. */
export function openModal(render: (close: () => void) => ReactNode) {
    const layer = document.createElement("div"), before = document.activeElement;
    layer.className = "vdo-ui vdo-layer";
    document.body.append(layer);
    const root = createRoot(layer);
    const Boundary=boundary(); closePanel=close;
    function close() {
        if (!layer.isConnected) return;
        layer.remove();
        // Fora do clique ou do desenho que pediu para fechar.
        setTimeout(() => root.unmount());
        if (before instanceof HTMLElement) before.focus();
    }
    // O Discord leva qualquer tecla para a caixa de mensagem. Aqui dentro, elas são do painel.
    for (const name of ["keydown", "keypress", "keyup", "paste"] as const) layer.addEventListener(name, e => e.stopPropagation());
    layer.addEventListener("keydown", e => {
        if (e.key === "Escape") return close();
        if (e.key !== "Tab") return;
        const stops = [...layer.querySelectorAll<HTMLElement>("button:not(:disabled), input, select")].filter(n => n.getClientRects().length);
        const edge = e.shiftKey ? stops[0] : stops.at(-1), other = e.shiftKey ? stops.at(-1) : stops[0];
        if (document.activeElement !== edge && layer.querySelector("[role=dialog]") !== document.activeElement) return;
        e.preventDefault();
        other?.focus();
    });
    // Só fecha se o clique começou e terminou fora.
    let outside = false;
    layer.addEventListener("mousedown", e => { outside = e.target === layer; });
    layer.addEventListener("click", e => { if (outside && e.target === layer) close(); });
    root.render(<Boundary onError={() => { close(); alertUser("O painel falhou. Abra de novo."); }}>{render(close)}</Boundary>);
}

export function Modal({ title, wide, onClose, children }: { title: string; wide: boolean; onClose: () => void; children: ReactNode; }) {
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => { box.current?.focus(); }, []);
    return <div ref={box} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className={cl("dialog")} data-wide={wide}>
        <header>
            <h2>{title}</h2>
            <button type="button" className={cl("close")} aria-label="Fechar" onClick={onClose}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
        </header>
        <div className={cl("body")}>{children}</div>
    </div>;
}

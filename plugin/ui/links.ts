// Links de transmissão no chat abrem ao lado da conversa, e não no navegador.
import { watch } from "./assistir";
const LINK = /^https:\/\/vdo\.ninja\/\?view=([a-f0-9]{32})$/;

export function openLink(event: MouseEvent) {
    // Com Ctrl, Shift ou outro botão, a pessoa quer mesmo o navegador.
    if (event.button || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
    const anchor = (event.target as Element | null)?.closest?.("a[href]");
    const href = anchor?.getAttribute("href") ?? "";
    const id = LINK.exec(href)?.[1];
    if (!anchor || !id) return;
    // Link escondido atrás de outro texto segue o caminho normal, com o aviso do Discord.
    if (anchor.textContent?.trim() !== href) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    void watch(id, "", true);
}

// Ícones de traço único, no mesmo peso dos ícones do Discord.
/** Partes cheias, como no volume do Discord. */
const SPEAKER = "M11 5 6.5 9H3v6h3.5L11 19z";
const FILLED: Partial<Record<GlyphName, string>> = { sound: SPEAKER, muted: SPEAKER, pip: "M13 12.5h6v4h-6z" };
const PATHS = {
    screen: "M5 3h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3M8 21h8M12 17v4M9 10l3-3 3 3M12 7v6",
    sound: "M11 5 6.5 9H3v6h3.5L11 19zM15.5 9a4.5 4.5 0 0 1 0 6M18.5 6a9 9 0 0 1 0 12",
    muted: "M11 5 6.5 9H3v6h3.5L11 19zM16 9.5l5 5M21 9.5l-5 5",
    search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20.5 20.5 16 16",
    bell: "M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9M10 20a2.3 2.3 0 0 0 4 0",
    quiet: "M4 4l16 16M8.5 4.2A6 6 0 0 1 18 9c0 1.6.2 2.9.5 4M6.2 7.6 6 9c0 6-2.5 7.5-2.5 7.5h13M10 20a2.3 2.3 0 0 0 4 0",
    person: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4.5 20.5a7.5 7.5 0 0 1 15 0",
    gear: "M4 7h9M17.5 7H20M4 17h2.5M11 17h9M15.2 4.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4M8.8 14.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4",
    warning: "M12 3.5 2.5 20h19zM12 10v4.5M12 17.4v.1",
    out: "M12 4H7a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-5M15.5 3.5h5v5M20.5 3.5 12 12",
    pip: "M5 4h14a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3M13 12.5h6v4h-6z",
    full: "M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3",
    small: "M9 4v3a2 2 0 0 1-2 2H4M20 9h-3a2 2 0 0 1-2-2V4M15 20v-3a2 2 0 0 1 2-2h3M4 15h3a2 2 0 0 1 2 2v3",
    leave: "M5 3h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3M8 21h8M12 17v4M9.5 7.5l5 5M14.5 7.5l-5 5",
    close: "M6 6l12 12M18 6 6 18",
    chat: "M12 3.5a8.5 8.5 0 0 0-7.4 12.7L3.5 20.5l4.3-1.1A8.5 8.5 0 1 0 12 3.5",
    back: "M15 5l-7 7 7 7",
    phone: "M6.6 3.5H4.7A1.7 1.7 0 0 0 3 5.3C3.4 13.6 10.4 20.6 18.7 21a1.7 1.7 0 0 0 1.8-1.7v-2.6l-4.3-1.5-1.9 2.200a14 14 0 0 1-7.700-7.700l2.200-1.900z"
};
export type GlyphName = keyof typeof PATHS;

export function Glyph({ name, size = 20 }: { name: GlyphName; size?: number; }) {
    return <svg className="vdo-glyph" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}

/** O mesmo ícone fora do React, para o que fica dentro da interface do Discord. */
export function iconElement(name: GlyphName, size = 18) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    const attributes = { width: String(size), height: String(size), viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" };
    for (const [key, value] of Object.entries(attributes)) svg.setAttribute(key, value);
    for (const [d, fill] of [[PATHS[name], "none"], ...FILLED[name] ? [[FILLED[name]!, "currentColor"]] : []]) {
        const path = document.createElementNS(ns, "path");
        path.setAttribute("d", d);
        path.setAttribute("fill", fill);
        svg.append(path);
    }
    return svg;
}

// Avisos na tela do Discord e, com ele em segundo plano, nas notificações do Windows.
import { native } from "./config";
import { iconElement } from "./icons";

/** topic: assunto, para tirar da tela um aviso que perdeu o sentido. */
interface Notice { title: string; body?: string; icon?: string; topic?: string; onClick?: () => void; }

const SHOWN_FOR = 7000;
const MOST = 3;

function area() {
    let element = document.getElementById("vdo-avisos");
    if (!element) {
        element = document.createElement("div");
        element.id = "vdo-avisos";
        element.className = "vdo-ui";
        element.setAttribute("role", "status");
        document.body.append(element);
    }
    return element;
}

function card({ title, body = "", icon, topic = "", onClick }: Notice, alert: boolean) {
    const box = document.createElement(onClick ? "button" : "div");
    box.className = "vdo-aviso";
    box.dataset.topic = topic;
    if (alert) box.dataset.kind = "error";
    if (icon) {
        const image = document.createElement("img");
        image.src = icon;
        image.alt = "";
        box.append(image);
    } else box.append(iconElement(alert ? "warning" : "screen"));
    const text = document.createElement("span"), strong = document.createElement("b"), small = document.createElement("small");
    strong.textContent = title;
    small.textContent = body;
    text.append(strong, ...body ? [small] : []);
    box.append(text);

    let timer: ReturnType<typeof setTimeout>;
    const close = () => { clearTimeout(timer); box.remove(); };
    const count = () => { timer = setTimeout(close, SHOWN_FOR); };
    // Com o mouse em cima, a pessoa está lendo.
    box.onmouseenter = () => clearTimeout(timer);
    box.onmouseleave = count;
    box.onclick = () => { close(); onClick?.(); };
    count();
    const place = area();
    place.append(box);
    while (place.childElementCount > MOST) place.firstElementChild!.remove();
}

export const dismiss = (topic: string) => document.querySelectorAll(`#vdo-avisos [data-topic="${topic}"]`).forEach(box => box.remove());

/** Resposta a algo que a pessoa acabou de fazer. */
export const say = (title: string) => card({ title }, false);
export const alertUser = (title: string) => card({ title }, true);

/** Algo que aconteceu sozinho. Aparece mesmo com o Discord em segundo plano, por exemplo durante um jogo. */
export function notify(notice: Notice) {
    if (document.hasFocus()) return card(notice, false);
    const { title, body, icon, onClick } = notice;
    try {
        const windows = new Notification(title, { body, icon });
        windows.onclick = () => {
            if (!onClick) return;
            void native.showDiscord();
            onClick();
        };
    } catch {
        card(notice, false);
    }
}

/** O site que leva o vídeo de um PC para o outro. */
export const SITE = "https://vdo.ninja";
export const onSite = (url: string) => { try { return new URL(url).origin === SITE; } catch { return false; } };
/** scale=off: sem isto o site manda uma imagem menor conforme o tamanho do quadro, e ela fica borrada. */
export const viewer = (id: string) => "/?view=" + id + "&scale=off";

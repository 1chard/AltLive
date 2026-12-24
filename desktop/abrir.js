// Abre o AltLive junto com o Discord. Se algo aqui falhar, o Discord abre do mesmo jeito.
const path = require("path"), fs = require("fs");
// Outro programa que já abria com o Discord antes, como o Vencord. Continua abrindo.
const next = /*NEXT*/null;
try { require(/*PROGRAMA*/""); } catch (error) { console.error("[AltLive]", error); }
if (next && fs.existsSync(next)) require(next);
else {
    const original = path.join(__dirname, "..", "_app.asar"), { main } = require(path.join(original, "package.json"));
    require.main.filename = path.join(original, main);
    require("electron").app.setAppPath(original);
    require(require.main.filename);
}

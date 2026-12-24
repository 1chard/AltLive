// SPDX-License-Identifier: GPL-3.0-or-later
import definePlugin from "@utils/types";
import { start, stop } from "./ui/index";
export default definePlugin({
    name:"AltLive",
    description:"0.0.5 • Cinema, compartilhamento de tela e convites por chamada.",
    authors:[{name:"AltLive Prototype",id:0n}],
    start,stop
});

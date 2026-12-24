import * as Store from "@api/DataStore";
import { native } from "../config";
export { native };
export {chatSupported} from "../config";
export const VERSION="0.0.5";
const store=new Map<string,unknown>();
export const kept=<T>(key:string)=>store.get(key) as T|undefined;
export function keep(key:string,value:unknown){
    store.set(key,value);
    void Store.set("AltLive.ui."+key,value).catch(()=>{});
}
export const HEIGHTS=[480,720,1080,1440,2160];
export const settings={identificar:false,avisos:true,selo:true,resolucao:0};
export async function restore(){
    await Promise.all(["opcoes","volumes","mini","avisos"].map(async key=>{
        const value=await Store.get("AltLive.ui."+key).catch(()=>undefined);
        if(value!==undefined)store.set(key,value);
    }));
    const opts=kept<typeof settings>("opcoes");
    if(typeof opts?.identificar==="boolean")settings.identificar=opts.identificar;
    if(typeof opts?.avisos==="boolean") settings.avisos=opts.avisos;
    if(typeof opts?.selo==="boolean") settings.selo=opts.selo;
    if(opts && HEIGHTS.includes(opts.resolucao)) settings.resolucao=opts.resolucao;
}
export function choose<K extends keyof typeof settings>(key: K, value: (typeof settings)[K]) {
    if (settings[key] === value) return;
    settings[key] = value;
    keep("opcoes", { ...settings });
}

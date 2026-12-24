// Banco isolado por origem no Chromium, sem leitura dos dados do Discord.
const db=new Promise<IDBDatabase>((resolve,reject)=>{
    const open=indexedDB.open("AltLiveDesktop",1);
    open.onupgradeneeded=()=>open.result.createObjectStore("settings");
    open.onsuccess=()=>resolve(open.result);
    open.onerror=()=>reject(open.error);
});
async function access<T>(mode:IDBTransactionMode,fn:(s:IDBObjectStore)=>IDBRequest<T>){
    const tx=(await db).transaction("settings",mode);
    return new Promise<T>((resolve,reject)=>{
        const req=fn(tx.objectStore("settings"));
        tx.oncomplete=()=>resolve(req.result);
        tx.onabort=()=>reject(tx.error);
    });
}
export const get=(key:string)=>access("readonly",s=>s.get(key));
export const set=(key:string,value:unknown)=>access("readwrite",s=>s.put(value,key));
export const del=(key:string)=>access("readwrite",s=>s.delete(key));

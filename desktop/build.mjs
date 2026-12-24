import {build} from "esbuild";
import {execFileSync} from "node:child_process";
import {join,resolve} from "node:path";
import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
const dir=resolve("build/desktop"),out=resolve("build/out");
mkdirSync(dir,{recursive:true});mkdirSync(out,{recursive:true});
const version=JSON.parse(readFileSync("package.json")).version;
const desktop=file=>resolve("desktop",file);
const shared={bundle:true,minify:true,charset:"utf8",legalComments:"eof",outdir:dir,target:"es2022"};
await build({...shared,platform:"browser",format:"iife",entryPoints:[desktop("page.ts")],
    define:{"process.env.NODE_ENV":'"production"'},jsxFactory:"createElement",jsxFragment:"Fragment",inject:[desktop("jsx.ts")],
    alias:{"@webpack/common":desktop("common.ts"),"@api/DataStore":desktop("store.ts")},
    plugins:[{name:"desktop-host",setup(b){
        b.onResolve({filter:/^\.\/discord$/},()=>({path:desktop("discord.ts")}));
        b.onResolve({filter:/^\.\.?\/config$/},args=>{
            if(resolve(args.resolveDir,args.path)===resolve("plugin/config"))return {path:desktop("common.ts")};
        });
    }}]});
await build({...shared,platform:"node",format:"cjs",entryPoints:[desktop("main.ts"),desktop("preload.ts")],
    external:["electron"],plugins:[{name:"csp",setup(b){
        b.onResolve({filter:/^@main\/csp$/},()=>({namespace:"local",path:"csp"}));
        b.onLoad({filter:/.*/,namespace:"local"},()=>({contents:"export const CspPolicies={};"}));
    }}]});
const files=["main.js","page.js","page.css","preload.js","vdo-audio.js","vdo-viewer.js","vdo-cinema.js","VdoWindowAudio.exe","altlive.txt","LICENSE","NOTICE.md"];
for(const f of files.filter(x=>x.startsWith("vdo-")))copyFileSync("audio/"+f,join(dir,f));
copyFileSync("build/package/dist/VdoWindowAudio.exe",join(dir,"VdoWindowAudio.exe"));
copyFileSync("NOTICE.md",join(dir,"NOTICE.md"));
copyFileSync("LICENSE",join(dir,"LICENSE"));
writeFileSync(join(dir,"altlive.txt"),version);
execFileSync(process.execPath,[desktop("test.cjs"),"--clean"],{stdio:"inherit"});
execFileSync(process.execPath,[desktop("test.cjs")],{stdio:"inherit"});
const exe="AltLive-v"+version+"-Nativo.exe";
const compiler=join(process.env.SystemRoot,"Microsoft.NET","Framework64","v4.0.30319","csc.exe");
const args=["/nologo","/platform:x64","/optimize+","/codepage:65001","/warnaserror+","/reference:System.Web.Extensions.dll",
    "/resource:"+desktop("abrir.js")+",abrir.js",...files.map(f=>"/resource:"+join(dir,f)+",programa/"+f)];
execFileSync(compiler,[...args,"/target:winexe","/win32icon:"+desktop("icone.ico"),"/win32manifest:"+desktop("app.manifest"),"/out:"+join(out,exe),desktop("Setup.cs"),desktop("Window.cs")],{stdio:"inherit"});
execFileSync(compiler,[...args,"/target:exe","/out:"+join(dir,"test.exe"),desktop("Setup.cs"),desktop("Test.cs")],{stdio:"inherit"});
execFileSync(join(dir,"test.exe"),[],{cwd:dir,stdio:"inherit"});
const hash=createHash("sha256").update(readFileSync(join(out,exe))).digest("hex");
const sums=join(out,"SHA256SUMS.txt");
const previous=readFileSync(sums,"utf8").trim().split(/\r?\n/).filter(line=>line&&!line.endsWith(exe));
writeFileSync(sums,[...previous,hash+"  "+exe,""].join("\n"));
console.log(exe,hash);

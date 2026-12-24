using System;
using System.IO;
using System.Linq;
namespace AltLive {
    class Test {
        static void Check(bool ok){if(!ok)throw new Exception("Falha na verificação do instalador");}
        static void Main(){
            var root=Path.Combine(Environment.CurrentDirectory,"teste-"+Guid.NewGuid().ToString("N"));
            var dir=Path.Combine(root,"Discord","app-1.2.3","resources");
            Directory.CreateDirectory(dir);
            var asar=Path.Combine(dir,"app.asar");
            var backup=Path.Combine(dir,"_app.asar");
            var original=new byte[90000];new Random(71).NextBytes(original);
            File.WriteAllBytes(asar,original);
            var setup=new Setup(root,root);
            setup.Install();Check(setup.Installed&&setup.FindDiscords().Single().Linked);
            Check(File.ReadAllBytes(backup).SequenceEqual(original));
            setup.Install();setup.Remove();
            Check(!setup.Installed&&!File.Exists(backup)&&File.ReadAllBytes(asar).SequenceEqual(original));
            var other=Setup.PlainLoader(Path.Combine(root,"Vencord","patcher.js"));
            File.WriteAllBytes(asar,other);
            bool refused=false;
            try{setup.Install();}catch(Problem){refused=true;}
            Check(refused&&File.ReadAllBytes(asar).SequenceEqual(other));
            var vencord=Path.Combine(root,"Vencord","dist");
            Directory.CreateDirectory(vencord);
            var patcher=Path.Combine(vencord,"patcher.js");
            File.WriteAllText(patcher,"// teste");
            var settings=Path.Combine(root,"Vencord","settings.json");
            File.WriteAllText(settings,"preferências");
            var theme=Path.Combine(root,"Vencord","tema.css");
            File.WriteAllText(theme,"tema");
            var loader=Setup.PlainLoader(patcher);
            File.WriteAllBytes(backup,original);
            File.WriteAllBytes(asar,loader);
            setup.Install();setup.Install();
            Check(setup.FindDiscords().Single().Linked);
            Check(File.ReadAllText(asar).Contains("const next = "+Json.Write(patcher)));
            Check(File.ReadAllBytes(backup).SequenceEqual(original));
            var newDir=Path.Combine(root,"Discord","app-1.2.4","resources");
            Directory.CreateDirectory(newDir);
            File.Copy(asar,Path.Combine(newDir,"app.asar"));
            File.Copy(backup,Path.Combine(newDir,"_app.asar"));
            setup.Remove();
            Check(File.ReadAllBytes(asar).SequenceEqual(loader));
            Check(File.ReadAllBytes(Path.Combine(newDir,"app.asar")).SequenceEqual(loader));
            Check(File.ReadAllBytes(backup).SequenceEqual(original));
            Check(File.ReadAllText(settings)=="preferências" && File.ReadAllText(theme)=="tema");
            Check(File.ReadAllText(patcher)=="// teste");
            Console.WriteLine("Vencord preservado após instalação, reparo, atualização simulada e remoção.");
            Console.WriteLine("Instalação, reparo, remoção e conflito verificados em pasta simulada.");
        }
    }
}

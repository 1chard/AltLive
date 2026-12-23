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
            Console.WriteLine("Instalação, reparo, remoção e conflito verificados em pasta simulada.");
        }
    }
}

// O que o instalador faz no PC. Não mostra janelas nem fecha programas: isso fica em Window.cs.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

namespace AltLive
{
    /// <summary>Erro escrito para a pessoa ler.</summary>
    class Problem : Exception { public Problem(string message) : base(message) { } }

    static class Json
    {
        static readonly JavaScriptSerializer serializer = new JavaScriptSerializer { MaxJsonLength = 64000000 };
        public static IDictionary<string, object> Read(string text)
        {
            try { return serializer.DeserializeObject(text.TrimStart('\uFEFF')) as IDictionary<string, object>; }
            catch (Exception) { return null; }
        }
        public static string ReadString(string text) { return serializer.Deserialize<string>(text); }
        public static string Write(object value) { return serializer.Serialize(value); }
    }

    class Discord
    {
        /// <summary>Resources: a pasta da versão que o Discord abre.</summary>
        public string Name, Folder, Resources;
        /// <summary>Já abre com o AltLive desta conta do Windows.</summary>
        public bool Linked;
    }

    /// <summary>O que um app.asar trocado abre junto com o Discord.</summary>
    class Loader
    {
        /// <summary>O AltLive. Vazio: não abre.</summary>
        public string Main = "";
        /// <summary>Outro programa, como o Vencord. null: nenhum.</summary>
        public string Next;
        /// <summary>É um app.asar trocado que não dá para entender.</summary>
        public bool Unknown;
    }

    class Setup
    {
        public const string Version = "0.0.5";
        static readonly string[] flavors = { "Discord" };

        const int LoaderLimit=65536;
        static readonly Encoding utf8=new UTF8Encoding(false);
        readonly string local,home,main,program,copies,patcher;
        public Setup(string appData,string localAppData){
            local=Path.GetFullPath(localAppData);
            patcher=Path.Combine(Path.GetFullPath(appData),"Vencord","dist","patcher.js");
            home=Path.Combine(Path.GetFullPath(appData),"AltLiveDesktop");
            program=Path.Combine(home,"programa");
            main=Path.Combine(program,"main.js");
            copies=Path.Combine(home,"copias");
        }
        public static byte[] Resource(string name)
        {
            using (Stream stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
            {
                if (stream == null) throw new Problem("Este arquivo está incompleto. Baixe de novo.");
                byte[] bytes = new byte[stream.Length];
                for (int read = 0; read < bytes.Length;) read += stream.Read(bytes, read, bytes.Length - read);
                return bytes;
            }
        }
        public static string Text(string name) { return utf8.GetString(Resource(name)).TrimStart('\uFEFF'); }
        static IEnumerable<string> ProgramFiles() { return Assembly.GetExecutingAssembly().GetManifestResourceNames().Where(name => name.StartsWith("programa/")); }
        /// <summary>Versões baixadas do Discord, da mais nova para a mais antiga.</summary>
        static IEnumerable<string> Apps(string folder)
        {
            if (!Directory.Exists(folder)) return new string[0];
            Func<string, Version> number = path =>
            {
                Version v;
                return System.Version.TryParse(Path.GetFileName(path).Substring(4), out v) ? v : new Version(0, 0);
            };
            return Directory.GetDirectories(folder, "app-*").OrderByDescending(number)
                .Select(path => Path.Combine(path, "resources")).Where(path => Exists(Path.Combine(path, "app.asar")));
        }
        IEnumerable<string> AllApps() { return flavors.SelectMany(name => Apps(Path.Combine(local, name))); }
        IEnumerable<string> Latest() { return flavors.Select(name => Apps(Path.Combine(local, name)).FirstOrDefault()).Where(path => path != null); }
        static bool Exists(string path) { return path != null && (File.Exists(path) || Directory.Exists(path)); }

        /// <summary>null: o app.asar é um Discord inteiro.</summary>
        static Loader Read(string resources)
        {
            string asar = Path.Combine(resources, "app.asar"), text;
            // Versões antigas do Vencord criavam uma pasta com esse nome.
            if (Directory.Exists(asar)) text = File.Exists(Path.Combine(asar, "index.js")) ? File.ReadAllText(Path.Combine(asar, "index.js")) : "";
            else if (new FileInfo(asar).Length >= LoaderLimit) return null;
            else text = File.ReadAllText(asar);

            const string quoted = "(\"(?:[^\"\\\\]|\\\\.)*\")";
            string first = Regex.Matches(text, "require\\(" + quoted + "\\)").Cast<Match>().Select(m => Unquote(m.Groups[1].Value)).FirstOrDefault(IsFullPath);
            if (first == null) return Exists(Path.Combine(resources, "_app.asar")) ? new Loader { Unknown = true } : null;
            if (!first.EndsWith("\\AltLiveDesktop\\programa\\main.js", StringComparison.OrdinalIgnoreCase)) return new Loader { Next = first };
            Match next = Regex.Match(text, "const next = " + quoted);
            return new Loader { Main = first, Next = next.Success ? Unquote(next.Groups[1].Value) : null };
        }
        static string Unquote(string text)
        {
            try { return Json.ReadString(text).Replace('/', '\\'); }
            catch (Exception) { return ""; }
        }
        static bool IsFullPath(string path) { return Regex.IsMatch(path, "\\A[A-Za-z]:\\\\"); }
        static bool Same(string a, string b) { return string.Equals(a, b, StringComparison.OrdinalIgnoreCase); }

        public List<Discord> FindDiscords()
        {
            List<Discord> list = new List<Discord>();
            bool unknown = false;
            foreach (string name in flavors)
            {
                string folder = Path.Combine(local, name), resources = Apps(folder).FirstOrDefault();
                if (resources == null) continue;
                Loader loader = Read(resources);
                if (loader != null && loader.Unknown) unknown = true;
                else list.Add(new Discord { Name = name, Folder = folder, Resources = resources, Linked = loader != null && Same(loader.Main, main) });
            }
            if (list.Count > 0) return list;
            if (unknown) throw new Problem("O seu Discord usa uma modificação que este instalador não conhece.\n\nRemova ela primeiro, pelo programa que a instalou, e abra este instalador de novo. Nada foi alterado.");
            throw new Problem("Não encontrei o Discord para computador.\n\nInstale pelo site discord.com, abra uma vez e tente de novo.");
        }
        /* ---------- arquivos ---------- */
        static void RefuseLinks(params string[] paths)
        {
            foreach (string path in paths)
                if (Exists(path) && (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                    throw new Problem("Esta pasta ou arquivo é um atalho para outro lugar, e o instalador não mexe nesses casos:\n" + path);
        }
        /// <summary>O antivírus ou o próprio Discord fechando podem segurar arquivos por instantes.</summary>
        static void Insist(Action action)
        {
            for (int i = 1; ; i++)
            {
                try { action(); return; }
                catch (Exception error) { if (i >= 10 || !(error is IOException || error is UnauthorizedAccessException)) throw; }
                Thread.Sleep(500);
            }
        }
        static void Move(string from, string to) { Insist(() => { if (Directory.Exists(from)) Directory.Move(from, to); else File.Move(from, to); }); }
        static void CopyFolder(string from, string to)
        {
            Directory.CreateDirectory(to);
            foreach (string file in Directory.GetFiles(from)) File.Copy(file, Path.Combine(to, Path.GetFileName(file)));
            foreach (string folder in Directory.GetDirectories(from)) CopyFolder(folder, Path.Combine(to, Path.GetFileName(folder)));
        }
        static void Discard(string path)
        {
            try
            {
                if (Directory.Exists(path)) Directory.Delete(path, true);
                else File.Delete(path);
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
        static void DiscardEmpty(string folder)
        {
            try { if (Directory.Exists(folder) && !Directory.EnumerateFileSystemEntries(folder).Any()) Directory.Delete(folder); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }

        /// <summary>Uma sequência de trocas. Se uma falhar, todas voltam atrás.</summary>
        class Change
        {
            readonly Stack<Action> undo = new Stack<Action>();
            readonly List<string> leftovers = new List<string>();
            /// <summary>Tira do lugar o que estiver em path e guarda em kept. Sem kept, é apagado no fim.</summary>
            public void TakeOut(string path, string kept = null)
            {
                if (!Exists(path)) return;
                string to = kept ?? path + ".altlive-"+Guid.NewGuid().ToString("N");
                if (kept == null)
                {

                    leftovers.Add(to);
                }
                else Directory.CreateDirectory(Path.GetDirectoryName(to));
                Setup.Move(path, to);
                undo.Push(() => Setup.Move(to, path));
            }
            public void PutIn(string from, string path)
            {
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                Setup.Move(from, path);
                undo.Push(() => Setup.Move(path, from));
            }
            public void Write(string path, byte[] bytes)
            {
                string fresh = path + ".altlive-"+Guid.NewGuid().ToString("N");
                leftovers.Add(fresh);
                Insist(() => File.WriteAllBytes(fresh, bytes));
                TakeOut(path);
                PutIn(fresh, path);
            }
            public void Finish() { leftovers.ForEach(Discard); }
            /// <summary>Do último passo para o primeiro. Devolve false se algum não pôde ser desfeito.</summary>
            public bool Undo()
            {
                bool clean = true;
                while (undo.Count > 0)
                {
                    try { undo.Pop()(); }
                    catch (Exception) { clean = false; }
                }
                // Se algo não voltou, o que sobrou ao lado é a única cópia.
                if (clean) Finish();
                return clean;
            }
        }
        /// <summary>work recebe uma pasta de trabalho, apagada no fim, e a pasta que guarda o que saiu do lugar.</summary>
        void Run(Action<Change, string, string> work)
        {
            RefuseLinks(home, program, copies);
            RefuseLinks(AllApps().ToArray());
            string stamp = DateTime.UtcNow.ToString("yyyyMMddHHmmssfff")+"-"+Guid.NewGuid().ToString("N"), stage = Path.Combine(home, "novo-" + stamp), copy = Path.Combine(copies, stamp);
            Change change = new Change();
            bool clean = true, done = false;
            try
            {
                Directory.CreateDirectory(stage);
                work(change, stage, copy);
                change.Finish();
                done = true;
            }
            catch (Exception error)
            {
                clean = change.Undo();
                if (!clean) throw new Problem("A troca falhou e não consegui desfazer tudo.\n\nO que saiu do lugar está guardado em:\n" + copy + "\n\nReinicie o PC e abra este instalador de novo.\n\nDetalhe: " + error.Message);
                if (error is Problem) throw;
                throw new Problem("Não deu certo, e tudo voltou a ser como antes.\n\nAlgum programa pode estar usando os arquivos. Feche o Discord, ou reinicie o PC, e tente de novo.\n\nDetalhe: " + error.Message);
            }
            finally
            {
                Discard(stage);
                // Tudo voltou para o lugar: na pasta só restam repetidos.
                if (clean && !done) Discard(copy);
                if (clean && Directory.Exists(copy)) foreach (string folder in Directory.GetDirectories(copy)) DiscardEmpty(folder);
                foreach (string folder in new[] { copy, copies, home }) if (clean) DiscardEmpty(folder);
            }
        }

        /* ---------- ligar ao Discord ---------- */
        static byte[] Pack(string index)
        {
            byte[] code = utf8.GetBytes(index), package = utf8.GetBytes("{\n\t\"name\": \"discord\",\n\t\"main\": \"index.js\"\n}");
            byte[] header = utf8.GetBytes("{\"files\":{\"index.js\":{\"size\":" + code.Length + ",\"offset\":\"0\"},\"package.json\":{\"size\":" + package.Length + ",\"offset\":\"" + code.Length + "\"}}}");
            int padded = (header.Length + 3) / 4 * 4;
            MemoryStream asar = new MemoryStream();
            BinaryWriter writer = new BinaryWriter(asar);
            foreach (int number in new[] { 4, padded + 8, padded + 4, header.Length }) writer.Write(number);
            writer.Write(header);
            writer.Write(new byte[padded - header.Length]);
            writer.Write(code);
            writer.Write(package);
            return asar.ToArray();
        }
        /// <summary>O app.asar que abre só o outro programa, igual ao que o instalador do Vencord cria.</summary>
        public static byte[] PlainLoader(string next) { return Pack("require(" + Json.Write(next) + ")"); }
        static byte[] OwnLoader(string main, string next)
        {
            return Pack(Text("abrir.js").Replace("/*NEXT*/null", next == null ? "null" : Json.Write(next)).Replace("/*PROGRAMA*/\"\"", Json.Write(main)));
        }

        public bool Installed { get { return File.Exists(main)||AllApps().Any(Owns); } }
        bool Owns(string dir){
            var item=Read(dir);
            return item!=null && Same(item.Main,main) && (item.Next==null || Same(item.Next,patcher));
        }
        static string Saved(string dir){return Path.Combine(dir,"AltLive-Vencord.original");}
        bool VencordLoader(string file){
            if(Directory.Exists(file)){
                string entry=Path.Combine(file,"index.js");
                RefuseLinks(entry);
                return File.Exists(entry) && new FileInfo(entry).Length<LoaderLimit &&
                    File.ReadAllText(entry).Trim().TrimEnd(';')=="require("+Json.Write(patcher)+")";
            }
            return File.Exists(file) && new FileInfo(file).Length<LoaderLimit &&
                File.ReadAllBytes(file).SequenceEqual(PlainLoader(patcher));
        }
        void CheckPath(string dir){
            RefuseLinks(Saved(dir));
            RefuseLinks(Path.Combine(local,"Discord"),Path.GetDirectoryName(dir),dir,Path.Combine(dir,"app.asar"),Path.Combine(dir,"_app.asar"));
        }
        public void Install(){
            var dir=FindDiscords().Single().Resources;
            CheckPath(dir);
            string asar=Path.Combine(dir,"app.asar"), backup=Path.Combine(dir,"_app.asar");
            var loader=Read(dir);
            bool own=Owns(dir), paired=loader!=null && Same(loader.Next,patcher);
            if(Exists(Path.Combine(dir,"app")) || (!own && !paired && (loader!=null || Exists(backup) || !File.Exists(asar) || new FileInfo(asar).Length<LoaderLimit)))
                throw new Problem("Modificação desconhecida ou cópia de segurança em conflito. Nada foi alterado.");
            if((own||paired) && (!File.Exists(backup)||new FileInfo(backup).Length<LoaderLimit))
                throw new Problem("Falta o arquivo original do Discord.");
            if(paired){
                RefuseLinks(patcher,Path.GetDirectoryName(patcher));
                if(!File.Exists(patcher))throw new Problem("O Vencord está incompleto. Repare o Vencord e tente de novo.");
                if(!own && !VencordLoader(asar))throw new Problem("O carregador do Vencord não é o padrão. Nada foi alterado.");
                if(Exists(Saved(dir)) && !VencordLoader(Saved(dir)))throw new Problem("Cópia do Vencord diferente da esperada.");
            }
            if(Exists(program)&&!File.Exists(Path.Combine(program,"altlive.txt")))throw new Problem("Pasta de destino desconhecida.");
            Run((change,stage,copy)=>{
                string fresh=Path.Combine(stage,"programa");
                Directory.CreateDirectory(fresh);
                foreach(string item in ProgramFiles())File.WriteAllBytes(Path.Combine(fresh,item.Substring(9)),Resource(item));
                foreach(string item in ProgramFiles())if(!File.Exists(Path.Combine(fresh,item.Substring(9))))throw new Problem("A instalação está incompleta.");
                change.TakeOut(program,Path.Combine(copy,"programa"));
                change.PutIn(fresh,program);
                if(!own && paired && !Exists(Saved(dir)))change.PutIn(asar,Saved(dir));
                if(!own && !paired)change.PutIn(asar,backup);
                change.Write(asar,OwnLoader(main,paired?patcher:null));
            });
        }
        public void Remove(){
            Run((change,stage,copy)=>{
                foreach(string dir in AllApps().ToArray()){
                    CheckPath(dir);
                    if(!Owns(dir))continue;
                    string backup=Path.Combine(dir,"_app.asar");
                    if(!File.Exists(backup))throw new Problem("Falta a cópia original do Discord.");
                    string asar=Path.Combine(dir,"app.asar");
                    bool paired=Read(dir).Next!=null;
                    var saved=Saved(dir);
                    if(paired && Exists(saved) && !VencordLoader(saved))throw new Problem("Não consegui validar a cópia do Vencord.");
                    if(paired && File.Exists(patcher)){
                        // Uma atualização do Discord pode copiar apenas o carregador combinado.
                        if(Exists(saved)){change.TakeOut(asar);change.PutIn(saved,asar);}
                        else change.Write(asar,PlainLoader(patcher));
                    }else{
                        change.TakeOut(asar);
                        change.PutIn(backup,asar);
                    }
                }
                if(File.Exists(Path.Combine(program,"altlive.txt")))change.TakeOut(program);
            });
        }
    }
}

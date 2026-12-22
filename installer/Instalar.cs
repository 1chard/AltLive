using System;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;
using System.Collections.Generic;
using System.Linq;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Diagnostics;
using System.Reflection;
using Dict=System.Collections.Generic.Dictionary<string,object>;

public static class Setup {
 static string here=AppDomain.CurrentDomain.BaseDirectory;
 static string root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"Vencord");
 static string local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
 static string dist {get{return Path.Combine(root,"dist");}}
 static string settings {get{return Path.Combine(root,"settings","settings.json");}}
 static string config {get{return Path.Combine(dist,"sala.json");}}
 static string supplied {get{return Path.Combine(here,"sala.json");}}
 static string title="CanalCast 0.0.1";
 static JavaScriptSerializer json=new JavaScriptSerializer(){MaxJsonLength=16000000};
 static void Check(bool ok,string reason){if(!ok)throw new Exception(reason);}
 static void NoLink(string path){if(File.Exists(path)||Directory.Exists(path))Check((File.GetAttributes(path)&FileAttributes.ReparsePoint)==0,"Pasta ou arquivo redirecionado. Operação cancelada.");}
 static bool Valid(string p){
    if(!File.Exists(p))return false;
    try{
      var x=json.Deserialize<Dict>(File.ReadAllText(p));
      return x.Count==3 && Regex.IsMatch((string)x["url"],@"\Ahttps://[a-z0-9]+\.supabase\.co\z") && Regex.IsMatch((string)x["key"],@"\Asb_publishable_[\w-]{16,}\z") && Regex.IsMatch((string)x["code"],@"\A[a-f0-9]{32}\z");
    }catch{return false;}
 }
 static Dict Child(Dict d,string k){
   if(!d.ContainsKey(k))d[k]=new Dict();
   var c=d[k] as Dict;Check(c!=null,"Formato de configuração do Vencord incompatível.");return c;
 }
 static void Closed(){
   foreach(string name in new[]{"Discord","DiscordPTB","DiscordCanary","Vesktop","VdoWindowAudio"})
     Check(Process.GetProcessesByName(name).Length==0,"Encerre o Discord pelo ícone ao lado do relógio, inclusive chamadas e transmissões, e tente de novo.");
 }
 static void Verify(){
   NoLink(root);NoLink(dist);NoLink(Path.GetDirectoryName(settings));NoLink(settings);NoLink(config);
   Check(File.Exists(Path.Combine(dist,"patcher.js"))&&File.Exists(Path.Combine(dist,"renderer.js"))&&File.Exists(settings),"Não encontrei o Vencord padrão. Instale pelo site vencord.dev, abra o Discord uma vez e feche pela bandeja.");
   string folder=Path.Combine(local,"Discord");
   Check(Directory.Exists(folder),"Discord Desktop Stable não encontrado.");
   var app=Directory.GetDirectories(folder,"app-*").Where(p=>File.Exists(Path.Combine(p,"resources","app.asar"))).OrderByDescending(p=>{Version v;return Version.TryParse(Path.GetFileName(p).Substring(4),out v)?v:new Version();}).FirstOrDefault();
   Check(app!=null,"Não encontrei o carregador do Discord.");
   string asar=Path.Combine(app,"resources","app.asar");
   Check(new FileInfo(asar).Length<65536 && File.ReadAllText(asar).Replace(@"\\",@"\").Replace('/','\\').IndexOf(Path.Combine(dist,"patcher.js"),StringComparison.OrdinalIgnoreCase)>=0,"O Discord não carrega o Vencord desta pasta. Use a instalação padrão do Vencord. Nenhum arquivo foi trocado.");
 }
 static void Load(string destination){
   Directory.CreateDirectory(destination);
   using(var zip=new ZipArchive(Assembly.GetExecutingAssembly().GetManifestResourceStream("payload"))){
     foreach(var entry in zip.Entries){
       Check(entry.FullName==entry.Name && Regex.IsMatch(entry.Name,@"^[a-zA-Z0-9_.-]+$") && entry.Name!="sala.json","Pacote inválido.");
       entry.ExtractToFile(Path.Combine(destination,entry.Name));
     }
   }
   foreach(string file in new[]{"patcher.js","renderer.js","preload.js","vdo-audio.js","VdoWindowAudio.exe","renderer.css","package.json"})
     Check(new FileInfo(Path.Combine(destination,file)).Length>0,"Compilação incompleta.");
 }
 static string Backup(){return Path.Combine(root,"VdoBackup-"+DateTime.UtcNow.ToString("yyyyMMddHHmmssfff")+"-"+Guid.NewGuid().ToString("N").Substring(0,6));}
 static string Last(){return Directory.GetDirectories(root,"VdoBackup-*").OrderByDescending(s=>s).FirstOrDefault(s=>File.Exists(Path.Combine(s,"ativo")));}
 static void Change(bool undo,string input){
   string backup=undo?Last():Backup();
   Check(backup!=null,"Nenhum backup ativo deste instalador.");
   NoLink(backup);
   string saved=Path.Combine(backup,"dist"), oldSettings=Path.Combine(backup,"settings.json"), marker=Path.Combine(backup,"ativo");
   NoLink(saved);NoLink(oldSettings);NoLink(marker);
   var now=json.Deserialize<Dict>(File.ReadAllText(settings));
   var plugins=Child(now,"plugins");
   string stage=Path.Combine(root,"VdoStage-"+Guid.NewGuid().ToString("N"));
   Directory.CreateDirectory(stage);
   string next=undo?saved:Path.Combine(stage,"dist");
   string previous=undo?Path.Combine(stage,"dist"):saved;
   if(undo){
      Check(File.Exists(Path.Combine(saved,"patcher.js"))&&File.Exists(oldSettings),"Backup incompleto.");
      var prior=Child(json.Deserialize<Dict>(File.ReadAllText(oldSettings)),"plugins");
      foreach(string k in new[]{"ChatInputButtonAPI","CanalCast"}){
         if(prior.ContainsKey(k))plugins[k]=prior[k];else plugins.Remove(k);
      }
   }else{
      Check(Valid(input),"sala.json inválido. Peça o ZIP configurado ao administrador.");
      Load(next);
      File.Copy(input,Path.Combine(next,"sala.json"));
      foreach(string k in new[]{"ChatInputButtonAPI","CanalCast"})Child(plugins,k)["enabled"]=true;
      Directory.CreateDirectory(backup);File.Copy(settings,oldSettings);
   }
   string temp=Path.Combine(stage,"settings.new"),old=Path.Combine(stage,"settings.previous");
   File.WriteAllText(temp,json.Serialize(now),new UTF8Encoding(false));
   Closed();
   Directory.Move(dist,previous);
   bool moved=false,configured=false;
   try{
      Directory.Move(next,dist);moved=true;
      File.Replace(temp,settings,old);configured=true;
      if(undo) File.Move(marker,Path.Combine(backup,"restaurado"));
      else File.WriteAllText(marker,"0.0.1");
   }catch{
      if(configured)File.Replace(old,settings,null);
      if(moved)Directory.Move(dist,next);
      Directory.Move(previous,dist);throw;
   }
   if(undo)Directory.Move(stage,Path.Combine(backup,"versao-retirada"));
   else {try{File.Delete(old);Directory.Delete(stage);}catch{}}
 }
 static void Pack(string filename){
   Check(Valid(config),"O arquivo sala.json instalado não é válido.");
   using(var file=File.Open(filename,FileMode.CreateNew,FileAccess.Write))
   using(var zip=new ZipArchive(file,ZipArchiveMode.Create)){
     zip.CreateEntryFromFile(Assembly.GetExecutingAssembly().Location,"Instalar.exe");
     zip.CreateEntryFromFile(config,"sala.json");
     foreach(string f in new[]{"LEIA-ME.txt","LICENSE","Restaurar.cmd"})
        if(File.Exists(Path.Combine(here,f)))zip.CreateEntryFromFile(Path.Combine(here,f),f);
   }
 }
 static bool Yes(string m){return MessageBox.Show(m,title,MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.Yes;}
 [STAThread] public static int Main(string[] args){
 try{
    string op=args.Length==0?"install":args[0];
    if(op=="group"){
       if(!Yes("Criar um ZIP privado usando o sala.json instalado neste PC?\n\nQuem receber o ZIP terá o código de acesso ao grupo. Envie apenas a pessoas de confiança."))return 0;
       using(var box=new SaveFileDialog(){Filter="ZIP|*.zip",FileName="CanalCast-Grupo-"+DateTime.Now.ToString("yyyyMMdd-HHmmss")+".zip",OverwritePrompt=true}){
           if(box.ShowDialog()!=DialogResult.OK)return 0;
           Check(!File.Exists(box.FileName),"Escolha um nome novo para não sobrescrever outro pacote.");
           Pack(box.FileName);
       }
       MessageBox.Show("ZIP criado. Envie em privado e peça para extrair tudo antes de abrir Instalar.exe.",title);return 0;
    }
    Closed();Verify();
    bool undo=op=="restore";
    string input=config;
    if(!undo&&!Valid(config))input=supplied;
    if(!undo&&!Valid(input)){
       using(var box=new OpenFileDialog(){Title="Escolha o sala.json do seu grupo",Filter="Configuração|sala.json"}){
          if(box.ShowDialog()!=DialogResult.OK)return 0;
          input=box.FileName;
       }
    }
    if(!Yes(undo?"Restaurar a compilação anterior do Vencord e suas opções de plugin?":"Instalar CanalCast 0.0.1?\n\nO instalador salvará um backup e substituirá a compilação do Vencord. Outros plugins personalizados podem ficar indisponíveis. O áudio usa um auxiliar local opcional. Modificações do cliente são proibidas pelo Discord.\n\n"+(input==config?"Será mantido o grupo já configurado neste PC.":"Será usada a configuração de grupo fornecida.")))return 0;
    Change(undo,input);
    MessageBox.Show(undo?"Versão anterior restaurada. Abra o Discord.":"Instalado e ativado. Abra o Discord e clique em CanalCast acima do perfil ou no monitor na barra de mensagens.",title);return 0;
 }catch(Exception e){MessageBox.Show(e.Message,title,MessageBoxButtons.OK,MessageBoxIcon.Warning);return 1;}
 }
}

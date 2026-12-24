using System;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using System.Diagnostics;
using System.Threading;
using System.Drawing;
[assembly: AssemblyTitle("AltLive para Discord Desktop")]
[assembly: AssemblyProduct("AltLive Desktop")]
[assembly: AssemblyVersion("0.0.5.0")]
namespace AltLive {
    class Window:Form {
        readonly Setup setup;
        readonly Button install=new Button(),remove=new Button();
        public Window(){
            setup=new Setup(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData));
            Text="AltLive "+Setup.Version+" • Discord Desktop";
            Font=new Font("Segoe UI",10); ClientSize=new Size(550,310); StartPosition=FormStartPosition.CenterScreen;
            FormBorderStyle=FormBorderStyle.FixedDialog;MaximizeBox=false;
            Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            Controls.Add(new Label{Text="AltLive para Discord Desktop",Font=new Font("Segoe UI",18,FontStyle.Bold),Left=26,Top=22,Width=500,Height=44});
            Controls.Add(new Label{Text="Integra o painel ao Discord Stable para Windows. Feche o Discord pela bandeja antes de continuar.\n\nFunciona com ou sem Vencord. O AltLive guarda o carregador anterior e preserva seus plugins e temas. Se o plugin AltLive estiver ativo, ele será pausado enquanto usar esta integração.\n\nUse Desinstalar para restaurar a inicialização anterior.",Left=28,Top=78,Width=492,Height=160});
            install.SetBounds(26,248,210,40);remove.SetBounds(246,248,130,40);
            install.BackColor=Color.FromArgb(76,81,199);install.ForeColor=Color.White;install.FlatStyle=FlatStyle.Flat;
            remove.Text="Desinstalar";
            var cancel=new Button{Text="Fechar"};cancel.SetBounds(386,248,130,40);cancel.Click+=(s,e)=>Close();
            install.Click+=(s,e)=>Run(true);remove.Click+=(s,e)=>Run(false);
            Controls.AddRange(new Control[]{install,remove,cancel});CancelButton=cancel;
            State();
        }
        void State(){remove.Enabled=setup.Installed;install.Text=remove.Enabled?"Atualizar ou reparar":"Instalar";}
        void Run(bool add){
            try{
                if(Process.GetProcessesByName("Discord").Length>0)throw new Problem("Feche o Discord pela bandeja e tente novamente.");
                if(add)setup.Install();else setup.Remove();
                State();MessageBox.Show(this,add?"Instalação concluída. Abra o Discord normalmente.":"Versão nativa desinstalada. Abra o Discord normalmente.",Text);
            }catch(Exception e){MessageBox.Show(this,e.Message,Text,MessageBoxButtons.OK,MessageBoxIcon.Warning);}
        }
    }
    class Program {
        [STAThread] public static int Main(string[] args){
            bool first;
            using(new Mutex(true,"AltLive-Desktop-Setup",out first)){
                if(!first)return 3;
                if(args.Length>0){
                    if(args.Length!=1 || (args[0]!="--install" && args[0]!="--uninstall"))return 64;
                    if(Process.GetProcessesByName("Discord").Length>0)return 2;
                    try{
                        var setup=new Setup(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData));
                        if(args[0]=="--install")setup.Install();
                        else {if(!setup.Installed)return 4;setup.Remove();}
                        return 0;
                    }catch(Exception){return 1;}
                }
                Application.EnableVisualStyles();
                try{Application.Run(new Window());}catch(Exception e){MessageBox.Show(e.Message,"AltLive");return 1;}
                return 0;
            }
        }
    }
}

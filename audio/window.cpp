#define NOMINMAX
#include <windows.h>
#include <tlhelp32.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <audioclientactivationparams.h>
#include <wrl.h>
#include <vector>
#include <map>
#include <string>
#include <cwctype>
using namespace Microsoft::WRL;
struct Ready final: RuntimeClass<RuntimeClassFlags<ClassicCom>, IActivateAudioInterfaceCompletionHandler, FtmBase>{
    HANDLE event=CreateEvent(nullptr,FALSE,FALSE,nullptr);
    ComPtr<IAudioClient> client;
    HRESULT hr=E_FAIL;
    HRESULT STDMETHODCALLTYPE ActivateCompleted(IActivateAudioInterfaceAsyncOperation* op) override {
        ComPtr<IUnknown> u;
        HRESULT result=E_FAIL;
        hr=op->GetActivateResult(&result,&u);
        if(SUCCEEDED(hr)) hr=FAILED(result)?result:u.As(&client);
        SetEvent(event);
        return S_OK;
    }
};
bool allowed(DWORD pid,DWORD host){
    // Reject Discord itself, its descendants and any parent whose subtree includes it.
    auto snap=CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS,0);
    if(snap==INVALID_HANDLE_VALUE)return false;
    PROCESSENTRY32W p{sizeof(p)};
    std::map<DWORD,DWORD> parent;
    std::map<DWORD,std::wstring> names;
    if(Process32FirstW(snap,&p))do{
        parent[p.th32ProcessID]=p.th32ParentProcessID;
        auto& name=names[p.th32ProcessID];name=p.szExeFile;
        for(auto& ch:name)ch=towlower(ch);
    }while(Process32NextW(snap,&p));
    CloseHandle(snap);
    if(!parent.count(pid)||!parent.count(host))return false;
    DWORD i=host;
    for(int n=0;i&&n<64;n++,i=parent[i])if(i==pid)return false;
    i=pid;
    for(int n=0;i&&n<64;n++,i=parent[i]){
        if(i==host||names[i].find(L"discord")!=std::wstring::npos||names[i]==L"vesktop.exe")return false;
    }
    for(auto& [d,name]:names)if(name.find(L"discord")!=std::wstring::npos||name==L"vesktop.exe"){
        i=d;
        for(int n=0;i&&n<64;n++,i=parent[i])if(i==pid)return false;
    }
    return true;
}
#define CHECK(x) if(FAILED(x))return __LINE__
int wmain(int argc,wchar_t** argv){
    if(argc==4 && wcscmp(argv[1],L"watch")==0){
        HWND window=(HWND)(uintptr_t)(DWORD)wcstoull(argv[2],nullptr,10);
        HANDLE parent=OpenProcess(SYNCHRONIZE,FALSE,wcstoul(argv[3],nullptr,10));
        if(!parent)return 1;
        int previous=-1;
        while(IsWindow(window)&&WaitForSingleObject(parent,400)==WAIT_TIMEOUT){
            int minimized=IsIconic(window)!=FALSE;
            if(previous==minimized)continue;
            DWORD written=0;
            if(!WriteFile(GetStdHandle(STD_OUTPUT_HANDLE),minimized?"1":"0",1,&written,nullptr))break;
            previous=minimized;
        }
        CloseHandle(parent);return 0;
    }
    if(argc!=3)return 1;
    HANDLE out=GetStdHandle(STD_OUTPUT_HANDLE);
    if(GetFileType(out)!=FILE_TYPE_PIPE)return 5;
    auto hwnd=(HWND)(uintptr_t)(DWORD)wcstoull(argv[1],nullptr,10);
    DWORD host=wcstoul(argv[2],nullptr,10), pid=0;
    const bool systemAudio=wcscmp(argv[1],L"screen")==0;
    if(systemAudio && host)pid=host;
    else if(!GetWindowThreadProcessId(hwnd,&pid)||!pid||!host||!allowed(pid,host))return 2;
    HANDLE parent=OpenProcess(SYNCHRONIZE,FALSE,host),target=OpenProcess(SYNCHRONIZE,FALSE,pid);
    if(!parent||!target)return 3;
    CHECK(CoInitializeEx(nullptr,COINIT_MULTITHREADED));
    auto ready=Make<Ready>();
    AUDIOCLIENT_ACTIVATION_PARAMS params{};
    params.ActivationType=AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK;
    params.ProcessLoopbackParams={pid,systemAudio?PROCESS_LOOPBACK_MODE_EXCLUDE_TARGET_PROCESS_TREE:PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE};
    PROPVARIANT pv{};pv.vt=VT_BLOB;pv.blob={sizeof(params),(BYTE*)&params};
    ComPtr<IActivateAudioInterfaceAsyncOperation> op;
    CHECK(ActivateAudioInterfaceAsync(VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK,__uuidof(IAudioClient),&pv,ready.Get(),&op));
    if(WaitForSingleObject(ready->event,6000)!=WAIT_OBJECT_0||FAILED(ready->hr))return 4;
    auto client=ready->client;
    WAVEFORMATEX fmt{WAVE_FORMAT_PCM,2,48000,192000,4,16,0};
    CHECK(client->Initialize(AUDCLNT_SHAREMODE_SHARED,AUDCLNT_STREAMFLAGS_LOOPBACK|AUDCLNT_STREAMFLAGS_EVENTCALLBACK|AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM,200000,0,&fmt,nullptr));
    HANDLE waits[]={parent,target,CreateEvent(nullptr,FALSE,FALSE,nullptr)};
    CHECK(client->SetEventHandle(waits[2]));
    ComPtr<IAudioCaptureClient> capture;
    CHECK(client->GetService(IID_PPV_ARGS(&capture)));
    CHECK(client->Start());
    for(;;){
        auto result=WaitForMultipleObjects(3,waits,FALSE,250);
        DWORD owner=0;
        if(result<WAIT_OBJECT_0+2||result==WAIT_FAILED||(!systemAudio&&(!GetWindowThreadProcessId(hwnd,&owner)||owner!=pid)))break;
        UINT32 frames=0;
        CHECK(capture->GetNextPacketSize(&frames));
        while(frames){
            BYTE* data=nullptr;DWORD flags=0,written=0;
            CHECK(capture->GetBuffer(&data,&frames,&flags,nullptr,nullptr));
            std::vector<BYTE> silence;
            if(flags&AUDCLNT_BUFFERFLAGS_SILENT){silence.resize(frames*4);data=silence.data();}
            if(!WriteFile(out,data,frames*4,&written,nullptr)||written!=frames*4)return 6;
            CHECK(capture->ReleaseBuffer(frames));
            CHECK(capture->GetNextPacketSize(&frames));
        }
    }
    client->Stop();return 0;
}

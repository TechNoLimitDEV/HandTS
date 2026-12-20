// Portable Windows x64 console launcher. No installer or administrator rights.
typedef unsigned int U;
typedef unsigned short W;
typedef void *H;
typedef long long I64;
typedef struct { U cb; W *reserved,*desktop,*title; U fields[8]; W show,extra; void *data; H streams[3]; } Startup;
typedef struct { H process,thread; U pid,tid; } Proc;
_Static_assert(sizeof(Startup)==104,"Requires Windows x64 ABI");
extern U GetModuleFileNameW(H,W*,U);
extern U GetSystemDirectoryW(W*,U);
extern int SetCurrentDirectoryW(const W*);
extern int SetConsoleTitleW(const W*);
extern H GetStdHandle(U);
extern int WriteConsoleW(H,const W*,U,U*,H);
extern U GetFileAttributesW(const W*);
extern int DeleteFileW(const W*);
extern int CreateDirectoryW(const W*,H);
extern int MoveFileW(const W*,const W*);
extern int CreateProcessW(const W*,W*,H,H,int,U,H,const W*,Startup*,Proc*);
extern U WaitForSingleObject(H,U);
extern int GetExitCodeProcess(H,U*);
extern int CloseHandle(H);
extern H CreateFileW(const W*,U,U,H,U,U,H);
extern int ReadFile(H,void*,U,U*,H);
extern int MessageBoxW(H,const W*,const W*,U);
extern void ExitProcess(U);
extern int BCryptOpenAlgorithmProvider(H*,const W*,const W*,U);
extern int BCryptCreateHash(H,H*,void*,U,void*,U,U);
extern int BCryptHashData(H,void*,U,U);
extern int BCryptFinishHash(H,void*,U,U);
extern int BCryptDestroyHash(H);
extern int BCryptCloseAlgorithmProvider(H,U);
#define VER "44.13.3"
#define FILE_NAME "electron-v" VER "-win32-x64.zip"
#define DIR L"runtime-" VER
#define EXE DIR L"\\electron.exe"
#define URL L"https://github.com/electron/electron/releases/download/v" VER "/"
#define CURL L" -q --fail --location --proto =https --proto-redir =https --retry 2 --connect-timeout 25 --progress-bar -o "
#define INVALID ((H)(I64)-1)
static W root[1024],sys[1024],path[2048],args[4096],temp[128];
static unsigned char block[65536],digest[32];
static char sums[131073];
static Startup si;
static Proc proc;
static const W title[]=L"HandTS 0.1.1";
static U length(const W *p){U n=0;while(p[n])n++;return n;}
static void append(W *p,const W *s){p+=length(p);while((*p++=*s++)){}}
static void say(const W *msg){U n;WriteConsoleW(GetStdHandle((U)-11),msg,length(msg),&n,0);}
static void fail(const W *msg){MessageBoxW(0,msg,title,16);ExitProcess(1);}
static int exists(const W *file){return GetFileAttributesW(file)!=0xffffffffu;}
static int run(const W *base,const W *exe,const W *params,int wait){
    path[0]=args[0]=0;append(path,base);append(path,L"\\");append(path,exe);
    append(args,L"\"");append(args,path);append(args,L"\"");append(args,params);
    si.cb=sizeof(si);
    if(!CreateProcessW(path,args,0,0,0,wait?0:0x08000000,0,root,&si,&proc))return 0;
    CloseHandle(proc.thread);
    U status=0;
    if(wait){WaitForSingleObject(proc.process,0xffffffffu);if(!GetExitCodeProcess(proc.process,&status))status=1;}
    CloseHandle(proc.process);
    return status==0;
}
static H openfile(const W *file){return CreateFileW(file,0x80000000u,1,0,3,0x80,0);}
static int verify(void){
    U n=0;H file=openfile(L"HandTS-sums.txt");
    if(file==INVALID)return 0;
    int ok=ReadFile(file,sums,sizeof(sums)-1,&n,0);CloseHandle(file);
    if(!ok||n<65)return 0;
    const char *name=FILE_NAME;
    const char *hash=0;
    for(char *row=sums;*row;){
        char *end=row;while(*end&&*end!='\n')end++;
        if(end-row>65){
            char *q=row+64;
            while(*q==' '||*q=='*'||*q=='\t')q++;
            U j=0;while(name[j]&&name[j]==q[j])j++;
            if(!name[j]&&(q+j==end||q[j]=='\r')){hash=row;break;}
        }
        row=*end?end+1:end;
    }
    if(!hash)return 0;
    H alg=0,h=0;
    if(BCryptOpenAlgorithmProvider(&alg,L"SHA256",0,0))return 0;
    if(BCryptCreateHash(alg,&h,0,0,0,0,0))return 0;
    file=openfile(L"HandTS-runtime.zip");if(file==INVALID)return 0;
    for(;;){
        if(!ReadFile(file,block,sizeof(block),&n,0)){ok=0;break;}
        if(!n)break;
        if(BCryptHashData(h,block,n,0)){ok=0;break;}
    }
    CloseHandle(file);
    if(BCryptFinishHash(h,digest,32,0))ok=0;
    BCryptDestroyHash(h);BCryptCloseAlgorithmProvider(alg,0);
    for(U j=0;j<64;j++){
        U b=(digest[j/2]>>((j%2)?0:4))&15;
        if("0123456789abcdef"[b]!=hash[j])return 0;
    }
    return ok;
}
extern U GetCurrentProcessId(void);
void start(void){
    SetConsoleTitleW(title);
    U n=GetModuleFileNameW(0,root,1024);
    if(!n||n>=1024)fail(L"Слишком длинный путь к HandTS.");
    while(n&&root[n-1]!='\\')n--;
    if(n<2)fail(L"Не удалось определить папку HandTS.");
    root[n-1]=0;
    if(!SetCurrentDirectoryW(root)||!exists(L"package.json")||!exists(L"src\\main.cjs")||!exists(L"models\\A_Classic.glb"))
        fail(L"Распакуйте весь архив HandTS и запустите HandTS.exe из папки с моделями.");
    if(!exists(EXE)){
        n=GetSystemDirectoryW(sys,1024);
        if(!n||n>=1024)fail(L"Не найдена системная папка Windows.");
        H lock=CreateFileW(L"HandTS.setup.lock",0x40000000,0,0,2,0x04000000,0);
        if(lock==INVALID)fail(L"Установка уже идёт или нет прав записи. Распакуйте архив в свою папку Документы.");
        say(L"HandTS   /   1 из 3    Загрузка Electron " VER " с GitHub\r\n");
        if(!run(sys,L"curl.exe",CURL L"HandTS-sums.txt " URL L"SHASUMS256.txt",1)||
           !run(sys,L"curl.exe",CURL L"HandTS-runtime.zip " URL FILE_NAME,1))
            fail(L"Загрузка не удалась. Проверьте доступ к github.com и наличие curl.exe в Windows. Затем запустите HandTS снова.");
        say(L"2 из 3    Проверка SHA-256\r\n");
        if(!verify()){DeleteFileW(L"HandTS-runtime.zip");fail(L"Не удалось проверить архив Electron. Установка остановлена.");}
        U id=GetCurrentProcessId();append(temp,L"HandTS-tmp-");n=length(temp);
        do{temp[n++]=(W)('0'+id%10);id/=10;}while(id);
        if(!CreateDirectoryW(temp,0))fail(L"Не удалось создать временную папку. Проверьте права записи.");
        W tar[192]=L" -xf HandTS-runtime.zip -C ";append(tar,temp);
        say(L"3 из 3    Распаковка Electron\r\n");
        if(!run(sys,L"tar.exe",tar,1)||!MoveFileW(temp,DIR)||!exists(EXE))
            fail(L"Ошибка распаковки. Проверьте свободное место, наличие tar.exe и папку runtime-" VER ".");
        DeleteFileW(L"HandTS-sums.txt");DeleteFileW(L"HandTS-runtime.zip");CloseHandle(lock);
    }
    say(L"Запуск HandTS…\r\n");
    if(!run(root,EXE,L" .",0))fail(L"Не удалось открыть Electron. Распакуйте HandTS в новую папку и повторите запуск.");
    ExitProcess(0);
}

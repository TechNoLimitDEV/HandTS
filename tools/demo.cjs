'use strict'
const fs=require('node:fs'),path=require('node:path')
const base=path.resolve(__dirname,'..')
const text=p=>fs.readFileSync(path.join(base,p),'utf8')
const lite=process.argv.includes('--lite')
const embed={}
for(const dir of ['models','assets']){
  for(const file of fs.readdirSync(path.join(base,dir))){
    if(!/\.(jpg|glb)$/.test(file))continue
    if(lite&&!/(_Lite\.glb|-(256|512)\.jpg)$/.test(file))continue
    const name=dir+'/'+file
    embed[name]=fs.readFileSync(path.join(base,name)).toString('base64')
  }
}
const arg=process.argv.slice(2).find(a=>a!=='--lite')
const ref=arg?'data:image/webp;base64,'+fs.readFileSync(arg).toString('base64'):null
let html=text('index.html').replace("script-src 'self'","script-src 'unsafe-inline'")
 .replace('<link rel="stylesheet" href="src/style.css">',()=>'<style>'+text('src/style.css')+'</style>')
 .replace('<body>',()=>'<body><script>window.embedded='+JSON.stringify(embed)+';window.localReference='+JSON.stringify(ref)+'</script>')
 .replace(/<script src="([^"]+)"><\/script>/g,(_,file)=>'<script>'+text(file)+'</script>')
if(lite){
  html=html.replace(/<option selected>1024<\/option>.*?<option>4000<\/option>/,'')
   .replace("String(read('quality',1024))","String(read('quality',512)<=512?read('quality',512):512)")
   .replaceAll("handts.v1.","handts.lite.v1.")
}
fs.mkdirSync(path.join(base,'dist'),{recursive:true})
fs.writeFileSync(path.join(base,lite?'dist/HandTS-Lite.html':'dist/HandTS.html'),html)

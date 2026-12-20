'use strict'
const fs=require('node:fs'),path=require('node:path')
const base=path.resolve(__dirname,'..')
const text=p=>fs.readFileSync(path.join(base,p),'utf8')
const embed={}
for(const dir of ['models','assets']){
  for(const file of fs.readdirSync(path.join(base,dir))){
    if(!/\.(jpg|glb)$/.test(file))continue
    const name=dir+'/'+file
    embed[name]=fs.readFileSync(path.join(base,name)).toString('base64')
  }
}
const ref=process.argv[2]?'data:image/webp;base64,'+fs.readFileSync(process.argv[2]).toString('base64'):null
const html=text('index.html').replace("script-src 'self'","script-src 'unsafe-inline'")
 .replace('<link rel="stylesheet" href="src/style.css">',()=>'<style>'+text('src/style.css')+'</style>')
 .replace('<body>',()=>'<body><script>window.embedded='+JSON.stringify(embed)+';window.localReference='+JSON.stringify(ref)+'</script>')
 .replace(/<script src="([^"]+)"><\/script>/g,(_,file)=>'<script>'+text(file)+'</script>')
fs.mkdirSync(path.join(base,'dist'),{recursive:true})
fs.writeFileSync(path.join(base,'dist','HandTS.html'),html)

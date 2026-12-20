'use strict'
const http=require('node:http')
let lastRequest=0
function readControls(port){
  return new Promise((resolve,reject)=>{
    if(!Number.isInteger(port)||port<1||port>65535)return reject(Error('Проверьте порт'))
    if(Date.now()-lastRequest<500)return reject(Error('Слишком частый запрос'))
    lastRequest=Date.now()
    const req=http.get({hostname:'127.0.0.1',port,path:'/API/CABCONTROLS',headers:{Host:'localhost:'+port}},res=>{
      if(res.statusCode!==200){res.resume();return reject(Error('HTTP '+res.statusCode))}
      let raw=''
      res.setEncoding('utf8');res.on('error',reject)
      res.on('data',data=>{raw+=data;if(raw.length>2000000)req.destroy(Error('Ответ слишком большой'))})
      res.on('end',()=>{try{resolve(JSON.parse(raw))}catch{reject(Error('Неверный JSON'))}})
    })
    req.on('error',reject);req.setTimeout(1700,()=>req.destroy(Error('Нет ответа')))
  })
}
module.exports=readControls

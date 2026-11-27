import http from 'node:http';
import {readFile} from 'node:fs/promises';
const types={html:'text/html',css:'text/css',js:'text/javascript',webmanifest:'application/manifest+json',png:'image/png'};
const server=http.createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
 const type=types[path.split('.').pop()];
 if(!type || !/^[\w.-]+$/.test(path)){res.writeHead(404).end();return}
 try{const data=await readFile(new URL(path,import.meta.url));res.writeHead(200,{'Content-Type':type}).end(data)}
 catch{res.writeHead(404).end()}
});
server.listen(Number(process.env.PORT)||8787,'127.0.0.1',()=>console.log('NAR Studio at http://127.0.0.1:'+server.address().port));

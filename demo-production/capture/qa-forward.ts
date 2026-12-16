import {createServer,connect} from 'node:net';
for(const [port,host,target] of [[5173,'pwa',8080],[5174,'web',5174],[18081,'keycloak',8080]] as const){
  createServer(client=>{
    const upstream=connect(target,host);
    client.on('error',()=>upstream.destroy());
    upstream.on('error',()=>client.destroy());
    client.pipe(upstream).pipe(client);
  }).listen(port,'127.0.0.1');
}

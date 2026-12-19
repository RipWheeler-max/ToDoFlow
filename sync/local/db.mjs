import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
export function database(path=':memory:'){
  const db=new DatabaseSync(path);
  db.exec(readFileSync(new URL('../drizzle/0000_workspace.sql',import.meta.url),'utf8'));
  return {
    close:()=>db.close(),
    prepare(sql){
      const q=db.prepare(sql);
      return {first:async()=>q.get()??null,bind(...args){
        const params=Object.fromEntries(args.map((v,i)=>['?'+(i+1),v]));
        return {run:async()=>({meta:q.run(params)})};
      }};
    }
  };
}

import ts from 'typescript'
import {mkdirSync,readFileSync,writeFileSync,copyFileSync} from 'node:fs'
mkdirSync('src-tauri/agent',{recursive:true})
for(const path of ['src/model.ts','src/compat/workspace.ts']){
 const text=readFileSync(path,'utf8').replace('./compat/workspace.ts','./workspace.mjs')
 const code=ts.transpileModule(text,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
 writeFileSync('src-tauri/agent/'+path.split('/').pop().replace('.ts','.mjs'),code)
}
copyFileSync('agent/stdio.mjs','src-tauri/agent/stdio.mjs')
copyFileSync('agent/connect.mjs','src-tauri/agent/connect.mjs')

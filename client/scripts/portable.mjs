import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
const html=readFileSync('dist/index.html','utf8')
const script=html.match(/src="(\/assets\/[a-zA-Z0-9_-]+\.js)"/)[1]
const sheet=html.match(/href="(\/assets\/[a-zA-Z0-9_-]+\.css)"/)[1]
const js=readFileSync(join('dist',script),'utf8')
const css=readFileSync(join('dist',sheet),'utf8')
const icon='data:image/png;base64,'+readFileSync('dist/icon.png','base64')
const meta='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:; connect-src \'none\'; base-uri \'none\'; form-action \'none\'">'
const out=html.replace('<html ','<html data-offline ').replace('<head>','<head>'+meta)
 .replace(/<link rel="(?:manifest|apple-touch-icon)"[^>]*>/g,'')
 .replace(/<script [^>]*><\/script>/,()=>'<script type="module">'+js.replaceAll('/icon.png',icon).replace(/<\/script/ig,'<\\/script')+'</script>')
 .replace(/<link rel="stylesheet"[^>]*>/,()=>'<style>'+css+'</style>')
 .replace('href="/icon.png"','href="'+icon+'"')
if(!out.includes('ToDoFlow-Next-portable')||out.includes('src="/assets/')||out.includes('href="/assets/'))throw Error('Incomplete inline bundle')
const output=process.argv[2]||'dist/ToDoFlow-Next.html'
writeFileSync(output,out)
console.log('Portable build',output,Buffer.byteLength(out))

export type Platform='win'|'mac'|'apk'
export type Release={version:string;github:boolean}
const version=/^(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})$/
const file=(v:string,p:Platform)=>p==='win'?'ToDoFlow-Windows-x64-'+v+'.zip':p==='mac'?'ToDoFlow-macOS-arm64-'+v+'.zip':'ToDoFlow-Android-'+v+'.apk'
const filePattern=(p:Platform)=>p==='win'?/^ToDoFlow-Windows-x64-((?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5}))\.zip$/:
 p==='mac'?/^ToDoFlow-macOS-arm64-((?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5}))\.zip$/:
 /^ToDoFlow-Android-((?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5}))\.apk$/
export function compare(a:string,b:string){
 const left=a.split('.').map(Number),right=b.split('.').map(Number)
 return left[0]-right[0]||left[1]-right[1]||left[2]-right[2]
}
export function latest(site:any,github:any,platform:Platform):Release|null{
 const pkg=site?.packages?.[platform]
 let best:Release|null=null
 if(typeof site?.version==='string'&&version.test(site.version)&&pkg?.file===file(site.version,platform)&&
    Number.isSafeInteger(pkg.size)&&pkg.size>0&&/^[0-9a-f]{64}$/i.test(pkg.sha256))best={version:site.version,github:false}
 if(Array.isArray(github))for(const r of github){
   if(r?.draft!==false||!r.published_at||typeof r.tag_name!=='string'||!Array.isArray(r.assets))continue
   if(!/^v?\d+\.\d+\.\d+(?:-preview\.\d+)?$/.test(r.tag_name))continue
   const pattern=filePattern(platform)
   for(const a of r.assets){
     if(a?.state!=='uploaded'||!(a.size>0)||typeof a.name!=='string')continue
     const v=pattern.exec(a.name)?.[1]
     if(!v||!version.test(v)||best&&compare(best.version,v)>=0)continue
     best={version:v,github:true}
   }
 }
 return best
}
export function notifyFor(release:Release|null,current:string,skip:string,manual:boolean){
 return !!release&&compare(release.version,current)>0&&(manual||skip!==release.version)
}

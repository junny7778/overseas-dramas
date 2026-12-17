import {shallowRef} from 'vue';
function read(){const hash=window.location.hash.slice(1)||'/dramas';const [path,query='']=hash.split('?');return{path:path||'/dramas',query:new URLSearchParams(query)};}
export const locationState=shallowRef(read());
type NavigationGuard=(nextPath:string)=>Promise<void>;
const guards=new Set<NavigationGuard>();
export function beforeNavigate(guard:NavigationGuard){guards.add(guard);return()=>guards.delete(guard);}
let navigationGeneration=0;
async function syncLocation(){
 const generation=++navigationGeneration,next=read();
 try{for(const guard of guards)await guard(next.path);}
 catch{if(generation===navigationGeneration){const previous=locationState.value;history.replaceState(null,'','#'+previous.path+(previous.query.size?'?'+previous.query:''));}return;}
 if(generation===navigationGeneration)locationState.value=next;
}
window.addEventListener('hashchange',()=>{void syncLocation();});
export function navigateTo(path:string,query?:URLSearchParams|Record<string,string>){const params=query instanceof URLSearchParams?query:new URLSearchParams(query);const next=path+(params.size?'?'+params:'');if(window.location.hash.slice(1)===next)locationState.value=read();else window.location.hash=next;}
export function routeParts(){return locationState.value.path.split('/').filter(Boolean).map(decodeURIComponent);}

import {request,token} from './components/cloudApi.mjs';
import {openStudyDb} from './storage/db.js';
import {createIdbBackend} from './storage/backends/idbBackend.js';
import {createBackupBlob,isEmptySummary} from './storage/backup/core.js';

export const cloud = {user:null, running:false, state:{label:'Conectando…'}};
const listeners=new Set();
export function subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)}
function report(label,extra={}){
  cloud.state={label,...extra};
  listeners.forEach(fn=>fn());
}
export function accountStorage(id){
  const prefix='safad:'+id+':';
  return {
    getItem:k=>localStorage.getItem(prefix+k),
    setItem:(k,v)=>localStorage.setItem(prefix+k,v),
    removeItem:k=>localStorage.removeItem(prefix+k)
  };
}
async function encode(blob){
  if(blob.size>3*1024*1024) throw new Error('La copia supera 3 MiB');
  const bytes=new Uint8Array(await blob.arrayBuffer());
  let raw='';
  for(let i=0;i<bytes.length;i+=8192) raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(raw);
}
export function setupSync(p,store,storage){
  const backup=p.backup;
  let base=JSON.parse(storage.getItem('sync.v1')||'null');
  let pending, timer, lastInput=0, changed=0;
  const save=(copy,hash)=>{
    base={version:copy.version,date:copy.date,hash};
    storage.setItem('sync.v1',JSON.stringify(base));
  };
  function editing(){
    return cloud.running || Date.now()-lastInput<4000 || document.querySelector('[role=dialog]') ||
      document.activeElement?.matches('input,textarea,select,[contenteditable=true]');
  }
  async function apply(blob,copy,initial){
    const parsed=await backup.read(blob);
    if(!initial && editing() && !cloud.resolving) return report('Actualización pendiente');
    const before=changed;
    document.body.inert=true;
    try {
      const current=await backup.exportBlob();
      if(!initial && (before!==changed || (!cloud.resolving && current.hash!==base?.hash))) {
        return report('Revisar cambios',{conflict:copy});
      }
      await p.replaceEverything(b=>b.apply(parsed));
      save(copy,(await backup.exportBlob()).hash);
      location.reload();
      await new Promise(()=>{});
    } finally {document.body.inert=false}
  }
  async function cycle(initial,choice){
    if(navigator.onLine===false) {
      if(initial && !base) throw new Error('Sin conexión');
      return report('Sin conexión');
    }
    if(p.status.get().writeFailing) return report('Error de guardado local');
    const access=await token();
    const remote=await request(access,undefined,true);
    const local=await backup.exportBlob();
    if(!local.hash) throw new Error('Falta la huella local');
    if(!base && initial && !remote.version && isEmptySummary(local.summary)){
      const copyGuest=sessionStorage.getItem('copyGuest')==='yes';
      sessionStorage.removeItem('copyGuest');
      if(copyGuest){
        const db=await openStudyDb({name:'safad'});
        let guest;
        try {guest=await createBackupBlob(createIdbBackend(db),{});} finally {db.close()}
        return apply(guest,remote,true);
      }
    }
    sessionStorage.removeItem('copyGuest');
    const newer=remote.version!==(base?.version??null);
    const dirty=base && base.hash!==local.hash;
    if(newer){
      if(choice && remote.version!==cloud.state.conflict?.version) choice=null;
      if((dirty || (!base && (!initial || !isEmptySummary(local.summary)))) && !choice) return report('Revisar cambios',{conflict:remote});
      if(choice!=='local'){
        if(!remote.version) return report('Copia no disponible');
        if(!initial && !choice && editing()) return report('Actualización pendiente');
        const copy=await request(access);
        if(copy.version!==remote.version) return report('Actualización pendiente');
        const blob=new Blob([Uint8Array.from(atob(copy.data),c=>c.charCodeAt(0))],{type:'application/gzip'});
        return apply(blob,copy,initial);
      }
    }
    if(!base || dirty || !base.version || choice==='local'){
      const revision=changed;
      report('Guardando…');
      const copy=await request(access,{version:remote.version,data:await encode(local.blob)});
      save(copy,local.hash);
      if(changed!==revision) return report('Cambios pendientes');
    }
    report('Sincronizado',{date:base.date});
  }
  cloud.sync=(initial=false,choice)=>{
    if(pending) return pending;
    cloud.resolving=!!choice;
    pending=cycle(initial,choice).catch(e=>{
      if(initial && !base) throw e;
      report(e.status===401||e.code==='NotAuthorizedException'?'Sesión vencida':e.status===409?'Revisar cambios':e.message.includes('3 MiB')?e.message:'Pendiente de conexión');
    }).finally(()=>{pending=null;cloud.resolving=false});
    return pending;
  };
  cloud.start=()=>{
    for(const event of ['input','pointerdown','keydown']) window.addEventListener(event,()=>lastInput=Date.now(),true);
    store.onLocalChange(()=>{
      changed++;
      clearTimeout(timer);
      timer=setTimeout(()=>cloud.sync(),2200);
    });
    setInterval(()=>{if(!document.hidden) cloud.sync()},20000);
    window.addEventListener('online',()=>cloud.sync());
    window.addEventListener('offline',()=>report('Sin conexión'));
    window.addEventListener('focus',()=>cloud.sync());
    document.addEventListener('visibilitychange',()=>{if(!document.hidden) cloud.sync()});
  };
}

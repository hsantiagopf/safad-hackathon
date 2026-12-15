import React,{useEffect,useState,useSyncExternalStore} from 'react';
import {createPortal} from 'react-dom';
import {Cloud,CloudOff,UserRound,RefreshCw} from 'lucide-react';
import {Modal} from './Modal';
import {ClientId,cognito,login,logout,remember,token} from './cloudApi.mjs';
import {cloud,subscribe} from '../cloudSync';

const titles={login:'Iniciar sesión',signup:'Crear cuenta',verify:'Confirmar correo',forgot:'Recuperar contraseña',reset:'Restablecer contraseña',change:'Cambiar contraseña',profile:'Mi perfil'};
const field='mt-1.5 block w-full rounded-xl px-3 py-2.5 border border-border-strong bg-surface-base text-text-primary focus:ring-2 focus:ring-indigo-400';
const primary='rounded-xl py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 font-semibold text-white disabled:opacity-50 cursor-pointer';
const link='text-indigo-300 hover:text-indigo-200 font-medium cursor-pointer';
const stamp=date=>new Date(date).toLocaleString('es-CO',{dateStyle:'medium',timeStyle:'short'});
function Avatar({name}){
  return <span className="inline-flex items-center justify-center rounded-full w-8 h-8 shrink-0 bg-indigo-500/25 text-indigo-200 font-bold text-xs">{name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase()}</span>;
}

export function Account({running}){
  const user=cloud.user;
  const state=useSyncExternalStore(subscribe,()=>cloud.state);
  const [mode,setMode]=useState('');
  const [email,setEmail]=useState(user?.email||'');
  const [name,setName]=useState(user?.name||'');
  const [message,setMessage]=useState('');
  const [challenge,setChallenge]=useState(null);
  const [busy,setBusy]=useState(false);
  useEffect(()=>{cloud.running=running},[running]);
  function go(next,msg=''){setMode(next);setMessage(msg)}
  async function perform(fn){
    setBusy(true);setMessage('');
    try {await fn()}
    catch(e){
      if(e.code==='UserNotConfirmedException') go('verify','Solicita un nuevo código para confirmar tu correo.');
      else setMessage(e instanceof TypeError?'Comprueba tu conexión y vuelve a intentarlo.':e.message);
    } finally {setBusy(false)}
  }
  const params={ClientId,Username:email.trim()};
  async function submit(form){
    const password=form.get('password');
    const code=form.get('code')?.trim();
    if(mode==='signup'){
      await cognito('SignUp',{...params,Password:password,UserAttributes:[{Name:'name',Value:name.trim()}]});
      return go('verify','Enviamos un código a '+params.Username+'. Revisa también el correo no deseado.');
    }
    if(mode==='verify'){
      await cognito('ConfirmSignUp',{...params,ConfirmationCode:code});
      return go('login','Correo confirmado. Ya puedes iniciar sesión.');
    }
    if(mode==='forgot'){
      await cognito('ForgotPassword',params);
      return go('reset','Si el correo está registrado, recibirás un código.');
    }
    if(mode==='reset'){
      await cognito('ConfirmForgotPassword',{...params,ConfirmationCode:code,Password:password});
      return go('login','Contraseña actualizada.');
    }
    if(mode==='profile'){
      await cognito('UpdateUserAttributes',{AccessToken:await token(),UserAttributes:[{Name:'name',Value:name.trim()}]});
      user.name=name.trim();setMessage('Perfil actualizado.');return;
    }
    if(running) throw new Error('Pausa el temporizador antes de entrar.');
    const auth=await login(params.Username,password,mode==='change'?challenge:null);
    if(auth.ChallengeName==='NEW_PASSWORD_REQUIRED'){setChallenge(auth);return go('change')}
    if(!auth.AuthenticationResult) throw new Error('La cuenta requiere otra verificación.');
    await cloud.persistence.flush?.();
    if(form.has('copy')) sessionStorage.setItem('copyGuest','yes');
    else sessionStorage.removeItem('copyGuest');
    remember(auth.AuthenticationResult);
    location.reload();
  }
  async function resolve(which){
    if(running) return setMessage('Pausa el temporizador primero.');
    if(confirm(which==='local'?'¿Reemplazar la copia en AWS por los datos de este dispositivo?':'¿Restaurar la copia de AWS? Se guardará un punto de restauración local.')) await cloud.sync(false,which);
  }
  async function exit(){
    if(running) return setMessage('Pausa el temporizador primero.');
    await cloud.sync();
    if(!cloud.state.date && !confirm('Hay cambios pendientes. Quedarán en este navegador para la próxima sesión. ¿Salir?'))return;
    await logout();
  }
  const CloudIcon=state.date?Cloud:CloudOff;
  return <>
    {user?<button onClick={()=>{setName(user.name||'');go('profile')}} className="flex items-center gap-2 shrink-0 cursor-pointer text-xs" aria-label={'Mi perfil · '+state.label}>
      <CloudIcon size={16} className={state.date?'text-emerald-400':'text-amber-300'}/>
      <span className="hidden lg:inline text-text-secondary">{state.label}</span>
      <Avatar name={user.name||email}/>
    </button>:<div className="flex shrink-0 items-center gap-3 text-xs">
      <button className="text-text-primary font-semibold cursor-pointer" onClick={()=>go('login')}>Iniciar sesión</button>
      <button className="rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-2 font-semibold cursor-pointer" onClick={()=>go('signup')}>Crear cuenta</button>
    </div>}
    {mode&&createPortal(<Modal title={titles[mode]} icon={user?UserRound:Cloud} onClose={()=>{if(!busy)go('')}}>
      <form key={mode} onSubmit={e=>{e.preventDefault();const values=new FormData(e.currentTarget);perform(()=>submit(values))}}>
        <fieldset disabled={busy} className="flex flex-col gap-4 text-sm text-text-secondary min-w-0">
          {user?<div className="flex items-center gap-3"><Avatar name={user.name||email}/><span className="break-all">{email}</span></div>:
            <p>Sincroniza tu progreso entre dispositivos y activa el análisis con IA de organización, hábitos y planificación.</p>}
          {['signup','profile'].includes(mode)&&<label>Nombre<input className={field} autoComplete="name" required maxLength={60} pattern=".*\S.*" value={name} onChange={e=>setName(e.target.value)}/></label>}
          {!user&&<label>Correo electrónico<input type="email" className={field} autoComplete="username" required readOnly={['change','reset'].includes(mode)} value={email} onChange={e=>setEmail(e.target.value)}/></label>}
          {['verify','reset'].includes(mode)&&<label>Código del correo<input name="code" className={field} autoComplete="one-time-code" inputMode="numeric" required/></label>}
          {['signup','login','reset','change'].includes(mode)&&<label>{mode==='login'?'Contraseña':'Nueva contraseña'}<input required type="password" name="password" className={field} autoComplete={mode==='login'?'current-password':'new-password'} minLength={mode==='login'?1:12}/>
            {mode!=='login'&&<span className="block text-xs mt-2">Mínimo 12 caracteres con mayúscula, minúscula, número y símbolo.</span>}</label>}
          {['login','change'].includes(mode)&&<label className="flex items-start gap-2 text-xs"><input type="checkbox" name="copy"/>Copiar mis datos de invitado si la cuenta está vacía. La copia de invitado seguirá en este navegador.</label>}
          <button className={primary}>{busy?'Procesando…':user?'Guardar nombre':titles[mode]}</button>
          {message&&<p role="status" className="text-text-primary">{message}</p>}
          {user?<section className="border-t border-subtle pt-4 flex flex-col gap-3">
            <strong className="flex items-center gap-2 text-text-primary"><CloudIcon size={18}/>{state.label}</strong>
            <p className="text-xs">{state.date?'Último guardado en AWS · '+stamp(state.date):'La sincronización se reintentará automáticamente.'}</p>
            {state.conflict&&<><p>Hay cambios en ambos dispositivos. Copia de AWS del {stamp(state.conflict.date)}. Elige cuál conservar.</p>
              <button type="button" className={primary} onClick={()=>perform(()=>resolve('remote'))}>Usar copia de AWS</button>
              <button type="button" className={link} onClick={()=>perform(()=>resolve('local'))}>Conservar este dispositivo</button></>}
            <p className="text-xs">Copia automática de hasta 3 MiB. El temporizador en curso permanece en este dispositivo. La sesión dura hasta cerrar esta pestaña o salir.</p>
            <div className="flex justify-between"><button type="button" className={link} onClick={()=>perform(async()=>{
              await cloud.sync();
              if(cloud.state.label==='Actualización pendiente') setMessage('Cierra el perfil para aplicar los cambios al quedar inactivo.');
            })}><RefreshCw size={14} className="inline mr-1"/>Sincronizar</button>
            <button type="button" className="text-rose-300 cursor-pointer" onClick={()=>perform(exit)}>Cerrar sesión</button></div>
          </section>:<>
            {mode==='verify'&&<button type="button" className={link} onClick={()=>perform(async()=>{await cognito('ResendConfirmationCode',params);setMessage('Código reenviado.')})}>Reenviar código</button>}
            {mode==='login'&&<button type="button" className={link} onClick={()=>go('forgot')}>Olvidé mi contraseña</button>}
            <button type="button" className={link} onClick={()=>go(mode==='login'?'signup':'login')}>{mode==='login'?'Crear cuenta':'Volver a iniciar sesión'}</button>
          </>}
        </fieldset>
      </form>
    </Modal>,document.body)}
  </>;
}

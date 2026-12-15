export const ClientId = '7opovf4puslb1s7tcub7joifq3';
export const endpoint = 'https://gcshvbjcp5.execute-api.us-east-2.amazonaws.com/backup';
export const enabled = globalThis.location?.hostname === 'preview-i5ux--safad-hackathon.amplify.app';
const key = 'safad.session.v1';
const errors = {
  UsernameExistsException:'Este correo ya tiene una cuenta. Inicia sesión o recupera tu contraseña.',
  CodeMismatchException:'Código incorrecto. Revisa tu correo.',
  ExpiredCodeException:'El código venció. Solicita otro.',
  InvalidPasswordException:'Usa 12 caracteres, mayúscula, minúscula, número y símbolo.',
  NotAuthorizedException:'Revisa tus credenciales o vuelve a iniciar sesión.',
  UserNotConfirmedException:'Confirma tu correo antes de entrar.',
  LimitExceededException:'Demasiados intentos. Espera unos minutos.',
  InvalidParameterException:'Revisa el correo y los datos ingresados.',
  CodeDeliveryFailureException:'No se pudo enviar el código. Vuelve a intentarlo.'
};
export async function cognito(operation, params) {
  const res = await fetch('https://cognito-idp.us-east-2.amazonaws.com/', {
    method:'POST', headers:{'Content-Type':'application/x-amz-json-1.1','X-Amz-Target':'AWSCognitoIdentityProviderService.'+operation},
    body:JSON.stringify(params), signal:AbortSignal.timeout(15000)
  });
  const data = await res.json();
  if (!res.ok) {
    const code=data.__type?.split('#').pop();
    throw Object.assign(new Error(errors[code] || 'No se pudo completar la operación. Inténtalo de nuevo.'),{code});
  }
  return data;
}
export function login(email,password,challenge) {
  return challenge ? cognito('RespondToAuthChallenge',{
    ClientId, ChallengeName:'NEW_PASSWORD_REQUIRED', Session:challenge.Session,
    ChallengeResponses:{USERNAME:challenge.ChallengeParameters.USER_ID_FOR_SRP || email, NEW_PASSWORD:password}
  }) : cognito('InitiateAuth',{ClientId,AuthFlow:'USER_PASSWORD_AUTH',AuthParameters:{USERNAME:email,PASSWORD:password}});
}
export async function request(token,body,meta=false) {
  const res = await fetch(endpoint+(meta?'?meta=1':''), {
    method:body?'PUT':'GET', headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify(body), cache:'no-store',signal:AbortSignal.timeout(25000)
  });
  if (!res.ok) throw Object.assign(new Error(res.status===401?'Sesión vencida':res.status===409?'Cambios simultáneos':'No se pudo sincronizar'),{status:res.status});
  return res.json();
}
/** Análisis IA protegido (fase 5): el servidor deduce la cuenta del JWT y cachea por huella. */
export async function analyze(type, payload, fp) {
  const res = await fetch(endpoint.replace('/backup', '/ai'), {
    method: 'POST', headers: { Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, payload, fingerprint: fp, contract: 1 }), cache: 'no-store', signal: AbortSignal.timeout(30000)
  });
  if (!res.ok) throw Object.assign(new Error(res.status === 429 ? 'Límite de IA alcanzado' : 'IA no disponible'), { status: res.status });
  return res.json();
}
export function remember(auth) {
  sessionStorage.setItem(key,JSON.stringify({access:auth.AccessToken, refresh:auth.RefreshToken, until:Date.now()+auth.ExpiresIn*1000}));
}
export function forget(){ sessionStorage.removeItem(key); sessionStorage.removeItem('copyGuest'); }
let refreshing;
export async function token(){
  const s=JSON.parse(sessionStorage.getItem(key));
  if (!s) throw new Error('Sesión cerrada');
  if (s.until>Date.now()+60000) return s.access;
  if (!refreshing) refreshing=cognito('InitiateAuth',{ClientId,AuthFlow:'REFRESH_TOKEN_AUTH',AuthParameters:{REFRESH_TOKEN:s.refresh}})
    .then(({AuthenticationResult:a})=>{
      if(JSON.parse(sessionStorage.getItem(key))?.refresh!==s.refresh) throw new Error('Sesión cerrada');
      remember({...a,RefreshToken:s.refresh}); return a.AccessToken;
    }).finally(()=>{refreshing=null});
  return refreshing;
}
export async function identity(){
  if(!enabled || !sessionStorage.getItem(key)) return null;
  const {UserAttributes}=await cognito('GetUser',{AccessToken:await token()});
  return Object.fromEntries(UserAttributes.map(a=>[a.Name,a.Value]));
}
export async function logout(){
  const s=JSON.parse(sessionStorage.getItem(key));
  forget();
  if(s?.refresh) await cognito('RevokeToken',{ClientId,Token:s.refresh}).catch(()=>{});
  location.reload();
}

import {useState} from 'react';
export const label=(x:any)=>x.name??x.full_name??x.registration_number;
const useError=()=>{const [err,set]=useState('');return {err,on:{onInvalid:(e:any)=>{e.preventDefault();set(e.currentTarget.validationMessage)},onInput:()=>set('')}}};
export function Field({text,...p}:any){const {err,on}=useError();return <label>{text}<input required {...on} {...p} aria-invalid={!!err}/>{err&&<small className="error">{err}</small>}</label>}
export function Pick({text,list,all,...p}:any){const {err,on}=useError();return <label>{text}<select required={!all} {...on} {...p} aria-invalid={!!err}><option value="">{all??'Choose'}</option>{list.map((x:any)=><option key={x.id} value={x.id}>{label(x)}</option>)}</select>{err&&<small className="error">{err}</small>}</label>}
export const ask=(text:string)=>new Promise<boolean>(done=>{const d=document.createElement('dialog');d.innerHTML='<form method="dialog"><p></p><button class="plain" value="">Cancel</button> <button value="yes">Confirm</button></form>';d.querySelector('p')!.textContent=text;d.onclose=()=>{done(d.returnValue==='yes');d.remove()};document.body.append(d);d.showModal()});
export function Settings({sb,perms,safe,say,signOut}:any){
 return <><form className="panel grid" onSubmit={e=>{e.preventDefault();const f=e.currentTarget,password=String(new FormData(f).get('password'));safe(async()=>{const {error}=await sb.auth.updateUser({password});if(error)throw error;f.reset();say('Password changed')})}}><Field text="New password" name="password" type="password" minLength={8} autoComplete="new-password"/><button>Change password</button></form>
 <div className="panel"><h2>Your permissions</h2><p>{perms.map((p:string)=><span className="badge" key={p}>{p}</span>)}</p><button onClick={signOut}>Sign out</button></div></>;
}

import {useEffect,useRef,useState} from 'react';
import AppSelect from '../../components/AppSelect';
export const label=(x:any)=>x.name??x.full_name??x.registration_number;
const useError=()=>{const [err,set]=useState('');return {err,on:{onInvalid:(e:any)=>{e.preventDefault();set(e.currentTarget.validationMessage)},onInput:()=>set('')}}};
export function Field({text,...p}:any){const {err,on}=useError();return <label>{text}<input required {...on} {...p} aria-invalid={!!err}/>{err&&<small className="error">{err}</small>}</label>}
export function Pick({text,list,all,...p}:any){
 const {err,on}=useError();
 const initial=String(p.value??p.defaultValue??'');
 const [value,setValue]=useState(initial);
 useEffect(()=>{if(p.value!==undefined)setValue(String(p.value??''))},[p.value]);
 useEffect(()=>{
  const form=nativeRef.current?.form;
  if(!form)return;
  const reset=()=>setValue(String(p.defaultValue??''));
  form.addEventListener('reset',reset);
  return()=>form.removeEventListener('reset',reset);
 },[p.defaultValue]);
 const nativeRef=useRef<HTMLSelectElement>(null);
 const required=p.required??!all;
 const options=[{value:'',label:all??'Choose'},...list.map((x:any)=>({value:String(x.id),label:String(label(x))}))];
 const change=(next:string)=>{setValue(next);p.onChange?.({target:{value:next}})};
 return <label className="app-pick">{text}
  <AppSelect value={value} options={options} onChange={change} ariaLabel={text} disabled={p.disabled}/>
  <select ref={nativeRef} className="app-select-native" name={p.name} value={value} required={required} tabIndex={-1} aria-hidden="true" onChange={(e)=>change(e.target.value)} {...on}>
   {options.map((option)=> <option key={option.value} value={option.value}>{option.label}</option>)}
  </select>
  {err&&<small className="error">{err}</small>}
 </label>
}
export const ask=(text:string)=>new Promise<boolean>(done=>{const d=document.createElement('dialog');d.innerHTML='<form method="dialog"><p></p><button class="plain" value="">Cancel</button> <button value="yes">Confirm</button></form>';d.querySelector('p')!.textContent=text;d.onclose=()=>{done(d.returnValue==='yes');d.remove()};document.body.append(d);d.showModal()});
export function Settings({sb,perms,safe,say,signOut}:any){
 return <><form className="panel grid" onSubmit={e=>{e.preventDefault();const f=e.currentTarget,password=String(new FormData(f).get('password'));safe(async()=>{const {error}=await sb.auth.updateUser({password});if(error)throw error;f.reset();say('Password changed')})}}><Field text="New password" name="password" type="password" minLength={8} autoComplete="new-password"/><button>Change password</button></form>
 <div className="panel"><h2>Your permissions</h2><p>{perms.map((p:string)=><span className="badge" key={p}>{p}</span>)}</p><button onClick={signOut}>Sign out</button></div></>;
}

import {useEffect,useRef,useState} from 'react';
import AppSelect from '../../components/AppSelect';

export const label=(x:any)=>x.name??x.full_name??x.registration_number;
const useError=()=>{const [err,set]=useState('');return {err,on:{onInvalid:(e:any)=>{e.preventDefault();set(e.currentTarget.validationMessage)},onInput:()=>set('')}}};

function DateField({text,...p}:any){
 const type=p.type==='month'?'month':'date';
 const initial=String(p.value??p.defaultValue??'');
 const [value,setValue]=useState(initial);
 const [open,setOpen]=useState(false);
 const [visible,setVisible]=useState(()=>{
  const d=initial?new Date(type==='month'?initial+'-01':initial+'T12:00:00'):new Date();
  return new Date(d.getFullYear(),d.getMonth(),1);
 });
 const root=useRef<HTMLDivElement>(null);
 const native=useRef<HTMLInputElement>(null);
 const {err,on}=useError();
 useEffect(()=>{if(p.value!==undefined)setValue(String(p.value??''))},[p.value]);
 useEffect(()=>{
  const close=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false)};
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false)};
  document.addEventListener('pointerdown',close);document.addEventListener('keydown',escape);
  const form=native.current?.form;
  const reset=()=>{const next=String(p.defaultValue??'');setValue(next);const d=next?new Date(type==='month'?next+'-01':next+'T12:00:00'):new Date();setVisible(new Date(d.getFullYear(),d.getMonth(),1));setOpen(false)};
  form?.addEventListener('reset',reset);
  return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',escape);form?.removeEventListener('reset',reset)};
 },[p.defaultValue,type]);
 const year=visible.getFullYear(),month=visible.getMonth();
 const monthLabel=visible.toLocaleDateString(undefined,{month:'long',year:'numeric'});
 const display=value?new Date(type==='month'?value+'-01':value+'T12:00:00').toLocaleDateString(undefined,type==='month'?{month:'long',year:'numeric'}:{day:'numeric',month:'short',year:'numeric'}):'Choose '+(type==='month'?'month':'date');
 const commit=(next:string)=>{setValue(next);p.onChange?.({target:{value:next}});if(native.current){native.current.value=next;native.current.dispatchEvent(new Event('input',{bubbles:true}));native.current.dispatchEvent(new Event('change',{bubbles:true}))}setOpen(false)};
 const shift=(amount:number)=>setVisible(new Date(year,month+amount,1));
 const days=Array.from({length:new Date(year,month+1,0).getDate()},(_,i)=>i+1);
 const offset=new Date(year,month,1).getDay();
 const months=Array.from({length:12},(_,i)=>new Date(year,i,1).toLocaleDateString(undefined,{month:'short'}));
 return <label className="app-date-field">{text}
  <div className={'app-date'+(open?' is-open':'')} ref={root}>
   <input ref={native} className="app-date-native" type={type} name={p.name} value={value} required={p.required??true} min={p.min} max={p.max} tabIndex={-1} aria-hidden="true" onChange={e=>{setValue(e.target.value);p.onChange?.(e)}} {...on}/>
   <button type="button" className="app-date-trigger" aria-label={text} aria-haspopup="dialog" aria-expanded={open} disabled={p.disabled} onClick={()=>setOpen(v=>!v)}>
    <span className={value?'':'app-date-placeholder'}>{display}</span>
    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>
   </button>
   {open&&<div className="app-date-popover" role="dialog" aria-label={type==='month'?'Choose month':'Choose date'}>
    <div className="app-date-head"><button type="button" aria-label="Previous month" onClick={()=>shift(-1)}>‹</button><strong>{monthLabel}</strong><button type="button" aria-label="Next month" onClick={()=>shift(1)}>›</button></div>
    {type==='month'?<div className="app-date-months">{months.map((name,i)=><button type="button" className={value===year+'-'+String(i+1).padStart(2,'0')?'is-selected':''} key={name} onClick={()=>commit(year+'-'+String(i+1).padStart(2,'0'))}>{name}</button>)}</div>:
    <><div className="app-date-week">{['Su','Mo','Tu','We','Th','Fr','Sa'].map(d=><span key={d}>{d}</span>)}</div><div className="app-date-days">{Array.from({length:offset},(_,i)=><span key={'blank'+i}/>)}{days.map(day=>{const next=year+'-'+String(month+1).padStart(2,'0')+'-'+String(day).padStart(2,'0');return <button type="button" key={day} className={value===next?'is-selected':''} onClick={()=>commit(next)}>{day}</button>})}</div></>}
    <div className="app-date-foot"><button type="button" onClick={()=>commit('')}>Clear</button><button type="button" onClick={()=>{const d=new Date();const next=type==='month'?d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'):d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');commit(next)}}>Today</button></div>
   </div>}
  </div>
  {err&&<small className="error">{err}</small>}
 </label>;
}

export function Field({text,...p}:any){if(p.type==='date'||p.type==='month')return <DateField text={text} {...p}/>;const {err,on}=useError();return <label>{text}<input required {...on} {...p} aria-invalid={!!err}/>{err&&<small className="error">{err}</small>}</label>}
export function Pick({text,list,all,...p}:any){
 const {err,on}=useError();
 const initial=String(p.value??p.defaultValue??'');
 const [value,setValue]=useState(initial);
 useEffect(()=>{if(p.value!==undefined)setValue(String(p.value??''))},[p.value]);
 const nativeRef=useRef<HTMLSelectElement>(null);
 useEffect(()=>{
  const form=nativeRef.current?.form;
  if(!form)return;
  const reset=()=>setValue(String(p.defaultValue??''));
  form.addEventListener('reset',reset);
  return()=>form.removeEventListener('reset',reset);
 },[p.defaultValue]);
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
 const [passwordOpen,setPasswordOpen]=useState(false);
 const [passwordClosing,setPasswordClosing]=useState(false);
 const [password,setPassword]=useState('');
 const [confirmation,setConfirmation]=useState('');
 const [passwordError,setPasswordError]=useState('');
 const [submitting,setSubmitting]=useState(false);

 const closePasswordDialog=()=>{
  if(submitting||passwordClosing)return;
  setPasswordClosing(true);
 };
 const finishPasswordDialog=()=>{
  if(!passwordClosing)return;
  setPasswordOpen(false);
  setPasswordClosing(false);
  setPassword('');
  setConfirmation('');
  setPasswordError('');
 };
 const changePassword=async(e:any)=>{
  e.preventDefault();
  setPasswordError('');
  if(password.length<8){setPasswordError('Your password must contain at least 8 characters.');return}
  if(password!==confirmation){setPasswordError('Passwords do not match. Please retype your new password.');return}
  setSubmitting(true);
  await safe(async()=>{
   const {error}=await sb.auth.updateUser({password});
   if(error)throw error;
   setPasswordClosing(true);
   say('Password changed successfully');
  });
  setSubmitting(false);
 };
 useEffect(()=>{
  if(!passwordOpen)return;
  const onKeyDown=(e:KeyboardEvent)=>{if(e.key==='Escape')closePasswordDialog()};
  document.addEventListener('keydown',onKeyDown);
  return()=>document.removeEventListener('keydown',onKeyDown);
 },[passwordOpen,submitting]);

 return <>
  <section className="panel password-settings-card">
   <div className="password-settings-icon" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none"><rect x="4.5" y="10" width="15" height="11" rx="2.2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14.5v2.5"/></svg>
   </div>
   <div className="password-settings-copy">
    <h2>Password</h2>
    <p className="muted">Update your password to keep your account secure.</p>
   </div>
   <button type="button" className="password-settings-button" onClick={()=>{setPassword('');setConfirmation('');setPasswordError('');setPasswordClosing(false);setPasswordOpen(true)}}>Change password</button>
  </section>
  <div className="panel"><h2>Your permissions</h2><p>{perms.map((p:string)=><span className="badge" key={p}>{p}</span>)}</p><button type="button" onClick={signOut}>Sign out</button></div>
  {passwordOpen&&<div className={'modal password-modal'+(passwordClosing?' is-closing':'')} role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)closePasswordDialog()}}>
   <div className="password-modal-card" role="dialog" aria-modal="true" aria-labelledby="change-password-title" onAnimationEnd={e=>{if(e.target===e.currentTarget&&passwordClosing)finishPasswordDialog()}}>
    <div className="password-modal-heading">
     <div className="password-modal-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><rect x="4.5" y="10" width="15" height="11" rx="2.2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14.5v2.5"/></svg></div>
     <div><h2 id="change-password-title">Change password</h2><p className="muted">Enter your new password, then retype it to confirm.</p></div>
    </div>
    <form className="grid" onSubmit={changePassword}>
     <Field text="New password" name="new-password" type="password" value={password} onChange={(e:any)=>{setPassword(e.target.value);setPasswordError('')}} minLength={8} autoComplete="new-password" required autoFocus/>
     <Field text="Confirm new password" name="confirm-password" type="password" value={confirmation} onChange={(e:any)=>{setConfirmation(e.target.value);setPasswordError('')}} minLength={8} autoComplete="new-password" required/>
     {passwordError&&<p className="error" role="alert">{passwordError}</p>}
     <div className="dashboard-actions">
      <button type="button" className="plain" disabled={submitting} onClick={closePasswordDialog}>Cancel</button>
      <button type="submit" disabled={submitting}>{submitting?'Changing…':'Change password'}</button>
     </div>
    </form>
   </div>
  </div>}
 </>;
}

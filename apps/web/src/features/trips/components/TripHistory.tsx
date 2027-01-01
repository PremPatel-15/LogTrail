import {useEffect,useState} from 'react';
import {Field,Pick,ask,label} from '../../../shared/components/ui';
const day=(d:Date)=>d.toLocaleDateString('en-CA'), dmy=(d:string)=>d.split('-').reverse().join('-');
export default function History({call,lists,perms,safe,say,userId}:any){
 const now=new Date();
 const [f,setF]=useState({from:day(new Date(now.getFullYear(),now.getMonth(),1)),to:day(now)});
 const [rows,setRows]=useState<any[]>(),[q,setQ]=useState({search:'',vehicle:'',employee:''}),[sort,setSort]=useState({i:0,dir:-1}),[page,setPage]=useState(0),[open,setOpen]=useState<any>(),[edit,setEdit]=useState(false);
 const load=()=>safe(async()=>{setRows(undefined);try{setRows(await call(`/api/trips?from=${f.from}&to=${f.to}`))}catch(e){setRows([]);throw e}});
 useEffect(()=>{load()},[f]);
 const find=(n:string,id:string)=>{const x=lists[n].find((x:any)=>x.id===id);return x?label(x):''};
 const cells=(t:any)=>[t.travel_date,find('employees',t.employee_id),t.accompanying_employee_id?find('employees',t.accompanying_employee_id):'-',find('vehicles',t.vehicle_id),find('destinations',t.destination_id),+t.total_km];
 const head=['Date','Employee','Accompanying senior','Vehicle','Destination','Total KM'];
 const shown=(rows??[]).filter(t=>(!q.vehicle||t.vehicle_id===q.vehicle)&&(!q.employee||t.employee_id===q.employee)&&[...cells(t),t.reason,t.starting_location].join(' ').toLowerCase().includes(q.search.toLowerCase()))
  .sort((a,b)=>{const x=cells(a)[sort.i],y=cells(b)[sort.i];return (x>y?1:x<y?-1:0)*sort.dir});
 const filter=(k:string)=>(e:any)=>{setQ({...q,[k]:e.target.value});setPage(0)};
 const range=(k:string)=>(e:any)=>{if(e.target.value){setF({...f,[k]:e.target.value});setPage(0)}};
 const canEdit=(t:any)=>perms.includes('trips.update_any')||(perms.includes('trips.update_own')&&t.entered_by===userId);
 const canDelete=(t:any)=>perms.includes('trips.delete')||(perms.includes('trips.delete_own')&&t.entered_by===userId);
 const close=()=>{setOpen(undefined);setEdit(false)};
 const save=(e:any)=>{e.preventDefault();const v:any=Object.fromEntries(new FormData(e.currentTarget));safe(async()=>{await call('/api/trips/'+open.id,{...v,starting_km:+v.starting_km,ending_km:+v.ending_km},'PATCH');close();await load();say('Trip updated')})};
 const remove=async()=>{const t=open;close();if(await ask(`Delete the trip of ${dmy(t.travel_date)} (${t.total_km} KM)?`))safe(async()=>{await call('/api/trips/'+t.id,undefined,'DELETE');await load();say('Trip deleted')})};
 return <><div className="panel grid"><Field text="From" type="date" value={f.from} onChange={range('from')}/><Field text="To" type="date" value={f.to} min={f.from} onChange={range('to')}/><Pick text="Vehicle" all="All vehicles" list={lists.vehicles} onChange={filter('vehicle')}/><Pick text="Employee" all="All employees" list={lists.employees} onChange={filter('employee')}/><Field text="Search" required={false} onChange={filter('search')}/></div>
 {!rows?<p>Loading trips…</p>:!shown.length?<p className="panel">No trips match these filters.</p>:<div className="scroll"><table className="cards"><thead><tr>{head.map((h,i)=><th key={h}><button className="sort" onClick={()=>setSort({i,dir:sort.i===i?-sort.dir:1})}>{h}{sort.i===i?(sort.dir>0?' ▲':' ▼'):''}</button></th>)}<th/></tr></thead><tbody>{shown.slice(page*20,page*20+20).map(t=><tr key={t.id}>{cells(t).map((c,i)=><td key={i} data-label={head[i]}>{i?c:dmy(c as string)}</td>)}<td><button className="plain" onClick={()=>setOpen(t)}>Details</button></td></tr>)}</tbody></table></div>}
 <p><button className="plain" disabled={!page} onClick={()=>setPage(page-1)}>Previous</button> <button className="plain" disabled={(page+1)*20>=shown.length} onClick={()=>setPage(page+1)}>Next</button> {shown.length} trips</p>
 {open&&<div className="modal" role="dialog" aria-modal="true" aria-label="Trip details"><div>{edit?<form className="grid" onSubmit={save}>
  <Field text="Travel date" name="travel_date" type="date" defaultValue={open.travel_date}/>{[['Vehicle','vehicle_id','vehicles'],['Employee','employee_id','employees'],['Destination','destination_id','destinations']].map(([t,n,l])=><Pick key={n} text={t} name={n} defaultValue={open[n]} list={lists[l].filter((x:any)=>x.is_active||x.id===open[n])}/>)}
  <Pick text="Accompanying senior (optional)" name="accompanying_employee_id" all="No accompanying senior" required={false} defaultValue={open.accompanying_employee_id??''} list={lists.employees.filter((x:any)=>x.is_active||x.id===open.accompanying_employee_id)}/>
  <Field text="Starting location" name="starting_location" defaultValue={open.starting_location}/><Field text="Destination details" name="destination_details" required={false} defaultValue={open.destination_details??''}/><Field text="Starting KM" name="starting_km" type="number" step="0.1" min="0" defaultValue={open.starting_km}/><Field text="Ending KM" name="ending_km" type="number" step="0.1" min="0" defaultValue={open.ending_km}/><Field text="Journey purpose" name="reason" defaultValue={open.reason}/><button>Save changes</button></form>
  :<><h2>Trip on {dmy(open.travel_date)}</h2>{[...head.slice(1).map((h,i)=>[h,cells(open)[i+1]]),['From',open.starting_location],['Details',open.destination_details],['Odometer',`${open.starting_km} to ${open.ending_km}`],['Purpose',open.reason]].map(([k,v])=><p key={k as string}><b>{k}:</b> {v||'-'}</p>)}{canEdit(open)&&<button onClick={()=>setEdit(true)}>Edit</button>} {canDelete(open)&&<button className="plain error" onClick={remove}>Delete</button>}</>}
  <p><button className="plain" onClick={close}>Close</button></p></div></div>}</>;
}

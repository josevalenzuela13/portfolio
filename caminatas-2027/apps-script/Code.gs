// Google Apps Script. Copy into Code.gs. Never commit a GitHub token.
const API='https://api.github.com/repos/josevalenzuela13/portfolio/contents/caminatas-2027/disponibilidad.json';
const SITE='https://josevalenzuela13.github.io/portfolio/caminatas-2027/';
const DATES=['2026-12-12','2026-12-19','2026-12-26','2027-01-02','2027-01-09','2027-01-16','2027-01-23','2027-01-30','2027-02-06','2027-02-13','2027-02-20','2027-02-27','2027-03-06','2027-03-13','2027-03-20','2027-03-27'];
// Run once from the editor after adding GITHUB_TOKEN in Script properties.
function prepararAccesos(){
  const p=PropertiesService.getScriptProperties();
  if(!p.getProperty('GITHUB_TOKEN'))throw Error('Falta GITHUB_TOKEN en Propiedades del script.');
  for(const id of ['1','2'])if(!p.getProperty('KEY_'+id))p.setProperty('KEY_'+id,(Utilities.getUuid()+Utilities.getUuid()).replace(/-/g,''));
  readGit_(); // Check access.
  for(const id of ['1','2'])console.log((id==='1'?'José: ':'Wanda: ')+SITE+'#id='+id+'&key='+p.getProperty('KEY_'+id));
}
function readGit_(){
  const token=PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if(!token)throw Error('configuration');
  const headers={Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};
  const r=UrlFetchApp.fetch(API+'?ref=main',{headers,muteHttpExceptions:true});
  if(r.getResponseCode()!==200)throw Error('github-read');
  const item=JSON.parse(r.getContentText());
  const data=JSON.parse(Utilities.newBlob(Utilities.base64Decode(item.content.replace(/\s/g,''))).getDataAsString('UTF-8'));
  if(data.version!==1||!data.choices||typeof data.choices!=='object'||Array.isArray(data.choices))throw Error('format');
  return {data,sha:item.sha,headers};
}
function output_(data,callback){
  const s=JSON.stringify(data);
  if(callback&&/^walkcb_[a-z0-9_]{1,80}$/.test(callback))return ContentService.createTextOutput(callback+'('+s+');').setMimeType(ContentService.MimeType.JAVASCRIPT);
  return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.JSON);
}
// Public, read-only data. No tokens or personal links returned.
function doGet(e){
  const cb=e&&e.parameter&&e.parameter.callback;
  try{
    const cache=CacheService.getScriptCache(),saved=cache.get('calendar');
    if(saved)return output_(JSON.parse(saved),cb);
    const data=readGit_().data;
    const result={ok:true,choices:data.choices,receipts:data.receipts||{}};
    cache.put('calendar',JSON.stringify(result),10);
    return output_(result,cb);
  }catch(err){return output_({ok:false,error:'No se pudo leer el registro.'},cb);}
}
function doPost(e){
  let body;
  try{const raw=e.postData.contents;if(raw.length>2048)throw Error('size');body=JSON.parse(raw);}catch(err){return output_({ok:false,error:'Solicitud inválida.'});}
  const p=PropertiesService.getScriptProperties();
  const key=typeof body.key==='string'?body.key:'';
  const id=/^[a-f0-9]{64}$/i.test(key)?['1','2'].find(i=>p.getProperty('KEY_'+i)===key):null;
  if(!id||id!==body.id||!DATES.includes(body.date)||!['y','n','p'].includes(body.status)||typeof body.request!=='string'||!/^[a-f0-9-]{36}$/i.test(body.request))return output_({ok:false,error:'Acceso o datos inválidos.'});
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(20000))return output_({ok:false,error:'Intenta nuevamente.'});
  try{
    for(let attempt=0;attempt<3;attempt++){
      const item=readGit_(),data=item.data,k=id+'|'+body.date;
      data.receipts=data.receipts||{};
      if(data.receipts[k]===body.request)return output_({ok:true});
      data.choices[k]=body.status;data.receipts[k]=body.request;
      const payload={message:'Actualizar disponibilidad de caminata',content:Utilities.base64Encode(JSON.stringify(data,null,2)+'\n',Utilities.Charset.UTF_8),sha:item.sha,branch:'main'};
      const r=UrlFetchApp.fetch(API,{method:'put',headers:item.headers,contentType:'application/json',payload:JSON.stringify(payload),muteHttpExceptions:true});
      if(r.getResponseCode()===200){CacheService.getScriptCache().remove('calendar');return output_({ok:true});}
      if(r.getResponseCode()!==409&&r.getResponseCode()!==422)throw Error('github-write');
    }
    return output_({ok:false,error:'Conflicto de cambios.'});
  }catch(err){return output_({ok:false,error:'No se pudo guardar.'});}finally{lock.releaseLock();}
}

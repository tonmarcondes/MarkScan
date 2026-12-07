import {validateDocument,buildPages,answerAreaSVG} from './ProvaContract.js';
import {svgImage} from './SheetBuilder.js';
export function schoolOrigin(value){const u=new URL(value);if(u.username||u.password||!(u.protocol==='https:'||(u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname))))throw Error('Use o endereço HTTPS da escola.');return u.origin;}
/** The teacher authenticates only on the school origin. Never receive a JWT. */
export default class ProvaIntegration {
 constructor(app){this.app=app;this.pending=null;window.addEventListener('message',event=>this.receive(event));}
 open(){try{const origin=schoolOrigin(this.app.config.get('integration.schoolURL'));const nonce=crypto.randomUUID();const popup=window.open(origin+'/pages/markscan.html?target='+encodeURIComponent(location.origin)+'&nonce='+nonce,'markscan-school','popup,width=1000,height=800');if(!popup)throw Error('Permita a abertura da janela da escola.');this.pending={origin,nonce,popup};}catch(e){this.app.ui._showMessage(e.message+' Configure a escola na engrenagem.','error');}}
 async receive(event){const p=this.pending;if(!p||event.origin!==p.origin||event.source!==p.popup||event.data?.nonce!==p.nonce||event.data?.type!=='markscan-document'||this.importing)return;try{await this.import(event.data,p.origin);p.popup.postMessage({type:'markscan-imported',nonce:p.nonce},p.origin);}catch(e){this.app.ui._showMessage(e.message,'error');}}
 async import(payload,origin='arquivo-local'){
  if(this.app.review.saving)throw Error('Aguarde o salvamento da correção.');
  const document=validateDocument(payload.document);if(!Number.isSafeInteger(payload.revision)||payload.revision<0)throw Error('Versão do gabarito inválida.');
  this.importing=true;
  try{
   // Version and payload hash make imported snapshots immutable, including local edits.
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({origin,document,revision:payload.revision}))))).map(n=>n.toString(16).padStart(2,'0')).join('');
   const pages=buildPages(document),templates=[];
   for(const page of pages){page.id='prova-'+hash+'-'+page.integration.page;page.integration={...page.integration,origin,revision:payload.revision,groupId:hash};page.description+=' · v'+payload.revision;const rendered=await svgImage(answerAreaSVG(page,true));page.url=rendered.url;templates.push(page);}
   // Roll back newly inserted pages if browser storage fills up midway.
   const created=[];try{for(const t of templates){if(!await this.app.template.getTemplate(t.id)){await this.app.storage.save(t.id,t);created.push(t.id);}}}catch(e){for(const id of created)await this.app.storage.delete(id);throw e;}
   await this.app._loadTemplates();documentElement('template-select').value=templates[0].id;await this.app.ui._applyTemplate();
   this.app.ui._showMessage(`${document.questions.length} questões importadas em ${pages.length} página(s). Confira a página selecionada antes de corrigir. Notas são por página; evidências ficam neste navegador.`,'success');
  }finally{this.importing=false;}
 }
}
const documentElement=id=>document.getElementById(id);

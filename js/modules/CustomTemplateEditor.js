import { sheetSVG, svgImage } from './SheetBuilder.js';
import { solidDefinition } from './SolidReferences.js';
const $ = id => document.getElementById(`custom-${id}`);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const letter = n => String.fromCharCode(65 + n);

/** Two-step editor. All editing coordinates are pixels in the unmodified source. */
export default class CustomTemplateEditor {
  constructor(ui) { this.ui = ui; this.app = ui.app; }
  mount() {
    if ($('dialog')) return;
    document.body.insertAdjacentHTML('beforeend', `<dialog id="custom-dialog" aria-labelledby="custom-title">
      <div class="settings-heading"><div><small id="custom-step"></small><h2 id="custom-title">Personalizar gabarito</h2></div><button id="custom-close" class="btn secondary" aria-label="Fechar personalização">✕</button></div>
      <section id="custom-mapping"><div class="custom-fields">
        <label>Questões<input id="custom-rows" type="number" inputmode="numeric" min="1" max="200" value="20"></label>
        <label>Alternativas<select id="custom-cols">${[2,3,4,5,6].map(n=>`<option ${n===4?'selected':''}>${n}</option>`).join('')}</select></label>
        <label>Questões em<select id="custom-orientation"><option value="columns">Colunas ↓ A, B, C…</option><option value="rows">Linhas → A, B, C…</option></select></label>
      </div><div class="custom-tools" role="group" aria-label="Elemento a ajustar">
        <button id="custom-print" class="btn secondary" data-tool="print">▣ Recorte ciano</button><button id="custom-roi" class="btn secondary" data-tool="roi">▣ Leitura verde</button><button id="custom-first" class="btn secondary" data-tool="first">① Primeira</button><button id="custom-last" class="btn secondary" data-tool="last">◎ Última</button>
        <button id="custom-zoom" class="btn secondary" aria-label="Ampliar imagem" title="Ampliar / reduzir">⊕</button><button id="custom-pan" class="btn secondary" aria-label="Mover visualização ampliada" title="Mover visualização ampliada" aria-pressed="false">✋</button>
      </div><label class="custom-confirm"><input id="custom-references" type="checkbox">Adicionar referências para novas impressões (não usar para provas já impressas)</label><p id="custom-hint">Selecione uma moldura e arraste suas alças. Posicione os círculos sobre a primeira e a última alternativa; a alça ajusta o tamanho externo de todas as bolhas. Depois de distribuir, arraste qualquer bolha para corrigir sua posição.</p>
      </section>
      <div class="custom-viewport"><canvas id="custom-canvas" tabindex="0" aria-label="Arraste as molduras, as bolhas e suas alças. Setas movem o elemento selecionado."></canvas></div>
      <section id="custom-key" hidden><div class="review-actions"><button id="custom-read" class="btn secondary">Ler marcações da imagem</button><label>Sequência de respostas<input id="custom-sequence" placeholder="A C B B D…" autocomplete="off" spellcheck="false"></label><button id="custom-use" class="btn secondary">Usar sequência</button></div>
        <p>Confira cada resposta. A leitura OMR reconhece bolhas preenchidas, não texto. “?” indica branco ou marcação ambígua; escolha a resposta correta.</p><div id="custom-answers" class="custom-answers"></div>
        <label>Nome do modelo<input id="custom-name" maxlength="100" placeholder="Ex.: Estruturas de voo · 20 questões"></label>
        <label class="custom-confirm"><input id="custom-confirm" type="checkbox">Conferi a lista de respostas e confirmo o gabarito.</label>
      </section>
      <p id="custom-status" role="status"></p><div class="custom-footer"><button id="custom-back" class="btn secondary" hidden>Voltar à grade</button><button id="custom-grid" class="btn primary">Distribuir bolhas</button><button id="custom-next" class="btn primary" hidden>Concluir grade e conferir respostas</button><button id="custom-save" class="btn primary" hidden>Confirmar e salvar</button></div>
    </dialog>`);
    $('close').onclick=()=>{if(!this.saving)$('dialog').close();};
    $('dialog').addEventListener('cancel',e=>{if(this.saving)e.preventDefault();});
    for(const el of document.querySelectorAll('[data-tool]')) el.onclick=()=>{this.tool=el.dataset.tool;this.draw();};
    for(const name of ['rows','cols','orientation']) $(name).onchange=()=>{this.positions=null;this.answers=[];this.stage(1);this.draw();};
    $('references').onchange=()=>{$('status').textContent=$('references').checked?'As referências serão posicionadas em espaços brancos próximos da área verde. Confira a prévia antes de imprimir.':'Folha sem novas referências: ajuste o recorte da prova ao mesmo enquadramento ciano.';};
    $('pan').onclick=()=>{this.pan=!this.pan;$('pan').setAttribute('aria-pressed',String(this.pan));$('canvas').style.touchAction=this.pan?'auto':'none';$('status').textContent=this.pan?'Deslize para percorrer a imagem ampliada. Desative a mão para ajustar as bolhas.':'';};
    $('zoom').onclick=()=>{$('canvas').classList.toggle('zoomed');this.draw();};
    $('grid').onclick=()=>this.attempt(()=>{this.generate();this.draw();});
    $('next').onclick=()=>this.attempt(()=>{this.validate();this.stage(2);if(!this.answers?.length)this.read();else this.answerFields();this.draw();});
    $('back').onclick=()=>{this.stage(1);this.draw();};
    $('read').onclick=()=>this.attempt(()=>this.read());
    $('use').onclick=()=>this.attempt(()=>{
      const values=$('sequence').value.toUpperCase().replace(/[\s,;|]+/g,'').split('').map(c=>c.charCodeAt(0)-65);
      if(values.length!==this.rows || values.some(a=>a<0||a>=this.cols))throw Error(`Informe ${this.rows} letras de A a ${letter(this.cols-1)}.`);
      this.answers=values;this.answerFields();
    });
    $('sequence').oninput=()=>{$('confirm').checked=false;$('save').disabled=true;};
    $('confirm').onchange=()=>this.checkSave();
    $('save').onclick=()=>this.save();
    const canvas=$('canvas');
    canvas.onpointerdown=e=>this.down(e);canvas.onpointermove=e=>this.move(e);
    canvas.onpointerup=canvas.onpointercancel=()=>{this.drag=null;};
    canvas.onkeydown=e=>{
      const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if(!d||this.step!==1)return;e.preventDefault();const amount=e.shiftKey?10:1;
      const p=this.target();p[0]=clamp(p[0]+d[0]*amount,0,this.image.width);p[1]=clamp(p[1]+d[1]*amount,0,this.image.height);
      this.invalidate();this.draw();
    };
  }
  open(image, template=null) {
    this.mount();this.pan=false;$('pan').setAttribute('aria-pressed','false');$('canvas').style.touchAction='none';this.image=image;this.template=template;this.saving=false;
    const w=image.width,h=image.height, saved=template?.custom;
    $('references').checked=!!template?.alignment;
    this.source=document.createElement('canvas');this.source.width=w;this.source.height=h;this.source.getContext('2d').putImageData(image,0,0);
    const c=template?.layout;
    $('rows').value=c?.rows||20;$('cols').value=c?.cols||4;$('orientation').value=c?.orientation||'columns';
    this.print=saved?.print?.slice()||[0,0,w,h];this.roi=saved?.roi?.slice()||[w*.1,h*.15,w*.8,h*.7];
    const offset=saved?this.print:[0,0,w,h];
    const points=c?(c.positions||this.app.omr.detectBubbles({width:1e5,height:1e5},c).map(p=>p.map(v=>v/1e5))).map(([x,y])=>[x*offset[2]+offset[0],y*offset[3]+offset[1]]):null;
    this.first=points?.[0]?.slice()||[w*.15,h*.25];this.last=points?.at(-1)?.slice()||[w*.85,h*.75];
    this.size=saved?.size?.slice()||[Math.max(8,w*.025),Math.max(8,w*.025)];
    if(c&&!saved)this.size=[template.region.width*w/0.55,template.region.height*h/0.55];
    if(points&&!saved){const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);const left=Math.max(0,Math.min(...xs)-this.size[0]),top=Math.max(0,Math.min(...ys)-this.size[1]);this.roi=[left,top,Math.min(w,Math.max(...xs)+this.size[0])-left,Math.min(h,Math.max(...ys)+this.size[1])-top];}
    this.positions=points;this.answers=template?.answers?.slice()||[];this.tool='print';
    $('name').value=template?.description||'';$('sequence').value='';$('confirm').checked=false;
    $('canvas').classList.remove('zoomed');this.stage(1);$('dialog').showModal();this.draw();
  }
  get rows(){return Number($('rows').value);} get cols(){return Number($('cols').value);}
  stage(step){this.step=step;$('dialog').dataset.step=String(step);$('dialog').scrollTop=0;$('step').textContent=`Etapa ${step} de 2 · ${step===1?'Áreas e grade':'Respostas corretas'}`;$('mapping').hidden=step!==1;$('key').hidden=step!==2;$('back').hidden=step!==2;$('save').hidden=step!==2;$('confirm').checked=false;$('status').textContent='';this.checkSave();}
  attempt(fn){try{$('status').textContent='';fn();}catch(e){$('status').textContent=e.message;}}
  generate(){
    if(!Number.isInteger(this.rows)||this.rows<1||this.rows>200)throw Error('Informe de 1 a 200 questões.');
    const [x,y]=this.first,[a,b]=this.last,columns=$('orientation').value==='columns';
    if((columns?this.rows>1&&a<=x:a<=x)||(columns?b<=y:this.rows>1&&b<=y))throw Error('Posicione a última bolha à direita e abaixo da primeira.');
    this.positions=Array.from({length:this.rows*this.cols},(_,i)=>{const q=Math.floor(i/this.cols),o=i%this.cols;return [x+(a-x)*(columns?q/Math.max(1,this.rows-1):o/(this.cols-1)),y+(b-y)*(columns?o/(this.cols-1):q/Math.max(1,this.rows-1))];});
    this.answers=[];this.validate();this.tool=0;$('status').textContent='Grade distribuída. Arraste qualquer bolha para ajustar; depois conclua a grade.';
  }
  validate(){
    const [x,y,w,h]=this.print,[a,b,r,s]=this.roi;
    if(w<50||h<50||x<0||y<0||x+w>this.image.width+.1||y+h>this.image.height+.1)throw Error('O recorte ciano precisa ficar dentro da imagem e medir pelo menos 50 × 50 pixels.');
    if(a<x||b<y||a+r>x+w+.1||b+s>y+h+.1)throw Error('Mantenha a área verde dentro do recorte ciano.');
    if(!this.positions?.length)throw Error('Distribua as bolhas primeiro.');
    if(this.positions.some(([px,py])=>px-this.size[0]/2<a||py-this.size[1]/2<b||px+this.size[0]/2>a+r||py+this.size[1]/2>b+s))throw Error('A área verde deve incluir todas as bolhas inteiras. Ajuste a moldura ou os pontos.');
    // Overlapping answer regions cannot be read independently.
    for(let i=0;i<this.positions.length;i++)for(let j=i+1;j<this.positions.length;j++)if(Math.abs(this.positions[i][0]-this.positions[j][0])<this.size[0]*.6&&Math.abs(this.positions[i][1]-this.positions[j][1])<this.size[1]*.6)throw Error('Há bolhas sobrepostas. Reduza o tamanho ou ajuste as posições.');
  }
  target(){return Number.isInteger(this.tool)?this.positions[this.tool]:this[this.tool];}
  point(e){const b=$('canvas').getBoundingClientRect();return [(e.clientX-b.left)*this.image.width/b.width,(e.clientY-b.top)*this.image.height/b.height];}
  down(e){
    if(this.step!==1||this.pan)return;e.preventDefault();const p=this.point(e),scale=this.image.width/$('canvas').getBoundingClientRect().width,tol=16*scale;
    const target=this.target(),rect=['print','roi'].includes(this.tool);
    let resize=false,topLeft=false;
    if(rect){topLeft=Math.hypot(p[0]-target[0],p[1]-target[1])<tol;resize=topLeft||Math.hypot(p[0]-target[0]-target[2],p[1]-target[1]-target[3])<tol;}
    else resize=Math.hypot(p[0]-target[0]-this.size[0]/2-12*scale,p[1]-target[1]-this.size[1]/2-12*scale)<tol;
    if(!resize&&this.positions&&Number.isInteger(this.tool)){let best=-1,dist=tol;this.positions.forEach((v,i)=>{const d=Math.hypot(v[0]-p[0],v[1]-p[1]);if(d<dist){best=i;dist=d;}});if(best>=0&&!rect)this.tool=best;}
    this.drag={p,start:this.target().slice(),size:this.size.slice(),resize,topLeft};
    if(!resize&&!rect){this.target()[0]=p[0];this.target()[1]=p[1];this.drag.start=this.target().slice();}
    $('canvas').setPointerCapture(e.pointerId);this.invalidate();this.draw();
  }
  move(e){
    if(!this.drag)return;const p=this.point(e),{start,resize,size}=this.drag,dx=p[0]-this.drag.p[0],dy=p[1]-this.drag.p[1],v=this.target(),rect=['print','roi'].includes(this.tool);
    if(resize&&rect&&this.drag.topLeft){v[0]=clamp(start[0]+dx,0,start[0]+start[2]-30);v[1]=clamp(start[1]+dy,0,start[1]+start[3]-30);v[2]=start[0]+start[2]-v[0];v[3]=start[1]+start[3]-v[1];}
    else if(resize&&rect){v[2]=clamp(start[2]+dx,30,this.image.width-v[0]);v[3]=clamp(start[3]+dy,30,this.image.height-v[1]);}
    else if(resize){this.size=[clamp(size[0]+dx*2,4,200),clamp(size[1]+dy*2,4,200)];}
    else {v[0]=clamp(start[0]+dx,0,this.image.width-(rect?v[2]:0));v[1]=clamp(start[1]+dy,0,this.image.height-(rect?v[3]:0));}
    this.invalidate();this.draw();
  }
  invalidate(){if(['first','last'].includes(this.tool))this.positions=null;this.answers=[];$('confirm').checked=false;}
  draw(){
    const canvas=$('canvas');canvas.width=this.image.width;canvas.height=this.image.height;const ctx=canvas.getContext('2d');ctx.drawImage(this.source,0,0);
    const scale=canvas.width/(canvas.getBoundingClientRect().width||canvas.width),handle=7*scale;
    const box=(r,color,active)=>{ctx.strokeStyle=color;ctx.lineWidth=(active?3:2)*scale;ctx.strokeRect(...r);if(active){ctx.fillStyle=color;ctx.fillRect(r[0]+r[2]-handle,r[1]+r[3]-handle,handle*2,handle*2);ctx.fillRect(r[0]-handle,r[1]-handle,handle*2,handle*2);}};
    box(this.print,'#00cdda',this.step===1&&this.tool==='print');box(this.roi,'#21cb35',this.step===1&&this.tool==='roi');
    const dots=this.positions||[this.first,this.last];
    if(this.step===1)dots.forEach(([x,y],i)=>{const selected=this.positions?this.tool===i:((i===0&&this.tool==='first')||(i===1&&this.tool==='last'));ctx.strokeStyle=selected?'#d000bc':'#c60086';ctx.lineWidth=(selected?3:1.2)*scale;ctx.beginPath();ctx.ellipse(x,y,...this.size.map(v=>v/2),0,0,Math.PI*2);ctx.stroke();if(selected){ctx.fillStyle='#d000bc';ctx.fillRect(x+this.size[0]/2+12*scale-handle,y+this.size[1]/2+12*scale-handle,handle*2,handle*2);}
      if(!this.positions){ctx.font=`bold ${14*scale}px Arial`;ctx.fillStyle='#b40094';ctx.fillText(i===0?'1A':`${this.rows}${letter(this.cols-1)}`,x+this.size[0]/2+4*scale,y);}});
    for(const el of document.querySelectorAll('[data-tool]'))el.setAttribute('aria-pressed',String(this.tool===el.dataset.tool));
    $('grid').hidden=this.step!==1||!!this.positions;$('next').hidden=this.step!==1||!this.positions;
  }
  read(){this.validate();Object.assign(this.app.omr.options,{optionsPerQuestion:this.cols,sampleShape:'circle',sampleWidth:this.size[0]*.55,sampleHeight:this.size[1]*.55,threshold:this.ui.config.get('calibration.threshold')});this.answers=this.app.omr.processOMR(this.image,this.positions,this.rows);this.answerFields();}
  answerFields(){
    $('answers').replaceChildren();this.answers.forEach((a,q)=>{const labelEl=document.createElement('label');labelEl.textContent=`${q+1}`;const select=document.createElement('select');select.setAttribute('aria-label',`Resposta da questão ${q+1}`);select.add(new Option(a===-2?'? Múltipla':'? Em branco','-1'));for(let i=0;i<this.cols;i++)select.add(new Option(letter(i),String(i)));select.value=String(a<0?-1:a);labelEl.classList.toggle('unresolved',a<0);select.onchange=()=>{this.answers[q]=Number(select.value);labelEl.classList.toggle('unresolved',this.answers[q]<0);$('confirm').checked=false;this.checkSave();};labelEl.append(select);$('answers').append(labelEl);});
    $('sequence').value='';$('confirm').checked=false;this.checkSave();
  }
  checkSave(){const count=this.answers?.filter(a=>a<0).length||0;$('save').disabled=this.saving||!$('confirm').checked||!this.answers?.length||count>0||!!$('sequence').value.trim();if(this.step===2)$('status').textContent=$('sequence').value.trim()?'Clique em Usar sequência para aplicar o texto digitado.':count?`${count} questão(ões) precisam de confirmação.`:'Confira as respostas antes de salvar.';}
  async save(){
    if($('save').disabled)return;
    this.saveError=null;
    try{
      this.validate();const name=$('name').value.trim();if(!name)throw Error('Dê um nome ao modelo.');this.saving=true;this.checkSave();
      const [x,y,w,h]=this.print.map(Math.round);const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');ctx.drawImage(this.source,x,y,w,h,0,0,w,h);
      // Remove the entire recognition area: filled and stray marks must never survive in blank exports.
      const [rx,ry,rw,rh]=this.roi;ctx.fillStyle='white';ctx.fillRect(rx-x,ry-y,rw,rh);
      const positions=this.positions.map(([px,py])=>[(px-x)/w,(py-y)/h]);
      const template={id:this.template?.id||`template-${crypto.randomUUID()}`,description:name,answers:this.answers.slice(),imageSize:{width:w,height:h},layout:{rows:this.rows,cols:this.cols,orientation:$('orientation').value,left:positions[0][0],top:positions[0][1],right:positions.at(-1)[0],bottom:positions.at(-1)[1],positions},region:{shape:'circle',width:this.size[0]*.55/w,height:this.size[1]*.55/h},threshold:this.ui.config.get('calibration.threshold'),custom:{version:1,print:[x,y,w,h],roi:this.roi.slice(),size:this.size.slice(),background:canvas.toDataURL('image/png')},imported:{sourceURL:this.source.toDataURL('image/png')}};
      if($('references').checked) {
        const thickness=8, corners=[[rx-x,ry-y],[rx+rw-x,ry-y],[rx+rw-x,ry+rh-y],[rx-x,ry+rh-y]];
        const points=corners.map(([cx,cy],id)=>{
          const mw=thickness*(3+id*2), pad=5;
          for(let dy=12;dy<=120;dy+=8)for(const sign of (id<2?[-1,1]:[1,-1]))for(const dx of [0,-20,20,-40,40]){
            const px=Math.round(cx+dx),py=Math.round(cy+dy*sign),left=Math.floor(px-mw/2-pad),top=py-thickness/2-pad;
            if(left<0||top<0||left+mw+pad*2>w||top+thickness+pad*2>h)continue;
            if(left<rx-x+rw&&left+mw+pad*2>rx-x&&top<ry-y+rh&&top+thickness+pad*2>ry-y)continue;
            const data=ctx.getImageData(left,top,mw+pad*2,thickness+pad*2).data;
            let white=true;for(let j=0;j<data.length;j+=4)if((data[j]+data[j+1]+data[j+2])/3<200){white=false;break;}
            if(white)return [px,py];
          }
          throw Error('Não há espaço branco suficiente para as referências. Amplie o recorte ciano ou desative as referências para usar a folha antiga.');
        });
        template.alignment=solidDefinition(w,h,thickness,points);
      }
      const rendered=await svgImage(sheetSVG(template,true));
      if(template.alignment)this.app.alignment.align(rendered.image,template.alignment);
      await this.app.template.registerTemplate(template.id,rendered.url,name,template);
      await this.app._loadTemplates();document.getElementById('template-select').value=template.id;await this.ui._applyTemplate();$('dialog').close();await this.app.sheetBuilder.show();
    }catch(e){this.saveError=e.message;}finally{this.saving=false;this.checkSave();if(this.saveError)$('status').textContent=this.saveError;}
  }
}

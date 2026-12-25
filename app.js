(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (tag, cls, value) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (value !== undefined) node.textContent = String(value);
    return node;
  };
  const safeURL = value => {
    if (!value) return '';
    try {
      const parsed = new URL(value, location.href);
      return ['https:','http:','file:','data:'].includes(parsed.protocol) ? parsed.href : '';
    } catch { return ''; }
  };
  const SETTINGS = [
    {name:'Základy a úložiště',color:'#b7d5bd',ids:[1,2,3,7]},
    {name:'Načítání a zpracování',color:'#eac18a',ids:[4,5,6,8,9]},
    {name:'Správa',color:'#91b5db',ids:[10,11,12]},
    {name:'Analytika a AI',color:'#c7a6da',ids:[13,14,15,16]},
    {name:'Praxe',color:'#de998e',ids:[17,18]}
  ];
  const POS = {
    1:[-740,-310,-160],2:[-550,-200,20],3:[-775,135,210],7:[-470,430,45],
    4:[-245,-425,170],5:[-60,-170,-180],6:[-260,135,200],8:[20,410,-120],9:[260,-375,-205],
    10:[80,25,95],11:[310,165,-150],12:[340,440,200],
    13:[570,-450,115],14:[610,-150,240],15:[820,150,-150],16:[570,405,0],
    17:[920,-230,-35],18:[980,420,145]
  };
  const MOBILE_POS = {
    1:[-580,-570,-80],2:[60,-600,80],3:[600,-570,140],4:[-650,-335,180],5:[0,-320,-100],6:[660,-335,150],
    7:[-580,-105,30],8:[80,-100,130],9:[650,-100,-160],10:[-650,115,-80],11:[-20,110,-120],12:[600,115,130],
    13:[-610,350,120],14:[20,345,240],15:[660,345,-90],16:[-630,580,80],17:[20,580,-100],18:[650,580,120]
  };
  const fallbackPositions = id => [0,0,(id%4)*120];
  const getGroup = id => SETTINGS.find(g => g.ids.includes(id)) || SETTINGS[0];
  const fmt = id => String(id).padStart(2,'0');
  const storageKey = 'fabric-atlas-progress-v1';
  const savedProgress = (() => {
    try {return JSON.parse(localStorage.getItem(storageKey) || '{}') || {};} catch {return {};}
  })();
  const visited = new Set((Array.isArray(savedProgress.visited) ? savedProgress.visited : []).map(Number));
  const studied = new Set((Array.isArray(savedProgress.studied) ? savedProgress.studied : []).map(Number));
  studied.forEach(id=>visited.add(id));
  let answers = typeof savedProgress.answers === 'object' && savedProgress.answers ? savedProgress.answers : {};
  const save = () => {try{localStorage.setItem(storageKey,JSON.stringify({visited:[...visited],studied:[...studied],answers}));}catch{}};
  let lessons = [], lookup = new Map(), nodeEls = new Map(), satellites = [], edges = [];
  let active = null, activeTerm = null, filter = 'all';
  const atlas = $('atlas'), canvas = $('sky'), ctx = canvas.getContext('2d');
  const view = {rx:0.03,ry:-0.07,zoom:1,panX:0,panY:0};
  let width = 1,height = 1, dpr = 1, needFrame = 0, drag = null, hold = false;
  const pointers = new Map();
  let projected = new Map(), mobile = false;
  const seeded = (()=>{let seed=33452;return()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};})();
  const background = Array.from({length:220},(_,i)=>({x:seeded(),y:seeded(),r:seeded()*0.8+0.22,alpha:0.1+seeded()*0.36,hot:i%23===0}));
  const studiedStars = Array.from({length:18},(_,i)=>({x:0.09+seeded()*.82,y:0.14+seeded()*.71,r:3+seeded()*3,phase:seeded()*Math.PI}))
  const getLesson = id => lookup.get(Number(id));
  function linkTo(id, cls='related-chip', caption=''){
    const l=getLesson(id);
    if(!l) return null;
    const b=el('button',cls,caption||'↗ '+l.short);
    b.type='button'; b.title=l.title;
    b.addEventListener('click',()=>openLesson(l.id));
    return b;
  }
  function section(text){return el('h3','section-label',text);}
  function resize(){
    const r=atlas.getBoundingClientRect();
    width=Math.max(1,r.width);height=Math.max(1,r.height);
    mobile=window.innerWidth<=660;
    dpr=Math.min(2,window.devicePixelRatio||1);
    canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
    scheduleDraw();
  }
  new ResizeObserver(resize).observe(atlas);
  function scheduleDraw(){
    if(!needFrame)needFrame=requestAnimationFrame(()=>{needFrame=0;draw();});
  }
  function project(p){
    const cy=Math.cos(view.ry),sy=Math.sin(view.ry),cx=Math.cos(view.rx),sx=Math.sin(view.rx);
    let [x,y,z]=p;
    const x2=x*cy+z*sy,z2=z*cy-x*sy,y2=y*cx-z2*sx,z3=z2*cx+y*sx;
    const scale=2300/Math.max(900,2300-z3);
    const sxScale=(mobile ? width*.68/1550 : width*.76/2020)*view.zoom;
    const syScale=(mobile ? Math.max(130,height-200)/1350 : Math.max(100,height*.58)/930)*view.zoom;
    const left=mobile? width*.47 : width*.49;
    const top=mobile?height*.59:height*.54;
    return {x:left+x2*sxScale*scale+view.panX,y:top+y2*syScale*scale+view.panY,z:z3,s:scale};
  }
  function positions(id){return (mobile?MOBILE_POS[id]:POS[id])||fallbackPositions(id);}
  function draw(){
    if(!ctx)return;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,width,height);
    const toRad = Math.PI/180;
    // A precise, static star chart behind the orbiting 3D coordinates.
    for(const s of background){
      const x=(s.x*width+view.ry*11+width*4)%width,y=(s.y*height+view.rx*8+height*4)%height;
      ctx.fillStyle=s.hot?'#cddcc6':'#9db6b5';ctx.globalAlpha=s.alpha;
      ctx.beginPath();ctx.arc(x,y,s.r,0,Math.PI*2);ctx.fill();
    }
    ctx.globalAlpha=1;
    const origin=project([0,0,0]);
    ctx.strokeStyle='rgba(137,175,166,.105)';ctx.lineWidth=1;
    for(let i=1;i<=3;i++){
      ctx.beginPath();
      for(let deg=0;deg<=360;deg+=4){
        const p=project([Math.cos(deg*toRad)*(440*i),0,Math.sin(deg*toRad)*(330*i)]);
        if(deg===0)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y);
      }ctx.stroke();
    }
    ctx.strokeStyle='rgba(148,185,173,.075)';
    ctx.beginPath();ctx.moveTo(origin.x-15,origin.y);ctx.lineTo(origin.x+15,origin.y);ctx.moveTo(origin.x,origin.y-15);ctx.lineTo(origin.x,origin.y+15);ctx.stroke();
    projected=new Map(lessons.map(l=>[l.id,project(positions(l.id))]));
    const relevant = active ? new Set([active,...(getLesson(active)?.related||[]).map(Number), ...((getLesson(active)?.concepts||[]).flatMap(c=>c.related||[]).map(Number))]) : null;
    for(const [a,b] of edges){
      const p=projected.get(a),q=projected.get(b);
      if(!p||!q) continue;
      const isActive=(a===active||b===active), allStudied=studied.has(a)&&studied.has(b);
      ctx.strokeStyle=allStudied?'rgba(234,202,143,.62)':isActive?'rgba(207,227,204,.65)':active?'rgba(127,168,158,.08)':'rgba(127,168,158,.25)';
      ctx.lineWidth=isActive?1.3:0.75;
      ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();
    }
    for(let i=0;i<Math.min(studied.size,18);i++){
      const s=studiedStars[i],x=s.x*width,y=s.y*height,r=s.r;
      const glow=ctx.createRadialGradient(x,y,0,x,y,12);glow.addColorStop(0,'rgba(250,229,170,.7)');glow.addColorStop(1,'rgba(250,229,170,0)');
      ctx.fillStyle=glow;ctx.fillRect(x-12,y-12,24,24);
      ctx.strokeStyle='#ffe2ad';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x-r,y);ctx.lineTo(x+r,y);ctx.moveTo(x,y-r);ctx.lineTo(x,y+r);ctx.stroke();
    }
    const ordered=lessons.slice().sort((a,b)=>projected.get(a.id).z-projected.get(b.id).z);
    for(let i=0;i<ordered.length;i++){
      const l=ordered[i],p=projected.get(l.id),b=nodeEls.get(l.id);
      if(!b)continue;
      b.style.transform=`translate3d(${p.x-15}px,${p.y-15}px,0)`;
      b.style.setProperty('--size',(Math.max(9,Math.min(17,(mobile?11:13)*p.s)))+'px');
      b.style.opacity=String(Math.max(.5,Math.min(1,.83+p.z/1800)));
      b.style.zIndex=String(i+1);
      const isOut=p.x<0||p.y<0||p.x>width||p.y>height;
      b.style.visibility=isOut?'hidden':'visible';
      b.classList.toggle('dimmed',!!relevant&&!relevant.has(l.id));
      b.classList.toggle('studied',studied.has(l.id));
      b.classList.toggle('visited',visited.has(l.id));
      b.classList.toggle('selected',active===l.id);
      b.setAttribute('aria-pressed',String(active===l.id));
    }
    // Local constellation: concept satellites connect to the lesson they're explained in.
    if(active && satellites.length){
      const p=projected.get(active);
      if(p){
        const radiusX=Math.min(95,Math.max(55,width*.16)),radiusY=Math.min(65,height*.11);
        const dir=p.x>width*.55 ? -1:1;
        const angles=[-1.10,-.3,.52,1.25,2.1,2.8];
        satellites.forEach((s,i)=>{
          const a=angles[i%angles.length];
          const x=Math.max(54,Math.min(width-54,p.x+Math.cos(a)*radiusX*dir)),y=Math.max(110,Math.min(height-60,p.y+Math.sin(a)*radiusY+(i>=6?22:0)));
          s.el.style.left=x+'px';s.el.style.top=y+'px';
          s.el.style.zIndex=String(120+i);
          ctx.strokeStyle='rgba(240,219,168,.58)';ctx.lineWidth=.85;ctx.setLineDash([2,4]);ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(x,y);ctx.stroke();ctx.setLineDash([]);
        });
      }
    }
    $('azimuth').textContent=String(Math.round((view.ry*180/Math.PI+360)%360)).padStart(3,'0')+'°';
    $('elevation').textContent=String(Math.round(view.rx*180/Math.PI)).padStart(3,'0')+'°';
  }
  function clampView(){view.rx=Math.max(-1.35,Math.min(1.35,view.rx));view.ry=(view.ry+Math.PI*6)%(Math.PI*2);view.zoom=Math.max(.55,Math.min(3.2,view.zoom));view.panX=Math.min(width*1.1,Math.max(-width*1.1,view.panX));view.panY=Math.min(height*1.1,Math.max(-height*1.1,view.panY));}
  function changeZoom(mult){view.zoom*=mult;clampView();scheduleDraw();}
  function resetView(){Object.assign(view,{rx:.03,ry:-.07,zoom:1,panX:0,panY:0});scheduleDraw();}
  function buildMap(){
    $('legend').replaceChildren(...SETTINGS.map(g=>{const s=el('span');const i=el('i');i.style.setProperty('--color',g.color);s.append(i,g.name);return s;}));
    const set=new Set();
    lessons.forEach(l=>{
      [...(l.related||[]),...(l.concepts||[]).flatMap(c=>c.related||[])].forEach(raw=>{
        const b=Number(raw);if(b===l.id||!lookup.has(b))return;
        const a=Math.min(l.id,b),hi=Math.max(l.id,b);set.add(a+','+hi);
      });
      const b=el('button','star-node');
      b.type='button'; b.style.width='30px';b.style.height='30px';b.style.setProperty('--color',getGroup(l.id).color);
      b.title=fmt(l.id)+' · '+l.title;b.setAttribute('aria-label',b.title);b.dataset.id=l.id;
      const orb=el('span','orb'),label=el('span','node-text');
      label.append(el('span','node-num',fmt(l.id)),l.short || l.title);
      b.append(orb,label);b.addEventListener('click',()=>{if(!hold)openLesson(l.id);});
      $('mapNodes').append(b);nodeEls.set(l.id,b);
    });
    edges=[...set].map(e=>e.split(',').map(Number));
    scheduleDraw();
  }
  function buildSatellites(l){
    for(const s of satellites)s.el.remove();
    satellites=[];
    if(!l || window.innerWidth<=660)return;
    (l.concepts||[]).slice(0,6).forEach((concept,i)=>{
      const b=el('button','concept-satellite',concept.term);
      b.type='button';b.title=concept.term;b.dataset.concept=i;
      b.addEventListener('click',()=>highlightConcept(i));
      $('mapNodes').append(b);satellites.push({el:b,index:i});
    });
  }
  function refreshProgress(){
    const n=lessons.filter(l=>studied.has(l.id)).length,total=lessons.length||18;
    const copy=$('progressLabel');copy.replaceChildren(document.createTextNode(n+' '),el('span','', '/ '+total));
    $('progressTrack').replaceChildren(...Array.from({length:total},(_,i)=>{
      const s=el('span');const id=lessons[i]?.id||i+1;s.title=lessons[i]?.title||fmt(id);s.className=studied.has(id)?'studied':visited.has(id)?'visited':'';return s;
    }));
    $('progressTrack').setAttribute('aria-valuenow',String(n));$('progressTrack').setAttribute('aria-valuemax',String(total));
    $('progressMessage').textContent=n===total?'Všechna souhvězdí svítí. Atlas je teď tvůj.':n===0?'Rozsviť první hvězdu prostudováním lekce.':Math.round(n/total*100)+'% mapy prozkoumáno · '+(total-n)+' lekcí před tebou';
    $('continueButton').replaceChildren(document.createTextNode(n===0?'Začít objevovat':n===total?'Zopakovat lekce':'Pokračovat'),el('span','','↗'));
    if(active)updateStudyButton();
    renderIndex();scheduleDraw();
  }
  function updateStudyButton(){
    const done=studied.has(active),b=$('studyButton');
    b.textContent=done?'✦ Prostudováno · vrátit':'✓ Označit za prostudované';
    b.classList.toggle('done',done);b.setAttribute('aria-pressed',String(done));
  }
  function openCatalog(){
    closeReader(false);$('catalog').hidden=false;$('catalogToggle').setAttribute('aria-expanded','true');$('workspace').classList.add('has-panel');renderIndex();$('searchBox').focus();
  }
  function closeCatalog(){
    $('catalog').hidden=true;$('catalogToggle').setAttribute('aria-expanded','false');
    if($('reader').hidden)$('workspace').classList.remove('has-panel');
  }
  function renderIndex(){
    if(!lessons.length)return;
    const q=$('searchBox').value.trim().toLowerCase();
    const matches=lessons.filter(l=>{
      const match=!q||[l.title,l.short,l.group,...(l.concepts||[]).map(c=>c.term+' '+c.definition)].join(' ').toLowerCase().includes(q);
      return match&&(filter==='all'||(filter==='done'?studied.has(l.id):!studied.has(l.id)));
    });
    const row=matches.map(l=>{
      const b=el('button','index-item');b.type='button';
      const txt=el('span','idx-title',l.title);txt.append(el('small','idx-group',getGroup(l.id).name));
      b.append(el('span','idx',fmt(l.id)),txt,el('span','idx-state',studied.has(l.id)?'✦':visited.has(l.id)?'◐':'○'));
      b.addEventListener('click',()=>openLesson(l.id));return b;
    });
    $('lessonIndex').replaceChildren(...(row.length?row:[el('p','body-text','Nic jsme nenašli. Zkus jiné slovo.')]));
  }
  function openLesson(id,termIndex=null){
    const l=getLesson(id);if(!l)return;
    closeCatalog();
    active=l.id;activeTerm=null;visited.add(l.id);save();
    $('reader').hidden=false;$('workspace').classList.add('has-panel');
    $('readerCount').textContent='LEKCE '+fmt(l.id)+' / '+fmt(lessons.length);
    $('prevLesson').disabled=l.id===lessons[0]?.id;
    $('nextLesson').disabled=l.id===lessons.at(-1)?.id;
    renderLesson(l);buildSatellites(l);refreshProgress();
    $('readerArticle').scrollTop=0;
    if(termIndex!==null)highlightConcept(termIndex);
    try{history.replaceState(null,'','#lesson-'+l.id);}catch{}
    $('readerTitle').focus({preventScroll:true});
  }
  function closeReader(moveFocus=true){
    const old=active;active=null;activeTerm=null;
    $('reader').hidden=true;buildSatellites(null);
    if($('catalog').hidden)$('workspace').classList.remove('has-panel');
    try{if(location.hash.startsWith('#lesson-'))history.replaceState(null,'',location.pathname+location.search);}catch{}
    scheduleDraw();
    if(moveFocus&&old)nodeEls.get(old)?.focus({preventScroll:true});
  }
  function highlightConcept(i){
    activeTerm=i;
    $('readerArticle').querySelectorAll('.concept-entry').forEach((node,j)=>node.classList.toggle('highlight',i===j));
    const t=$('concept-'+i);
    if(t){const top=t.offsetTop-$('readerArticle').offsetTop-12;$('readerArticle').scrollTo({top:Math.max(0,top),behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});t.focus({preventScroll:true});}
  }
  function renderImage(data){
    const url=safeURL(data?.url);if(!url) return null;
    const fig=el('figure','screenshot'),button=el('button','screenshot-button');
    button.type='button';button.title='Zvětšit obrázek';
    const img=el('img');img.src=url;img.alt=data.caption||'Ukázka Microsoft Fabric';img.loading='lazy';img.decoding='async';
    const missing=el('span','img-fallback','Obrázek se nenačetl. Otevři zdroj níže.');
    img.addEventListener('error',()=>{button.classList.add('image-missing');button.disabled=true;});
    button.addEventListener('click',()=>{$('imageFull').src=url;$('imageFull').alt=img.alt;$('imageCaption').textContent=img.alt;$('imageDialog').showModal();});
    button.append(img,missing);fig.append(button);
    const cap=el('figcaption','',data.caption||'Ukázka');
    if(data.source){const u=/^https?:\/\//i.test(String(data.source))?safeURL(data.source):'';if(u){const a=el('a','','Zdroj ↗');a.href=u;a.target='_blank';a.rel='noopener noreferrer';cap.append(' · ',a);}else{cap.append(' · '+data.source);}}
    fig.append(cap);return fig;
  }
  function renderLesson(l){
    const root=$('readerArticle');root.replaceChildren();
    root.style.setProperty('--lesson-color',getGroup(l.id).color);
    const kicker=el('div','lesson-kicker');kicker.append(el('i','lesson-dot'),getGroup(l.id).name+' / '+fmt(l.id));
    const title=el('h2','',l.title);title.id='readerTitle';title.tabIndex=-1;
    root.append(kicker,title,el('p','summary',l.summary));
    root.append(section('01 · Klíčové pojmy'));
    (l.concepts||[]).forEach((c,i)=>{
      const ar=el('div','concept-entry');ar.id='concept-'+i;ar.tabIndex=-1;
      ar.append(el('h3','',c.term),el('p','',c.definition));
      const links=el('div','related-links');(c.related||[]).forEach(id=>{const b=linkTo(id);if(b)links.append(b);});
      if(links.childElementCount) ar.append(links);
      root.append(ar);
    });
    root.append(section('02 · Příklad z praxe'));
    const cs=el('div','case-study');cs.append(el('p','',l.example));root.append(cs);
    root.append(section('03 · Kde to najdeš ve Fabric'));
    const ol=el('ol','steps');(l.steps||[]).forEach(step=>ol.append(el('li','',step)));root.append(ol);
    const image=renderImage(l.image);if(image)root.append(image);
    (l.gallery||[]).forEach(g=>{const f=renderImage(g);if(f)root.append(f);});
    if(l.pitfall){root.append(section('04 · Na co si dát pozor'),el('div','pitfall',l.pitfall));}
    if(l.quiz){root.append(section('05 · Ověř si znalosti'));root.append(buildQuiz(l));}
    const related=el('div','related-links');
    (l.related||[]).forEach(id=>{const b=linkTo(id);if(b)related.append(b);});
    if(related.childElementCount)root.append(section('06 · Související lekce'),related);
    const sources=el('div','sources');(l.links||[]).forEach(link=>{
      const url=safeURL(link.url);if(!url)return;
      const a=el('a','',link.label+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';sources.append(a);
    });
    if(sources.childElementCount)root.append(section('07 · Další materiály'),sources);
  }
  function buildQuiz(l){
    const box=el('div','quiz-box');box.append(el('p','',l.quiz.question));
    const choices=[];
    const fb=el('div','quiz-feedback');fb.setAttribute('role','status');
    function show(i){
      choices.forEach((b,j)=>{b.classList.toggle('correct',i===l.quiz.answer&&i===j);b.classList.toggle('incorrect',i===j&&i!==l.quiz.answer);b.setAttribute('aria-pressed',String(i===j));});
      const valid=i===l.quiz.answer;
      fb.replaceChildren(el('strong','',valid?'Správně! ✦':'Skoro, zkus to znovu.'),document.createTextNode(valid?l.quiz.explanation:'Zvaž, v čem se možnosti liší. Vrať se k vysvětlení výše.'));
    }
    (l.quiz.choices||[]).forEach((c,i)=>{
      const b=el('button','quiz-choice');b.type='button';b.setAttribute('aria-pressed','false');
      b.append(el('span','letter',String.fromCharCode(65+i)+'.'),el('span','',c));b.addEventListener('click',()=>{answers[l.id]=i;save();show(i);});choices.push(b);box.append(b);
    });
    box.append(fb);
    if(Number.isInteger(answers[l.id])&&choices[answers[l.id]])show(answers[l.id]);
    return box;
  }
  $('catalogToggle').addEventListener('click',()=>{$('catalog').hidden?openCatalog():closeCatalog();});
  $('closeCatalog').addEventListener('click',()=>{closeCatalog();$('catalogToggle').focus();});
  $('closeReader').addEventListener('click',()=>closeReader());$('readerX').addEventListener('click',()=>closeReader());
  $('homeLink').addEventListener('click',e=>{e.preventDefault();closeCatalog();closeReader(false);resetView();});
  $('searchBox').addEventListener('input',renderIndex);
  document.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>{filter=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));renderIndex();}));
  $('studyButton').addEventListener('click',()=>{if(!active)return;studied.has(active)?studied.delete(active):studied.add(active);save();refreshProgress();});
  $('continueButton').addEventListener('click',()=>{const l=lessons.find(x=>!studied.has(x.id))||lessons[0];if(l)openLesson(l.id);});
  $('prevLesson').addEventListener('click',()=>{const l=lessons[lessons.findIndex(x=>x.id===active)-1];if(l)openLesson(l.id);});
  $('nextLesson').addEventListener('click',()=>{const l=lessons[lessons.findIndex(x=>x.id===active)+1];if(l)openLesson(l.id);});
  $('rotateLeft').addEventListener('click',()=>{view.ry-=.25;clampView();scheduleDraw();});
  $('rotateRight').addEventListener('click',()=>{view.ry+=.25;clampView();scheduleDraw();});
  $('zoomIn').addEventListener('click',()=>changeZoom(1.17));
  $('zoomOut').addEventListener('click',()=>changeZoom(1/1.17));
  $('resetView').addEventListener('click',resetView);
  $('closeImage').addEventListener('click',()=>$('imageDialog').close());
  $('imageDialog').addEventListener('click',e=>{if(e.target===$('imageDialog'))$('imageDialog').close();});
  atlas.addEventListener('wheel',e=>{e.preventDefault();changeZoom(Math.exp(-e.deltaY*.0015));},{passive:false});
  atlas.addEventListener('pointerdown',e=>{
    if(e.target.closest('.orbit-controls'))return;
    if(e.button!==0&&e.button!==1&&e.button!==2)return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2){drag={pinch:true,distance:0};hold=true;return;}
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,pan:e.shiftKey||e.button!==0,moved:false};
    hold=false;
  });
  document.addEventListener('pointermove',e=>{
    if(!pointers.has(e.pointerId))return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2){
      const [a,b]=[...pointers.values()];const d=Math.hypot(a.x-b.x,a.y-b.y);
      if(drag?.distance>0)changeZoom(d/drag.distance);
      drag={pinch:true,distance:d};hold=true;return;
    }
    if(!drag||drag.pinch||drag.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;
    if(Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)>5)drag.moved=true;
    if(!drag.moved)return;
    if(!hold)atlas.classList.add('is-dragging');hold=true;
    if(drag.pan){view.panX+=dx;view.panY+=dy;}else{view.ry+=dx*.005;view.rx+=dy*.005;}
    clampView();scheduleDraw();
  });
  function pointerEnd(e){
    if(!pointers.has(e.pointerId))return;
    pointers.delete(e.pointerId);
    if(!pointers.size){atlas.classList.remove('is-dragging');drag=null;setTimeout(()=>hold=false,80);}
  }
  document.addEventListener('pointerup',pointerEnd);
  document.addEventListener('pointercancel',pointerEnd);
  atlas.addEventListener('contextmenu',e=>e.preventDefault());
  document.addEventListener('keydown',e=>{
    if($('imageDialog').open)return;
    if(e.key==='Escape'){if(!$('reader').hidden)closeReader();else if(!$('catalog').hidden){closeCatalog();$('catalogToggle').focus();}return;}
    if(e.target.matches('input,textarea'))return;
    if(e.key==='/'){e.preventDefault();openCatalog();}
  });
  window.addEventListener('resize',()=>{if(active)buildSatellites(getLesson(active));});
  async function init(){
    try{
      const data=Array.isArray(window.FABRIC_LESSONS)?window.FABRIC_LESSONS:await (async()=>{const response=await fetch('lessons.json');if(!response.ok)throw new Error('HTTP '+response.status);return response.json();})();
      if(!Array.isArray(data)||data.length!==18)throw new Error('Očekáváno 18 lekcí');
      lessons=data.map(l=>({...l,id:Number(l.id)})).sort((a,b)=>a.id-b.id);
      lookup=new Map(lessons.map(l=>[l.id,l]));
      buildMap();refreshProgress();$('statusBanner').hidden=true;resize();
      const m=location.hash.match(/^#lesson-(\d+)$/);if(m&&lookup.has(Number(m[1])))openLesson(Number(m[1]));
    }catch(err){
      $('statusBanner').textContent='Lekce se nepodařilo načíst. Obnov stránku nebo ji otevři přes webový server. ('+err.message+')';console.error(err);
    }
  }
  init();
})();

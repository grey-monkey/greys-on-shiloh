// GREYSON SHILOH map: drawing, search, plant details and the map editor.
// Reads DATA from js/data.js; uses polygonClipping from js/polygon-clipping.min.js.
const $=id=>document.getElementById(id), c=$('map'),ctx=c.getContext('2d');
const BASE=JSON.parse(JSON.stringify(DATA));
let W=0,H=0,scale=1,cx=0,cy=0,mode='plan',selected='',edit=null,measure=false,measurement=[],drag=null,changed=false,handles=[],pointers=new Map(),pinch=null;
let cameraFrame=0,atFit=false,selectedPlantGroup='',selectedPlantingGroup='',selectedPointIndex=null;
const plantKey=f=>f.profileKey||[f.commonName||f.name,f.cultivar||''].map(v=>v.trim().toLowerCase()).join('|');
const plantingKey=f=>f.transplanted&&f.supplier?JSON.stringify([plantKey(f),f.transplanted,f.supplier.trim().toLowerCase()]):JSON.stringify(['individual',f.id]);
const plantGroups=[...DATA.features.filter(f=>f.group==='plants').reduce((m,f)=>{const key=plantKey(f);if(!m.has(key))m.set(key,{key,id:f.id,members:[]});m.get(key).members.push(f);return m},new Map()).values()];
const selectionMembers=()=>selectedPlantingGroup?DATA.features.filter(f=>f.group==='plants'&&plantingKey(f)===selectedPlantingGroup):selectedPlantGroup?DATA.features.filter(f=>f.group==='plants'&&plantKey(f)===selectedPlantGroup):DATA.features.filter(f=>f.id===selected);
const isSelectedPlant=f=>f.id===selected||(!!selectedPlantingGroup&&f.group==='plants'&&plantingKey(f)===selectedPlantingGroup)||(!!selectedPlantGroup&&f.group==='plants'&&plantKey(f)===selectedPlantGroup);
const selectionPoints=()=>selectedPointIndex!==null&&feature()? [feature().points[selectedPointIndex]]:selectionMembers().flatMap(f=>f.points);
const isSelectedMarker=(f,p)=>isSelectedPlant(f)&&(selectedPointIndex===null||f.id!==selected||p===f.points[selectedPointIndex]);
function selectMapPlant(f,x,y){
 const index=f.group==='plants'&&f.markerMode!=='planting'&&['point','multipoint'].includes(f.shape)?f.points.reduce((best,p,i)=>distance(screen(p),[x,y])<distance(screen(f.points[best]),[x,y])?i:best,0):null;
 select(f.id,'','',index);
}
const profileFor=f=>f?.group==='plants'?(DATA.plantProfiles?.[plantKey(f)]||f):f;
// Explore and Details share the same canonical name and cultivar presentation.
const plantPresentation=f=>{const p=profileFor(f);return {title:p?.commonName||f?.name||'',cultivar:p?.cultivar?'‘'+p.cultivar+'’':''};};
// The plant list is built from DATA, sorted by name then cultivar, so a new plant needs no HTML.
function renderBrowseNames(){const list=$('plantResults');list.replaceChildren();
 const sorted=[...plantGroups].sort((a,b)=>{const p=a.members[0],q=b.members[0];return plantPresentation(p).title.localeCompare(plantPresentation(q).title)||(profileFor(p).cultivar||'').localeCompare(profileFor(q).cultivar||'');});
 for(const g of sorted){
 const label=plantPresentation(g.members[0]),button=document.createElement('button');
 button.className='plant-card';button.id='browse-'+g.id;button.setAttribute('aria-pressed','false');list.appendChild(button);
 const dot=document.createElement('span');dot.className='plant-dot';
 const copy=document.createElement('span'),title=document.createElement('strong');title.textContent=label.title;copy.appendChild(title);
 if(label.cultivar){const cultivar=document.createElement('small');cultivar.textContent=label.cultivar;copy.appendChild(cultivar);}
 button.replaceChildren();button.appendChild(dot);button.appendChild(copy);
}}
renderBrowseNames();
const relatedPlant=f=>{const active=feature();return !selectedPlantGroup&&!selectedPlantingGroup&&active?.group==='plants'&&f.id!==selected&&plantKey(f)===plantKey(active)};
function selectPlantGroup(id){const group=plantGroups.find(g=>g.id===id);if(group){const mobileNav=$('workspace').classList.contains('navOpen')||listLayout?.matches;select(group.id,group.key);if(mobileNav)$('featureName').focus({preventScroll:true});}}

let selectionReturnFocus=null;
let selectionView=null,editorMode=false,seasonActivity='all';
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const currentMonth=()=>Number(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'numeric'}).format(new Date()));
let seasonMonth=currentMonth();
const normalizeSearch=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function searchMatches(f){const q=normalizeSearch($('plantSearch').value);const p=profileFor(f);const hay=normalizeSearch([p.commonName,p.cultivar,p.scientificName,p.searchAliases].join(' '));return q.split(' ').every(t=>hay.includes(t));}
function seasonMatches(f){return seasonActivity==='all'||!!profileFor(f).seasonal?.[seasonActivity]?.includes(seasonMonth);}
function browseMatches(f){return searchMatches(f)&&seasonMatches(f);}
function refreshBrowse(){
 let count=0;for(const g of plantGroups){const el=$('browse-'+g.id),match=g.members.some(browseMatches);el.hidden=!match;if(match)count++;el.style.setProperty('--marker-color',markerColor(g.members[0]));el.style.setProperty('--marker-size',markerStyle(g.members[0]).diameter+'px');el.setAttribute('aria-pressed',g.members.some(isSelectedPlant));}
 $('clearSearch').hidden=!$('plantSearch').value;$('noResults').hidden=count>0;
 $('showMatches').hidden=count===0||(!normalizeSearch($('plantSearch').value)&&seasonActivity==='all');
 $('seasonTiming').hidden=seasonActivity==='all';$('seasonMonth').value=String(seasonMonth);
 for(const key of ['all','flowering','harvest'])$('season-'+key).setAttribute('aria-pressed',key===seasonActivity);
 $('workspace').classList.toggle('season-flowering',seasonActivity==='flowering');$('workspace').classList.toggle('season-harvest',seasonActivity==='harvest');
 $('seasonLegend').textContent=seasonActivity==='all'?'Plants':(seasonActivity==='flowering'?'Flowering':'Harvest')+' · '+MONTHS[seasonMonth-1] ;draw();
}
function setEditorMode(on){if(!on){finishEdit(true);measure=false;measurement=[];$('measure').setAttribute('aria-pressed',false);status('');}editorMode=on;$('editorToggle').checked=on;$('workspace').classList.toggle('editing',on);if(!on)$('editorDisclosure').open=false;draw();}

// Aerials load on first use, so the plan view opens without downloading them.
const aerialSources={'2024':DATA.image,...DATA.history},images={};
function aerialImage(y){if(!images[y]&&aerialSources[y]){const im=new Image();im.onload=draw;im.src=aerialSources[y];images[y]=im;}return images[y];}
const groups={structures:'Buildings & deck',paving:'Driveway & paths',utilities:'Utilities',plants:'Plants',garden:'Garden beds',references:'Reference points'};
const utilityPaint={fill:'#dce0d7',stroke:'#a4a092',width:.9};
const colors={structures:'#77918a',paving:'#b6a88a',utilities:'#b8a174',plants:'#6f9970',garden:'#94a476'};
const screen=p=>[W/2+(p[0]-cx)*scale,H/2-(p[1]-cy)*scale];
const world=(x,y)=>[cx+(x-W/2)/scale,cy-(y-H/2)/scale];
const eventPoint=e=>{const r=c.getBoundingClientRect();return [(e.clientX-r.left)*W/r.width,(e.clientY-r.top)*H/r.height]};
const area=pts=>Math.abs(pts.reduce((s,p,i)=>{const q=pts[(i+1)%pts.length];return s+p[0]*q[1]-q[0]*p[1]},0))/2;
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const feature=()=>DATA.features.find(f=>f.id===selected);
const visible=f=>$('layer-'+f.group).checked;
function editPoints(){return edit?.id==='perimeter'?DATA.working:DATA.features.find(f=>f.id===edit?.id)?.points;}
function status(t){$('readout').textContent=t;}
function markChanged(){changed=true;$('saveStatus').hidden=false;$('saveStatus').textContent='Unsaved edits';}
function stopCamera(){if(cameraFrame)cancelAnimationFrame(cameraFrame);cameraFrame=0;}
function moveCamera(target,animate=true){
 stopCamera();atFit=!!target.fit;const from={cx,cy,scale};
 if(!animate||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){({cx,cy,scale}=target);draw();return;}
 const start=performance.now();
 function step(now){const t=Math.min(1,Math.max(0,(now-start)/240)),ease=1-Math.pow(1-t,3);
 cx=from.cx+(target.cx-from.cx)*ease;cy=from.cy+(target.cy-from.cy)*ease;scale=from.scale*Math.pow(target.scale/from.scale,ease);draw();
 if(t<1)cameraFrame=requestAnimationFrame(step);else cameraFrame=0;
 }cameraFrame=requestAnimationFrame(step);
}
function showMatches(){
 const matches=DATA.features.filter(f=>f.group==='plants'&&browseMatches(f));if(!matches.length)return;
 stopCamera();if(edit)finishEdit(true);selected='';selectedPlantGroup='';selectedPlantingGroup='';selectionView=null;$('feature').value='';closeNav();updateDetails();resize();$('layer-plants').checked=true;
 const points=matches.flatMap(f=>f.points),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),v=openMapArea();
 const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
 const z=Math.max(.1,Math.min(6,(v.width-72)/Math.max(70,x1-x0+30),(v.height-72)/Math.max(70,y1-y0+30)));
 moveCamera({cx:(x0+x1)/2-(v.x+v.width/2-W/2)/z,cy:(y0+y1)/2+(v.y+v.height/2-H/2)/z,scale:z});
}
// Same condition as the phone rules in site.css: narrow screens, and phones held sideways.
const phoneLayout=window.matchMedia?.('(max-width:800px),(max-width:1000px) and (max-height:520px)');
// Phones held upright show the plant list below the map (site.css); the map's height follows the property's shape.
const listLayout=window.matchMedia?.('(max-width:800px) and (orientation:portrait)');
{const xs=DATA.working.map(p=>p[0]),ys=DATA.working.map(p=>p[1]);document.documentElement.style.setProperty('--property-aspect',((Math.max(...ys)-Math.min(...ys))/(Math.max(...xs)-Math.min(...xs))).toFixed(4));}
function fit(){
 stopCamera();const xs=DATA.working.map(p=>p[0]),ys=DATA.working.map(p=>p[1]);
 const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
 cx=(x0+x1)/2;cy=(y0+y1)/2;
 if(phoneLayout?.matches){const v=phoneFitArea(x1-x0,y1-y0);scale=v.scale;cx-=(v.x-W/2)/scale;cy+=(v.y-H/2)/scale;}
 else scale=Math.min(W/(x1-x0+65),(H-80)/(y1-y0+35));
 atFit=true;draw();
}
// On a phone the property is drawn as large as the open map allows, clear of the caption and
// north arrow at the top and the scale and zoom controls in the bottom corners: between the top
// and bottom controls when the screen is tall, between the corner controls when it is wide.
function phoneFitArea(w,h){
 const space=openMapArea(),r=c.getBoundingClientRect(),k=W/r.width,gap=12,mid=space.x+space.width/2;
 const box=el=>{const b=el.getBoundingClientRect();return {left:(b.left-r.left)*k,right:(b.right-r.left)*k,top:(b.top-r.top)*k,bottom:(b.bottom-r.top)*k};};
 const tops=[...document.querySelectorAll('.map-caption,.north-arrow')].map(box).filter(b=>b.bottom-b.top>1&&b.top<space.y+space.height/2);
 const corners=[...document.querySelectorAll('.map-scale,.zoom')].map(box).filter(b=>b.bottom>b.top);
 const top=Math.max(space.y,...tops.map(b=>b.bottom))+gap,bottom=Math.min(space.y+space.height,...corners.map(b=>b.top))-gap;
 const side=Math.max(0,...[...tops,...corners].map(b=>(b.left+b.right)/2<mid?b.right-space.x:space.x+space.width-b.left))+gap;
 const tall={scale:Math.min((space.width-2*gap)/w,(bottom-top)/h),x:mid,y:(top+bottom)/2};
 const wide={scale:Math.min((space.width-2*side)/w,(space.height-2*gap)/h),x:mid,y:space.y+space.height/2};
 const v=wide.scale>tall.scale?wide:tall;v.scale=Math.max(.4,v.scale);return v;
}
// Keep the whole property in view when the screen changes shape, such as turning a phone,
// unless the map has been moved since it was last fitted.
function resize(){const first=!W||!H,w=c.clientWidth,h=c.clientHeight,changed=w!==W||h!==H;W=w;H=h;const r=devicePixelRatio||1;c.width=Math.round(W*r);c.height=Math.round(H*r);ctx.setTransform(r,0,0,r,0,0);if(first||(atFit&&changed))fit();else draw();}
function path(pts){ctx.beginPath();pts.forEach((p,i)=>{const q=screen(p);i?ctx.lineTo(...q):ctx.moveTo(...q)});ctx.closePath();}
function center(f){return f.points.reduce((a,p)=>[a[0]+p[0]/f.points.length,a[1]+p[1]/f.points.length],[0,0]);}
let labelBoxes=[];
function label(t,p,force=false){const [x,y]=screen(p);ctx.font='11px system-ui';const w=ctx.measureText(t).width+14,h=23;const box={x:x-w/2,y:y-12,w,h};if(box.x<4||box.x+w>W-4||box.y<4||box.y+h>H-55)return;if(!force&&labelBoxes.some(b=>box.x<b.x+b.w+5&&box.x+box.w>b.x-5&&box.y<b.y+b.h+5&&box.y+box.h>b.y-5))return;labelBoxes.push(box);ctx.fillStyle=mode==='aerial'?'#1c2922ed':'#ffffffed';ctx.fillRect(box.x,box.y,w,h);ctx.fillStyle=mode==='aerial'?'#f6faf5':'#253d2d';ctx.textAlign='center';ctx.fillText(t,x,y+4);}
let cleanGeometry={},geometryKey='',geometryError='';
const poleDisplayRadius=f=>Math.max(5.5,f.outlineRadiusFeet*scale);
const markerPalette=DATA.plantMarkerPalette;
const markerStyle=f=>DATA.plantMarkerStyles[profileFor(f)?.markerKey]||{family:'unclassified',diameter:7};
const markerRadius=f=>markerStyle(f).diameter/2*Math.max(.85,Math.min(1.2,1+.09*Math.log2(Math.max(.1,scale)/3)));
const markerColor=f=>!browseMatches(f)?'#a9afa3':seasonActivity==='flowering'?'#8a4f7d':seasonActivity==='harvest'?'#9b631c':markerStyle(f).color||markerPalette[markerStyle(f).family]||'#a9afa3';
function markerPoints(f){
 // Bed-level markers remain intentional; individual positions never merge with zoom.
 if(f.shape!=='multipoint'||f.markerMode==='planting')return [anchor(f)];
 return f.points;
}

function nearbyPlants(x,y){return DATA.features.filter(f=>visible(f)&&hasPlantDot(f)).map(f=>({f,d:Math.min(...markerPoints(f).map(p=>distance(screen(p),[x,y])))})).filter(o=>o.d<=Math.max(22,markerRadius(o.f)+7)).sort((a,b)=>a.d-b.d).map(o=>o.f);}
function closePlantChoices(){ $('plantChoices').hidden=true; }
function showPlantChoices(features,x,y){
 const list=$('plantChoiceList');list.replaceChildren();
 for(const f of features){const button=document.createElement('button'),name=document.createElement('strong'),detail=document.createElement('span');button.type='button';name.textContent=[profileFor(f).commonName,profileFor(f).cultivar].filter(Boolean).join(' · ');detail.textContent=profileFor(f).hidePlantingRecords?'':f.plantingLabel||f.transplantedLabel||f.locationLabel||'';button.appendChild(name);if(detail.textContent)button.appendChild(detail);button.onclick=()=>selectMapPlant(f,x,y);list.appendChild(button);}
 const area=openMapArea();$('plantChoices').style.left=(area.x+area.width/2)+'px';$('plantChoices').style.top=(area.y+area.height/2)+'px';$('plantChoices').style.width=Math.max(120,Math.min(320,area.width-24))+'px';$('plantChoices').style.maxHeight=Math.max(90,area.height-24)+'px';$('plantChoices').hidden=false;list.children[0]?.focus?.();
}

const hasPlantDot=f=>f.group==='plants';
const tankRadius=f=>f.svg_radius*DATA.registration.feet_per_svg_unit;
const hardIds=['drive','path_deck','path_front','deck'];
function multiFor(f){const p=f.points.map(p=>p.slice());return [[p.concat([p[0]])]];}
function rebuildGeometry(){const key=JSON.stringify(DATA.features.map(f=>f.points));if(key===geometryKey)return true;try{const next={};let occupied=[];for(const id of DATA.cleanOrder){const f=DATA.features.find(f=>f.id===id),poly=multiFor(f);next[id]=occupied.length?polygonClipping.difference(poly,occupied):poly;occupied=occupied.length?polygonClipping.union(occupied,poly):poly;}cleanGeometry=next;geometryKey=key;geometryError='';return true}catch(e){geometryError='That edit creates an invalid shape. Try moving the point to avoid crossing edges.';return false;}}
function multiArea(g){return (g||[]).reduce((sum,poly)=>sum+Math.abs(poly.reduce((a,ring,i)=>a+(i?-1:1)*area(ring),0)),0);}
function insideMulti(p,g){return (g||[]).some(poly=>inside(p,poly[0])&&!poly.slice(1).some(r=>inside(p,r)));}
function anchor(f){if(f.shape==='point')return f.points[0];if(f.shape==='multipoint')return center(f);const g=cleanGeometry[f.id]||[];if(f.anchor&&insideMulti(f.anchor,g))return f.anchor;let best=null;for(const poly of g){const ring=poly[0],ys=ring.map(p=>p[1]);const y=(Math.min(...ys)+Math.max(...ys))/2;let xs=[];for(const r of poly)for(let i=0;i<r.length-1;i++){const a=r[i],b=r[i+1];if((a[1]>y)!==(b[1]>y))xs.push(a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]));}xs.sort((a,b)=>a-b);for(let i=0;i<xs.length-1;i++){const p=[(xs[i]+xs[i+1])/2,y],width=xs[i+1]-xs[i];if(insideMulti(p,[poly])&&(!best||width>best.width))best={p,width}}}return best?best.p:center(f);}
// Fade only beyond the north boundary; colors remain solid inside the property.
function drivewayFade(color){
 const [a,b]=DATA.working,dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
 if(!len)return color;
 const n=[-dy/len,dx/len],drive=DATA.features.find(f=>f.id==='drive');
 const extent=Math.max(...drive.points.map(p=>(p[0]-a[0])*n[0]+(p[1]-a[1])*n[1]));
 if(extent<=0)return color;
 const start=screen(a),end=screen([a[0]+n[0]*extent,a[1]+n[1]*extent]);
 const gradient=ctx.createLinearGradient(...start,...end),hex=color.slice(1),rgb=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)),alpha=hex.length===8?parseInt(hex.slice(6),16)/255:1;
 for(const t of [0,.125,.25,.375,.5,.625,.75,.875,1]){const opacity=1-t*t*(3-2*t);gradient.addColorStop(t,`rgba(${rgb.join(',')},${alpha*opacity})`)}
 return gradient;
}
function paintMulti(g,fill,stroke,width=1){if(!g?.length)return;ctx.beginPath();for(const poly of g)for(const ring of poly){ring.forEach((p,i)=>i?ctx.lineTo(...screen(p)):ctx.moveTo(...screen(p)));ctx.closePath()}if(fill){ctx.fillStyle=fill;ctx.fill('evenodd')}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke()}}
// Allow modest edge space while retaining the property within reach.
function constrainCamera(){
 if(!W||!H)return;
 const v=openMapArea();if(v.width<=0||v.height<=0)return;
 const points=[...DATA.working,...BASE.features.flatMap(f=>f.points)];
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
 const left=Math.min(...xs),right=Math.max(...xs),bottom=Math.min(...ys),top=Math.max(...ys);
 const minScale=Math.min(v.width/(right-left+70),v.height/(top-bottom+70))*.4;
 scale=Math.max(minScale,Math.min(35,scale));
 const dx=(v.x+v.width/2-W/2)/scale,dy=(v.y+v.height/2-H/2)/scale;
 const slackX=Math.min(40,v.width/scale*.25),slackY=Math.min(40,v.height/scale*.25);
 cx=Math.max(left-slackX,Math.min(right+slackX,cx+dx))-dx;
 cy=Math.max(bottom-slackY,Math.min(top+slackY,cy-dy))+dy;
}
function draw(){if(!W||!H)return;constrainCamera();rebuildGeometry();c.parentElement.dataset.view=mode;const aerial=mode==='aerial';$('imageCaption').textContent=aerial?DATA.imageryCatalog.find(i=>i.id===$('year').value).label:'';$('yearControl').hidden=!aerial;$('aerialHint').hidden=!aerial;const capture=DATA.imageryCatalog.find(i=>i.id===$('year').value);$('aerialHint').textContent=capture.date?capture.date+(capture.id==='2022'?' · leaf-on · 0.6 m imagery':' · NC OneMap'):'Exact capture date unverified';
ctx.clearRect(0,0,W,H);ctx.fillStyle=aerial?'#28312b':'#eaece3';ctx.fillRect(0,0,W,H);const im=aerial?aerialImage($('year').value):null;if(im?.complete&&im.naturalWidth){const q=screen([DATA.bbox[0],DATA.bbox[3]]);ctx.drawImage(im,q[0],q[1],(DATA.bbox[2]-DATA.bbox[0])*scale,(DATA.bbox[3]-DATA.bbox[1])*scale)}
if(!aerial){path(DATA.working);ctx.fillStyle='#dfe5d3';ctx.fill()}
if($('grid').checked){ctx.strokeStyle=aerial?'#ffffff25':'#60785218';ctx.lineWidth=1;const lo=world(0,H),hi=world(W,0);for(let x=Math.floor(lo[0]/25)*25;x<hi[0];x+=25){ctx.beginPath();ctx.moveTo(...screen([x,lo[1]]));ctx.lineTo(...screen([x,hi[1]]));ctx.stroke()}for(let y=Math.floor(lo[1]/25)*25;y<hi[1];y+=25){ctx.beginPath();ctx.moveTo(...screen([lo[0],y]));ctx.lineTo(...screen([hi[0],y]));ctx.stroke()}}
if($('boundary').checked){path(DATA.parcel);ctx.strokeStyle='#bfa66f';ctx.lineWidth=1.2;ctx.setLineDash([5,5]);ctx.stroke();ctx.setLineDash([])}
if($('working').checked){path(DATA.working);ctx.strokeStyle=aerial?'#edf2e4':'#8f9e80';ctx.lineWidth=1.3;ctx.stroke()}
const visibleHard=hardIds.filter(id=>visible(DATA.features.find(f=>f.id===id))).map(id=>cleanGeometry[id]).filter(g=>g?.length);const hard=visibleHard.length?polygonClipping.union(...visibleHard):[];
paintMulti(hard,drivewayFade(aerial?'#d6d0c126':'#d6d0c1'),drivewayFade(aerial?'#ececdb90':'#aaa594'),.85);
if(visible(DATA.features.find(f=>f.id==='deck')))paintMulti(cleanGeometry.deck,aerial?'#b9a17c30':'#cfbfb0',aerial?'#eed7b390':'#aa9a88',.85);
for(const f of DATA.features.filter(f=>visible(f)&&f.shape==='polygon'&&!hardIds.includes(f.id))){paintMulti(cleanGeometry[f.id],aerial?'#f6eddc18':f.id==='mosquito_pond'?'#ccd9d5':f.id==='gravel_pad'?'#d6d0c1':['raised_bed','deck_garden_bed','cactus_bed'].includes(f.id)?'#ced8bc':f.group==='utilities'?utilityPaint.fill:'#f3eddf',aerial?'#f4eee5a0':f.id==='mosquito_pond'?'#8eaaa1':f.id==='gravel_pad'?'#aaa594':['raised_bed','deck_garden_bed','cactus_bed'].includes(f.id)?'#9aa987':f.group==='utilities'?utilityPaint.stroke:'#a4a092',.9)}
const f=feature();if(f&&visible(f)&&f.shape==='polygon'&&!edit)paintMulti(cleanGeometry[f.id],f.id==='drive'?drivewayFade(aerial?'#f1d09322':'#ffffff30'):(aerial?'#f1d09322':'#ffffff30'),f.id==='drive'?drivewayFade(aerial?'#e6c580':'#50735b'):(aerial?'#e6c580':'#50735b'),1.8);
const tank=DATA.features.find(f=>f.id==='gas_tank');if(tank&&visible(tank)){ctx.beginPath();ctx.arc(...screen(tank.points[0]),tankRadius(tank)*scale,0,Math.PI*2);if(!aerial){ctx.fillStyle=utilityPaint.fill;ctx.fill()}ctx.strokeStyle=tank.id===selected?(aerial?'#e6c580':'#50735b'):(aerial?'#f4eee5a0':utilityPaint.stroke);ctx.lineWidth=tank.id===selected?1.8:.9;ctx.stroke()}
const stump=DATA.features.find(f=>f.id==='old_stump');if(stump&&visible(stump)){const q=screen(stump.points[0]);ctx.beginPath();ctx.moveTo(q[0]-4,q[1]-4);ctx.lineTo(q[0]+4,q[1]+4);ctx.moveTo(q[0]-4,q[1]+4);ctx.lineTo(q[0]+4,q[1]-4);ctx.strokeStyle=aerial?'#f2dcc0':'#968060';ctx.lineWidth=1.6;ctx.stroke();if(stump.id===selected){ctx.beginPath();ctx.arc(...q,10,0,Math.PI*2);ctx.stroke()}}
const pole=DATA.features.find(f=>f.id==='power_pole');if(pole&&visible(pole)){const q=screen(pole.points[0]),r=poleDisplayRadius(pole),dr=r*.55;ctx.strokeStyle=pole.id===selected?(aerial?'#e6c580':'#50735b'):(aerial?'#f2dcc0':utilityPaint.stroke);ctx.lineWidth=pole.id===selected?1.8:(aerial?1.2:utilityPaint.width);ctx.beginPath();ctx.arc(...q,r,0,Math.PI*2);if(!aerial){ctx.fillStyle=utilityPaint.fill;ctx.fill()}ctx.stroke();ctx.beginPath();ctx.moveTo(q[0],q[1]-dr);ctx.lineTo(q[0]+dr,q[1]);ctx.lineTo(q[0],q[1]+dr);ctx.lineTo(q[0]-dr,q[1]);ctx.closePath();ctx.stroke()}
drawMatureSize();
for(const f of DATA.features.filter(f=>visible(f)&&hasPlantDot(f))){for(const p of markerPoints(f)){const q=screen(p);if(q[0]<-15||q[0]>W+15||q[1]<-15||q[1]>H+15)continue;const sel=isSelectedMarker(f,p),r=markerRadius(f);if(sel){ctx.beginPath();ctx.arc(...q,r+5,0,Math.PI*2);ctx.strokeStyle=aerial?'#faf9f5':'#243c32';ctx.lineWidth=1.5;ctx.stroke()}ctx.beginPath();ctx.arc(...q,r,0,Math.PI*2);ctx.fillStyle=markerColor(f);ctx.fill();ctx.strokeStyle=aerial?'#faf9f5':markerStyle(f).strokeColor||(markerStyle(f).family==='herbaceous'?'#657957':'#f8faf4');ctx.lineWidth=aerial?1.5:1;ctx.stroke();if(seasonActivity!=='all'&&browseMatches(f)){ctx.beginPath();ctx.arc(...q,r+3,0,Math.PI*2);ctx.strokeStyle=seasonActivity==='flowering'?'#8a4f7d':'#9b631c';ctx.lineWidth=1.5;ctx.stroke()}}}
drawPollination();
labelBoxes=[];handles=[];if(edit){const pts=editPoints();if(pts.length>1&&feature()?.shape!=='multipoint'){path(pts);ctx.strokeStyle=aerial?'#f2c36b':'#476f58';ctx.lineWidth=1.6;ctx.stroke()}pts.forEach((p,i)=>{const q=screen(p);handles.push(q);ctx.fillStyle=aerial?'#f2c36b':'#476f58';ctx.beginPath();ctx.arc(...q,5,0,Math.PI*2);ctx.fill();if(pts.length<6||scale>7)label(edit.id==='perimeter'?DATA.cornerNames[i]:String(i+1),[p[0],p[1]+13/scale],true)})}
if(measurement.length){ctx.strokeStyle=aerial?'#fff':'#365345';ctx.lineWidth=1.6;ctx.beginPath();measurement.forEach((p,i)=>i?ctx.lineTo(...screen(p)):ctx.moveTo(...screen(p)));ctx.stroke();measurement.forEach(p=>{ctx.fillStyle='#bc9656';ctx.beginPath();ctx.arc(...screen(p),3.5,0,Math.PI*2);ctx.fill()});if(measurement.length===2)label(distance(...measurement).toFixed(1)+' ft',[(measurement[0][0]+measurement[1][0])/2,(measurement[0][1]+measurement[1][1])/2+12/scale],true)}
const unit=[1,2,5,10,25,50,100].find(n=>n*scale>=40)||100;$('scaleLabel').textContent=unit+' ft';$('scaleLine').style.width=(unit*scale)+'px';

}

function renderPlantPhoto(profile){
 const figure=$('plantPhoto'),img=$('plantPhotoImage'),photo=profile?.photo,asset=photo&&DATA.plantPhotos?.[photo.asset];
 figure.hidden=!asset;$('plantPhotoCredit').hidden=!asset;if(!asset){img.src='';img.dataset.photo='';return;}
 if(img.dataset.photo!==photo.asset){img.src=asset.src;img.dataset.photo=photo.asset;}
 img.alt=photo.alt;img.style.objectPosition=asset.position||'50% 50%';img.style.objectFit=asset.fit||'cover';img.style.transform='scale('+(asset.zoom||1)+')';img.style.transformOrigin=asset.position||'50% 50%';
 $('plantPhotoSubject').textContent='Reference photograph: '+(photo.referenceSubject||photo.alt)+'.';$('plantPhotoAuthor').textContent=asset.author;$('plantPhotoAuthor').href=asset.sourceUrl;$('plantPhotoLicense').hidden=!asset.license;$('photoLicenseSeparator').hidden=!asset.license;$('plantPhotoLicense').textContent=asset.license;$('plantPhotoLicense').href=asset.licenseUrl;
}
// Mature size and pollination come from plantProfiles[...].matureSize and .pollination.
const rangeText=r=>!r||r[0]==null?'':(r[1]==null||r[0]===r[1]?r[0]:r[0]+'–'+r[1])+' ft';
// Circles use the top of the spread range; trellised vines use the minimum recommended spacing.
const matureRadius=f=>{const m=profileFor(f)?.matureSize,s=m?.spreadFt;return s?(m.basis==='recommended spacing'?s[0]:(s[1]??s[0]))/2:0;};
function drawMatureSize(){
 if(!$('showMature').checked)return;
 for(const f of DATA.features.filter(f=>visible(f)&&hasPlantDot(f))){
  const m=profileFor(f).matureSize,rf=matureRadius(f);if(!rf)continue;
  const r=rf*scale,col=(markerStyle(f).color||markerPalette[markerStyle(f).family]||'#6f9970').slice(0,7);
  for(const p of markerPoints(f)){const q=screen(p);if(q[0]<-r||q[0]>W+r||q[1]<-r||q[1]>H+r)continue;
   ctx.beginPath();ctx.arc(...q,r,0,Math.PI*2);ctx.fillStyle=col+(mode==='aerial'?'30':'1c');ctx.fill();
   ctx.setLineDash(m.basis==='recommended spacing'?[4,3]:[]);ctx.strokeStyle=col+'aa';ctx.lineWidth=1;ctx.stroke();ctx.setLineDash([]);}
 }
}
const NEEDS_PARTNER=['needs partner','partly self-fertile'];
function pollinationCheck(f){
 const pol=profileFor(f)?.pollination;if(!pol||!NEEDS_PARTNER.includes(pol.requirement))return null;
 const keys=pol.partnerKeys||[];let best=null;
 for(const g of DATA.features)if(g!==f&&g.group==='plants'&&keys.includes(plantKey(g)))for(const p of f.points)for(const q of g.points){const d=distance(p,q);if(!best||d<best.d)best={d,f:g};}
 return {pol,best,ok:!!best&&(pol.maxDistanceFt==null||best.d<=pol.maxDistanceFt)};
}
function drawPollination(){
 if(!$('showPollination').checked)return;
 for(const f of DATA.features.filter(f=>visible(f)&&hasPlantDot(f))){const c=pollinationCheck(f);if(!c)continue;
  for(const p of markerPoints(f)){const q=screen(p);ctx.beginPath();ctx.arc(...q,markerRadius(f)+4,0,Math.PI*2);ctx.strokeStyle=c.ok?'#3f7a4a':'#c0392b';ctx.lineWidth=2;ctx.setLineDash(c.ok?[]:[3,2]);ctx.stroke();ctx.setLineDash([]);}}
}
function renderGrowth(f,profile){
 const m=f?.group==='plants'?profile?.matureSize:null;$('growthRecord').hidden=!m;if(!m)return;
 $('matureHeight').textContent=rangeText(m.heightFt);$('matureHeight').parentElement.hidden=!m.heightFt;
 $('matureSpread').textContent=(rangeText(m.spreadFt)||'Not recorded')+(m.basis==='recommended spacing'&&m.spreadFt?' apart on a trellis':'');
}
function renderPollination(f,profile){
 const pol=f?.group==='plants'?profile?.pollination:null,show=!!pol&&pol.requirement!=='not applicable';$('pollinationRecord').hidden=!show;if(!show)return;
 $('pollinationSummary').textContent={'none':'Sets fruit without pollination.','self-fertile':'Self-fertile: one plant sets fruit on its own.','partly self-fertile':'Sets fruit on its own, but crops better with a partner nearby.','needs partner':'Needs a pollination partner nearby to set fruit.','unknown':'Pollination needs not confirmed.'}[pol.requirement]||'';
 let partner='';
 if(NEEDS_PARTNER.includes(pol.requirement)){
  const checks=selectionMembers().filter(m=>m.group==='plants').map(pollinationCheck).filter(Boolean),found=checks.filter(c=>c.best);
  if(!found.length)partner='No partner planted yet.';
  else if(checks.length===1){const c=checks[0],p=plantPresentation(c.best.f);partner='Nearest partner: '+[p.title,p.cultivar].filter(Boolean).join(' ')+', '+Math.round(c.best.d)+' ft away'+(pol.maxDistanceFt!=null?(c.ok?', within the '+pol.maxDistanceFt+' ft guideline.':', beyond the '+pol.maxDistanceFt+' ft guideline.'):'.');}
  else if(pol.maxDistanceFt!=null)partner=checks.filter(c=>c.ok).length+' of '+checks.length+' plantings have a partner within '+pol.maxDistanceFt+' ft.';
  else{const ds=found.map(c=>Math.round(c.best.d));partner='Nearest partners are '+Math.min(...ds)+'–'+Math.max(...ds)+' ft away.';}
  if(pol.partnerRule)partner+=' Partners: '+pol.partnerRule.replace(/\.?$/,'.');
 }
 $('pollinationPartner').textContent=partner;$('pollinationPartner').hidden=!partner;
 $('pollinationNote').textContent=pol.note||'';$('pollinationNote').hidden=!pol.note;
}
function updateOverlayLegend(){
 const parts=[$('showMature').checked?'Circles: mature spread, top of range; dashed: vine spacing':'',$('showPollination').checked?'Rings: green has a partner in range, red dashed does not':''].filter(Boolean);
 $('overlayLegend').textContent=parts.join(' · ');$('overlayLegend').hidden=!parts.length;
}
function updateDetails(){rebuildGeometry();const f=feature(),profile=profileFor(f);$('editFeature').disabled=!f||selectionMembers().length>1;$('detailPanel').hidden=!f;$('workspace').classList.toggle('hasSelection',!!f);$('featureName').textContent=f?plantPresentation(f).title:'';$('scientificName').textContent=profile?.scientificName||'';$('scientificName').hidden=!profile?.scientificName;$('scientificNote').textContent=profile?.scientificNote||'';$('scientificNote').hidden=!profile?.scientificNote;$('cultivarRow').hidden=f?.group!=='plants'||!profile?.cultivar;$('cultivarValue').textContent=f?plantPresentation(f).cultivar:'';$('aboutSection').hidden=!profile?.about;$('aboutHeading').textContent='About';$('aboutText').textContent=profile?.about||'';renderPlantPhoto(profile);$('sourceLinks').replaceChildren();for(const source of new Map([...(profile?.aboutSources||[]),...(profile?.seasonal?.sources||[]),...(f?.group==='plants'&&profile?.matureSize?.source?[profile.matureSize.source]:[]),...(f?.group==='plants'&&profile?.pollination?.source?[profile.pollination.source]:[])].map(s=>[s.url,s])).values()){const a=document.createElement('a');a.textContent=source.title;a.href=source.url;a.target='_blank';a.rel='noopener';$('sourceLinks').appendChild(a)}$('seasonalRecord').hidden=!profile?.seasonal;$('floweringWindow').textContent=profile?.seasonal?.floweringLabel||'';$('harvestWindow').textContent=profile?.seasonal?.harvestLabel||'';$('seasonalNote').textContent=profile?.seasonal?.note||'';renderGrowth(f,profile);renderPollination(f,profile);$('featureCategory').textContent=f?(profile.kind||groups[f.group]):'';$('detail').textContent=f?f.note:'';$('detail').hidden=!f?.note;$('positionBadge').hidden=!f?.positionStatus;$('positionBadge').textContent=f?.positionStatus==='estimated'?'Approximate position':f?.positionStatus==='confirmed'?'Confirmed position':'';$('identityBadge').hidden=f?.identityStatus!=='unconfirmed';$('plantRecord').hidden=f?.group!=='plants';$('transplantedValue').textContent=f?.transplantedLabel||'Not recorded';$('supplierValue').textContent=f?.supplier||'Not recorded';$('supplierUnconfirmed').hidden=f?.supplierStatus!=='unconfirmed';$('groupInfo').hidden=f?.shape!=='multipoint';$('groupInfo').textContent=f?.shape==='multipoint'?f.points.length+' marked positions':'';const basic=!!f&&['structures','paving','utilities','garden'].includes(f.group);
$('detailPanel').classList.toggle('basic-details',basic);
$('featureCategory').hidden=basic;
$('detail').hidden=basic||!f?.note;
$('featureMeta').textContent=!basic&&f?(f.positionStatus==='confirmed'?'Fixed reference':''):'';
$('featureMeta').hidden=!$('featureMeta').textContent;
$('positionRow').hidden=basic||(!$('featureMeta').textContent&&!f?.positionStatus);
if(f?.group==='plants'){$('detail').hidden=true;$('plantRecord').hidden=true;$('positionRow').hidden=true;$('groupInfo').hidden=true;$('identityBadge').hidden=true;}renderPlantings(f);for(const g of plantGroups)$('browse-'+g.id).setAttribute('aria-pressed',g.members.some(isSelectedPlant));}

function renderPlantings(f){
 const section=$('plantingsSection'),list=$('plantingsList'),all=$('allPlantings');list.replaceChildren();
 section.hidden=f?.group!=='plants'||!!profileFor(f)?.hidePlantingRecords;if(section.hidden)return;
 const g=plantGroups.find(g=>g.key===plantKey(f));if(!g)return;
 const batches=[...g.members.reduce((m,record)=>{const key=plantingKey(record);if(!m.has(key))m.set(key,{key,members:[]});m.get(key).members.push(record);return m;},new Map()).values()]
  .sort((a,b)=>(a.members[0].transplanted||'9999').localeCompare(b.members[0].transplanted||'9999')||(a.members[0].supplier||'').localeCompare(b.members[0].supplier||''));
 const multi=g.members.reduce((n,item)=>n+markerPoints(item).length,0)>1,groupView=!!selectedPlantGroup;
 $('plantingsHeading').textContent='Planting history';
 all.hidden=!multi||groupView;all.textContent='All plantings';all.onclick=()=>selectPlantGroup(g.id);
 const years=new Map();
 for(const batch of batches){
  const record=batch.members[0],date=String(record.transplanted||''),match=/^(\d{4})(?:-(0[1-9]|1[0-2]))?(?:-\d{2})?$/.exec(date);
  const year=match?match[1]:'Undated';
  let group=years.get(year);
  if(!group){group=document.createElement('section');group.className='planting-year';const label=document.createElement('h4');label.className='planting-year-label';label.textContent=year;group.appendChild(label);list.appendChild(group);years.set(year,group);}
  const row=document.createElement(multi?'button':'div');row.className='planting-row';
  const title=document.createElement('span');title.className='planting-title';
  title.textContent=match?(match[2]?new Intl.DateTimeFormat('en',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(+match[1],+match[2]-1,1))):'Month not recorded'):(record.transplantedLabel||'Date not recorded');
  const legacy=!match&&record.supplier==='Legacy';
  if(legacy){title.textContent='Legacy';row.classList.add('legacy-row');}
  row.appendChild(title);
  const source=document.createElement('span');source.className='planting-source';source.textContent=legacy?(record.locationLabel||record.plantingLabel||''):(record.supplier||'Source not recorded');if(source.textContent)row.appendChild(source);
  const count=batch.members.reduce((n,item)=>n+markerPoints(item).length,0);
  if(multi){const quantity=document.createElement('span');quantity.className='planting-count';quantity.textContent=count+' mapped';quantity.title='Mapped locations in this planting';row.appendChild(quantity);
   row.type='button';row.dataset.planting=record.id;row.dataset.plantingGroup=batch.key;
   row.setAttribute('aria-label',`${title.textContent}${match?' '+year:''}, ${source.textContent}, ${count} mapped location${count===1?'':'s'}`);
   row.setAttribute('aria-pressed',String(!groupView&&(selectedPlantingGroup===batch.key||(!selectedPlantingGroup&&selectedPointIndex===null&&batch.members.length===1&&selected===record.id))));
   row.onclick=()=>{select(record.id,'',batch.key);[...$('plantingsList').querySelectorAll('.planting-row')].find(e=>e.dataset?.plantingGroup===batch.key)?.focus({preventScroll:true});};
  }
  group.appendChild(row);
 }
}

// Capture the browsing view once, not again when moving between records.
function openMapArea(){
 const r=c.getBoundingClientRect(),full={x:0,y:0,width:W,height:H};
 if($('detailPanel').hidden)return full;
 const p=$('detailPanel').getBoundingClientRect();
 const left=Math.max(0,(p.left-r.left)*W/r.width),right=Math.min(W,((p.left+p.width)-r.left)*W/r.width);
 const top=Math.max(0,(p.top-r.top)*H/r.height),bottom=Math.min(H,((p.top+p.height)-r.top)*H/r.height);
 if(right<=left||bottom<=top)return full;
 return [{x:0,y:0,width:left,height:H},{x:right,y:0,width:W-right,height:H},{x:0,y:0,width:W,height:top},{x:0,y:bottom,width:W,height:H-bottom}].sort((a,b)=>b.width*b.height-a.width*a.height)[0];
}
function focusFeature(closer=false){
 const f=feature();if(!f)return;const from={cx,cy,scale};
 const points=selectionPoints(),space=openMapArea();
 const bounds=ps=>({xmin:Math.min(...ps.map(p=>p[0])),xmax:Math.max(...ps.map(p=>p[0])),ymin:Math.min(...ps.map(p=>p[1])),ymax:Math.max(...ps.map(p=>p[1]))});
 // One nearby fixed landmark gives the selection a recognizable setting.
 if(!closer&&f.group==='plants'){
  const landmarks=DATA.features.filter(item=>['house','wellhouse','shed','lean_to','gas_tank'].includes(item.id)&&$('layer-'+item.group)?.checked);
  const ranked=landmarks.map(item=>({item,distance:Math.min(...item.points.flatMap(a=>points.map(b=>Math.hypot(a[0]-b[0],a[1]-b[1]))))})).sort((a,b)=>a.distance-b.distance);
  if(ranked[0]?.distance<=85)points.push(...ranked[0].item.points);
 }
 const b=bounds(points),padding=closer?16:32,minSpan=closer?40:100;
 const targetScale=Math.min((space.width-64)/Math.max(minSpan,b.xmax-b.xmin+padding),(space.height-64)/Math.max(minSpan,b.ymax-b.ymin+padding));
 scale=Math.max(.1,Math.min(closer?12:6.5,targetScale));
 cx=(b.xmin+b.xmax)/2-(space.x+space.width/2-W/2)/scale;
 cy=(b.ymin+b.ymax)/2+(space.y+space.height/2-H/2)/scale;
 const target={cx,cy,scale};({cx,cy,scale}=from);moveCamera(target,!closer);
}
function select(id,groupKey='',plantingGroupKey='',pointIndex=null){
 closePlantChoices();
 const priorProfile=feature()?.group==='plants'?plantKey(feature()):selected,priorScroll=$('detailPanel').scrollTop;
 stopCamera();if(edit)finishEdit(true);
 const f=DATA.features.find(f=>f.id===id),isNew=id!==selected||groupKey!==selectedPlantGroup||plantingGroupKey!==selectedPlantingGroup||pointIndex!==selectedPointIndex;
 if(f&&!selectionView){selectionView={cx,cy,scale,fit:atFit};selectionReturnFocus=document.activeElement;}
 selected=f?id:'';selectedPointIndex=f?pointIndex:null;selectedPlantGroup=f?groupKey:'';selectedPlantingGroup=f?plantingGroupKey:'';$('feature').value=selected;
 if(f)$('layer-'+f.group).checked=true;
 closeNav();updateDetails();
 if(isNew)$('detailPanel').scrollTop=(f?.group==='plants'?plantKey(f):f?.id)===priorProfile?priorScroll:0;
 // Read the new layout after the sidebar or sheet has opened.
 resize();
 if(f&&isNew)focusFeature();else if(!f&&selectionView){const target=selectionView;selectionView=null;moveCamera(target);}
}
function locate(){focusFeature(true);}
function finishEdit(commit){if(!edit)return;const pts=editPoints();if(commit&&!rebuildGeometry()){commit=false;status(geometryError)}if(!commit){pts.splice(0,pts.length,...JSON.parse(JSON.stringify(edit.before)));status('Edit cancelled')}else if(JSON.stringify(pts)!==JSON.stringify(edit.before)){markChanged();status('Edit applied · Export map to keep a copy')}edit=null;$('editFeature').textContent='Edit shape';$('edit').textContent='Adjust perimeter';$('cancelEdit').hidden=true;$('doneEdit').hidden=true;updateDetails();draw();}
function startEdit(id){if(!editorMode)return;selectedPointIndex=null;selectedPlantGroup='';selectedPlantingGroup='';closeNav();if(edit?.id===id){finishEdit(true);return}finishEdit(true);measure=false;$('measure').setAttribute('aria-pressed',false);if(id!=='perimeter'){$('layer-'+feature().group).checked=true;locate()}else{select('');$('working').checked=true;fit()}edit={id,before:JSON.parse(JSON.stringify(id==='perimeter'?DATA.working:feature().points))};$('cancelEdit').hidden=false;$('doneEdit').hidden=false;$(id==='perimeter'?'edit':'editFeature').textContent='Done';status(id==='perimeter'?'Drag perimeter corners · Done to apply':'Drag numbered points · Done to apply');draw();}
function inside(p,poly){let v=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])v=!v}return v;}
function hit(x,y){const p=world(x,y),candidates=DATA.features.filter(visible);const near=nearbyPlants(x,y);if(near.length)return near[0];const stump=candidates.find(f=>(f.group==='references'||f.id==='power_pole')&&distance(screen(f.points[0]),[x,y])<Math.max(16,f.id==='power_pole'?poleDisplayRadius(f)+4:16));if(stump)return stump;const tank=candidates.find(f=>f.id==='gas_tank'&&distance(p,f.points[0])<=tankRadius(f)+4/scale);if(tank)return tank;return candidates.filter(f=>f.shape==='polygon'&&insideMulti(p,cleanGeometry[f.id])).sort((a,b)=>multiArea(cleanGeometry[a.id])-multiArea(cleanGeometry[b.id]))[0];}
c.onpointerdown=e=>{closePlantChoices();stopCamera();const p=eventPoint(e);pointers.set(e.pointerId,p);c.setPointerCapture(e.pointerId);if(pointers.size===2){const [a,b]=[...pointers.values()];pinch={distance:distance(a,b),scale,anchor:world((a[0]+b[0])/2,(a[1]+b[1])/2)};drag=null;return}if(pointers.size>2)return;let index=-1;if(edit){let best=22;editPoints().forEach((q,i)=>{const d=distance(screen(q),p);if(d<best){best=d;index=i}})}drag={start:p,cx,cy,index,moved:false};};
c.onpointermove=e=>{if(!pointers.has(e.pointerId))return;const p=eventPoint(e);pointers.set(e.pointerId,p);if(pinch&&pointers.size>=2){atFit=false;const [a,b]=[...pointers.values()],mid=[(a[0]+b[0])/2,(a[1]+b[1])/2];scale=Math.min(35,Math.max(.4,pinch.scale*distance(a,b)/Math.max(1,pinch.distance)));cx=pinch.anchor[0]-(mid[0]-W/2)/scale;cy=pinch.anchor[1]+(mid[1]-H/2)/scale;draw();return}if(!drag)return;if(distance(p,drag.start)>3)drag.moved=true;if(drag.index>=0){editPoints()[drag.index]=world(...p)}else{atFit=false;cx=drag.cx-(p[0]-drag.start[0])/scale;cy=drag.cy+(p[1]-drag.start[1])/scale}draw();};
c.onpointerup=e=>{const p=eventPoint(e);pointers.delete(e.pointerId);if(pinch){if(pointers.size<2)pinch=null;drag=null;return}if(drag&&!drag.moved&&drag.index<0&&!edit){if(measure){if(measurement.length===2)measurement=[];measurement.push(world(...p));status(measurement.length===1?'Select the second point':distance(...measurement).toFixed(1)+' ft · grid distance');draw()}else{const matches=nearbyPlants(...p);const nearestDistance=f=>Math.min(...markerPoints(f).map(q=>distance(screen(q),p)));const direct=matches.length&&nearestDistance(matches[0])<=markerRadius(matches[0])+3&&(matches.length===1||nearestDistance(matches[1])-nearestDistance(matches[0])>2);if(direct)selectMapPlant(matches[0],...p);else if(matches.length>1)showPlantChoices(matches,...p);else{const f=hit(...p);if(f)selectMapPlant(f,...p)}}}drag=null;};
c.onpointercancel=e=>{pointers.delete(e.pointerId);drag=null;pinch=null};
c.addEventListener('wheel',e=>{stopCamera();atFit=false;e.preventDefault();const p=eventPoint(e),anchor=world(...p);scale=Math.min(35,Math.max(.4,scale*Math.exp(-e.deltaY*.001)));cx=anchor[0]-(p[0]-W/2)/scale;cy=anchor[1]+(p[1]-H/2)/scale;draw()},{passive:false});
$('closePlantChoices').onclick=closePlantChoices;
$('feature').onchange=e=>select(e.target.value);$('editFeature').onclick=()=>{if(feature())startEdit(feature().id)};$('edit').onclick=()=>startEdit('perimeter');$('cancelEdit').onclick=()=>finishEdit(false);
$('plus').onclick=()=>{stopCamera();atFit=false;scale=Math.min(35,scale*1.3);draw()};$('minus').onclick=()=>{stopCamera();atFit=false;scale=Math.max(.4,scale/1.3);draw()};$('fit').onclick=fit;
for(const id of ['aerial','plan'])$(id).onclick=()=>{mode=id;for(const key of ['aerial','plan'])$(key).setAttribute('aria-pressed',key===mode);$('year').disabled=mode==='plan';draw()};$('year').onchange=draw;
for(const id of ['working','boundary','grid',...Object.keys(groups).map(g=>'layer-'+g)])$(id).onchange=()=>{if(edit)finishEdit(true);draw()};
$('measure').onclick=()=>{if(!editorMode)return;finishEdit(true);measure=!measure;$('measure').setAttribute('aria-pressed',measure);status(measure?'Select two points to measure':'');};$('clear').onclick=()=>{measurement=[];status(measure?'Select two points to measure':'');draw()};
$('export').onclick=()=>{if(!editorMode)return;finishEdit(true);const payload={type:'property-atlas-edits',version:1,revision:DATA.revision,crs:DATA.crs,corners:DATA.working,names:DATA.cornerNames,features:DATA.features,plantProfiles:DATA.plantProfiles,yearViewed:$('year').value,accuracy:'Owner-positioned map geometry; not survey verified'};const a=document.createElement('a');const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));a.href=url;a.download='Grey_Property_Map_Edits_'+DATA.revision+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);changed=false;$('saveStatus').hidden=false;$('saveStatus').textContent='Edits exported';status('Exported · Keep the JSON file to restore or share edits')};
function validPoints(pts,n){return Array.isArray(pts)&&pts.length>=n&&pts.length<=500&&pts.every(p=>Array.isArray(p)&&p.length===2&&p.every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<10000))}
function validateImport(o){if(o.crs!==DATA.crs)throw Error('This file uses a different map coordinate system.');if(!validPoints(o.corners,4)||o.corners.length!==4)throw Error('The perimeter must contain four valid corners.');if(o.features){if(!Array.isArray(o.features)||o.features.length<1||o.features.length>DATA.features.length)throw Error('The file contains an invalid number of mapped features.');const ids=new Set();for(const f of o.features){const original=BASE.features.find(x=>x.id===f.id);if(!original||ids.has(f.id)||f.shape!==original.shape||!validPoints(f.points,f.shape==='polygon'?3:1)||f.shape==='point'&&f.points.length!==1)throw Error('A feature has invalid or incompatible geometry.');ids.add(f.id)}}return o;}
$('import').onclick=()=>{if(editorMode)$('importFile').click()};$('importFile').onchange=async e=>{if(!editorMode)return;try{const file=e.target.files[0];if(!file)return;if(file.size>2000000)throw Error('Choose a map-edit JSON file smaller than 2 MB.');const o=validateImport(JSON.parse(await file.text()));finishEdit(false);DATA.working=JSON.parse(JSON.stringify(o.corners));if(o.features)for(const f of o.features)DATA.features.find(x=>x.id===f.id).points=JSON.parse(JSON.stringify(f.points));if(aerialSources[o.yearViewed])$('year').value=o.yearViewed;changed=false;$('saveStatus').hidden=false;$('saveStatus').textContent='Edits imported';updateDetails();fit();status('Imported your saved geometry')}catch(err){status('Import failed: '+err.message)}finally{e.target.value=''}};
window.addEventListener('beforeunload',e=>{if(changed||(edit&&JSON.stringify(editPoints())!==JSON.stringify(edit.before))){e.preventDefault();e.returnValue=''}});
// The editor's Features list is built from DATA so every mapped item can be chosen.
function renderFeatureOptions(){
 const select=$('feature'),order=['plants','references','structures','paving','utilities','garden'];
 for(const f of DATA.features)if(!order.includes(f.group))order.push(f.group);
 const labelFor=f=>{if(f.group!=='plants')return f.name||f.label||f.id;const p=profileFor(f);return [p.commonName||f.name,p.cultivar,f.transplantedLabel,f.locationLabel||(!f.transplantedLabel&&f.plantingLabel)].filter(Boolean).join(' · ');};
 const all=document.createElement('option');all.value='';all.textContent='All features';select.replaceChildren(all);
 for(const group of order){
  const items=DATA.features.filter(f=>f.group===group).map(f=>({f,text:labelFor(f)})).sort((a,b)=>a.text.localeCompare(b.text));if(!items.length)continue;
  const counts=new Map(),seen=new Map();for(const i of items)counts.set(i.text,(counts.get(i.text)||0)+1);
  const optgroup=document.createElement('optgroup');optgroup.label=groups[group]||group;
  for(const i of items){const o=document.createElement('option');o.value=i.f.id;let text=i.text;if(counts.get(text)>1){const n=(seen.get(text)||0)+1;seen.set(text,n);text+=' · '+n;}o.textContent=text;optgroup.appendChild(o);}
  select.appendChild(optgroup);
 }
 select.value=selected;
}
renderFeatureOptions();
$('sides').innerHTML=DATA.sides.map((s,i)=>'<div class="row"><span>'+['North','East','South','West'][i]+'</span><span>'+s.toFixed(1)+' ft</span></div>').join('');rebuildGeometry();updateDetails();const layoutObserver=new ResizeObserver(()=>{resize();if(feature()&&!edit)focusFeature()});layoutObserver.observe(c);layoutObserver.observe($('detailPanel'));

function closeDetails(){select('');const target=selectionReturnFocus?.isConnected&&selectionReturnFocus.getClientRects().length?selectionReturnFocus:($('layersButton').getClientRects().length?$('layersButton'):$('plantSearch'));target?.focus?.({preventScroll:true});}
$('closeSelection').onclick=closeDetails;
$('doneEdit').onclick=()=>finishEdit(true);
function closeNav(){$('workspace').classList.remove('navOpen');$('layersButton').setAttribute('aria-expanded',false)}
$('layersButton').onclick=()=>{const open=$('workspace').classList.toggle('navOpen');$('layersButton').setAttribute('aria-expanded',open);};
$('closeNav').onclick=()=>{closeNav();$('layersButton').focus()};$('navShade').onclick=closeNav;
window.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('plantChoices').hidden){closePlantChoices();return;}if($('workspace').classList.contains('navOpen')){closeNav();$('layersButton').focus();return;}if(edit)finishEdit(false);else{closeDetails();closeNav()}}});


c.addEventListener('pointermove',e=>{if(!drag&&!edit&&!measure){const q=eventPoint(e);c.style.cursor=hit(...q)?'pointer':'grab'}});

$('plantSearch').oninput=refreshBrowse;
$('plantSearch').onkeydown=e=>{if(e.key==='Enter'){const g=[...plantGroups].sort((a,b)=>(profileFor(a.members[0]).commonName||'').localeCompare(profileFor(b.members[0]).commonName||'')||(profileFor(a.members[0]).cultivar||'').localeCompare(profileFor(b.members[0]).cultivar||'')).find(g=>g.members.some(browseMatches));if(g)selectPlantGroup(g.id)}else if(e.key==='Escape'){$('plantSearch').value='';refreshBrowse();e.stopPropagation();}};
$('clearSearch').onclick=()=>{$('plantSearch').value='';refreshBrowse();$('plantSearch').focus()};
for(const activity of ['all','flowering','harvest'])$('season-'+activity).onclick=()=>{seasonActivity=activity;$('layer-plants').checked=true;refreshBrowse()};
$('seasonMonth').onchange=e=>{seasonMonth=Number(e.target.value);refreshBrowse()};
$('prevMonth').onclick=()=>{seasonMonth=(seasonMonth+10)%12+1;refreshBrowse()};
$('nextMonth').onclick=()=>{seasonMonth=seasonMonth%12+1;refreshBrowse()};
$('thisMonth').onclick=()=>{seasonMonth=currentMonth();refreshBrowse()};
$('editorToggle').onchange=e=>setEditorMode(e.target.checked);
for(const g of plantGroups)$('browse-'+g.id).onclick=()=>selectPlantGroup(g.id);
refreshBrowse();

$('showMatches').onclick=showMatches;

// Offline: sw.js keeps the page, code and data; the Offline panel also saves every photo and aerial.
const MEDIA_CACHE='media-v1';
const offlineReady='serviceWorker' in navigator&&'caches' in window&&window.isSecureContext&&location.protocol.startsWith('http');
const mediaUrls=()=>[...new Set([...Object.values(DATA.plantPhotos).map(p=>p.src),...Object.values(aerialSources)])].map(u=>new URL(u,location.href).href);
async function refreshOffline(note=''){
 const cache=await caches.open(MEDIA_CACHE),urls=mediaUrls();let saved=0;for(const u of urls)if(await cache.match(u))saved++;
 $('offlineStatus').textContent=(saved===urls.length?'All '+urls.length+' photos and aerials are saved on this device.':saved?saved+' of '+urls.length+' photos and aerials are saved on this device.':'Photos and aerials load when viewed. Save them to browse without a signal.')+(note?' '+note:'');
 $('saveOffline').hidden=saved===urls.length;
}
if(offlineReady){
 navigator.serviceWorker.register('sw.js').catch(()=>{});
 $('offlineSection').hidden=false;refreshOffline();
 $('saveOffline').onclick=async()=>{
  const button=$('saveOffline'),cache=await caches.open(MEDIA_CACHE),urls=mediaUrls();let done=0,failed=0;button.disabled=true;
  for(const u of urls){if(!(await cache.match(u))){try{const res=await fetch(u);if(res.ok)await cache.put(u,res);else failed++;}catch(e){failed++;}}done++;$('offlineStatus').textContent='Saving '+done+' of '+urls.length+'…';}
  button.disabled=false;refreshOffline(failed?failed+' could not be saved; try again with a better signal.':'');
 };
}

// Map overlays: mature size and pollination.
for(const id of ['showMature','showPollination'])$(id).onchange=()=>{updateOverlayLegend();draw();};

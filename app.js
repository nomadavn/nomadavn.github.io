/* ================= CONFIGURACIÓN ================= */
const FIREBASE_CONFIG = {
  apiKey:"AIzaSyDBSieT2aJYXLOIJcInY5S6I9NnSVny29M",
  authDomain:"nomada-4a182.firebaseapp.com",
  projectId:"nomada-4a182",
  storageBucket:"nomada-4a182.firebasestorage.app",
  messagingSenderId:"475851285073",
  appId:"1:475851285073:web:b880e427175614daf28e70"
};
const SDK="https://www.gstatic.com/firebasejs/10.12.2/";
const SHARE_BASE="https://workers-playground-long-sound-95a6.nomadavn.workers.dev/j/";
const PAGE_SIZE=12;
const CACHE_KEY="nomada_catalogo_pro_v1";
const TITLE=document.title;
const $=id=>document.getElementById(id);
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
}[c]));
const norm=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
const save=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value))}catch{}};
const plainDate=value=>{
  if(value?.toDate)return value.toDate().toISOString();
  return typeof value==="string"?value:"";
};
const safeURL=(value,image=false)=>{
  if(typeof value!=="string"||!value.trim()||value==="#")return "";
  try{
    const url=new URL(value,location.href);
    if(!["https:","http:"].includes(url.protocol))return "";
    if(!image&&url.protocol!=="https:")return "";
    return url.href;
  }catch{return ""}
};
const dateText=value=>{
  if(!value)return "";
  const d=new Date(value);
  return Number.isNaN(d.getTime())?"":d.toLocaleDateString("es-AR",{day:"numeric",month:"short",year:"numeric"});
};
const heart=active=>`<svg class="icon" viewBox="0 0 24 24" fill="${active?"currentColor":"none"}" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/></svg>`;
let games=[],filtered=[],featured=[],heroPosition=0,active=null;
let currentUser=null,authCreating=false,seasonIndex=0,downloadPlatform="pc";
let page=1,platform="all",category="",favoritesOnly=false,query="",sort="recent";
let listMode=read("nomada_pro_list",false);
let favorites=new Set(Array.isArray(read("nomada_favs",[]))?read("nomada_favs",[]):[]);
let ratingToken=0,commentToken=0,ratingBusy=false;
let imageList=[],imagePosition=0;
let synopsisExpanded=false,synopsisParagraphs=[];
let authPromise=null,dbPromise=null,initialLinkHandled=false;
let catsOpen=false,modalNotice=false,toastTimer,libFilter="",heroTimer=null,replyTo="",comments=[],blockedSet=new Set();
let lists=read("nomada_listas",{}),seen=read("nomada_vistas",{});
if(!lists||typeof lists!=="object"||Array.isArray(lists))lists={};
if(!seen||typeof seen!=="object"||Array.isArray(seen))seen={};

function toast(text){
  clearTimeout(toastTimer);
  $("toast").textContent=text;$("toast").hidden=false;
  toastTimer=setTimeout(()=>$("toast").hidden=true,3200);
}
function isMember(){return !!currentUser&&!currentUser.isAnonymous}
function concealed(marked){return !!marked&&!isMember()}
function openDialog(id){
  const d=$(id);
  if(!d.open)d.showModal();
  document.documentElement.style.overflow="hidden";
}
function closeDialog(id){$(id).close()}
document.querySelectorAll("dialog").forEach(d=>{
  d.addEventListener("close",()=>{
    if(!document.querySelector("dialog[open]"))document.documentElement.style.overflow="";
  });
  if(d.id!=="ageDialog")d.addEventListener("click",e=>{
    if(e.target!==d)return;
    const r=d.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();
  });
});
document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>closeDialog(b.dataset.close));
$("brandLogo").onerror=()=>{$("brandLogo").hidden=true;$("brandFallback").hidden=false};
$("year").textContent=new Date().getFullYear();

/* ================= FIREBASE ================= */
async function database(){
  if(!dbPromise)dbPromise=(async()=>{
    const [a,fs]=await Promise.all([import(SDK+"firebase-app.js"),import(SDK+"firebase-firestore.js")]);
    const app=a.getApps().length?a.getApp():a.initializeApp(FIREBASE_CONFIG);
    return {app,fs,db:fs.getFirestore(app)};
  })().catch(e=>{dbPromise=null;throw e});
  return dbPromise;
}
async function authentication(){
  if(!authPromise)authPromise=(async()=>{
    const F=await database(),am=await import(SDK+"firebase-auth.js");
    const auth=am.getAuth(F.app);
    await new Promise((resolve,reject)=>{
      let first=true;
      am.onAuthStateChanged(auth,u=>{
        currentUser=u;
        updateAccount();
        if(first){first=false;resolve()}
      },reject);
    });
    return {...F,am,auth};
  })().catch(e=>{authPromise=null;throw e});
  return authPromise;
}
async function votingAuth(){
  const F=await authentication();
  if(!F.auth.currentUser)await F.am.signInAnonymously(F.auth);
  return F;
}
function friendlyError(e){
  const messages={
    "auth/invalid-credential":"El correo o la contraseña no son correctos.",
    "auth/email-already-in-use":"Ese correo ya tiene una cuenta.",
    "auth/weak-password":"Elegí una contraseña de al menos 6 caracteres.",
    "auth/invalid-email":"Revisá el correo electrónico.",
    "auth/popup-closed-by-user":"La ventana de Google se cerró antes de terminar.",
    "auth/popup-blocked":"El navegador bloqueó la ventana de Google.",
    "auth/unauthorized-domain":"Este dominio no está autorizado en Firebase.",
    "auth/operation-not-allowed":"Este método de acceso no está habilitado.",
    "auth/network-request-failed":"No se pudo conectar. Revisá tu conexión.",
    "auth/too-many-requests":"Demasiados intentos. Probá nuevamente más tarde.",
    "permission-denied":"No tenés permiso para esta operación. Revisá la verificación de tu cuenta y las reglas de Firestore."
  };
  return messages[e?.code]||"No se pudo completar la operación. Intentá nuevamente.";
}

/* ================= CATÁLOGO ================= */
const HOSTS={"mega.nz":"Mega","mega.io":"Mega","pixeldrain.com":"Pixeldrain","pixeldrain.net":"Pixeldrain","gofile.io":"Gofile","mixdrop.ag":"Mixdrop","mixdrop.co":"Mixdrop","mixdrop.to":"Mixdrop","mixdrop.club":"Mixdrop","mixdrop.sx":"Mixdrop","mediafire.com":"MediaFire","drive.google.com":"Google Drive","docs.google.com":"Google Drive","1fichier.com":"1Fichier","workupload.com":"Workupload","dropbox.com":"Dropbox","buzzheavier.com":"BuzzHeavier","krakenfiles.com":"Krakenfiles","uploadhaven.com":"UploadHaven","datanodes.to":"DataNodes","send.cm":"Send.cm","terabox.com":"Terabox","1drv.ms":"OneDrive","onedrive.live.com":"OneDrive","catbox.moe":"Catbox","anonfiles.com":"AnonFiles","vikingfile.com":"VikingFile","qiwi.gg":"Qiwi","ranoz.gg":"Ranoz"};
function hostName(u,fallback){
  try{
    const parts=new URL(u).hostname.toLowerCase().replace(/^www\./,"").split(".");
    for(let i=0;i<parts.length-1;i++){const k=parts.slice(i).join(".");if(HOSTS[k])return HOSTS[k]}
    const d=parts.length>1?parts[parts.length-2]:parts[0];
    return d?d.charAt(0).toUpperCase()+d.slice(1):fallback;
  }catch{return fallback}
}
// Solo en "Juego para PC" el botón lleva el nombre real del sitio (se detecta del enlace). Traducción y Android siguen con Mega / Mediafire / Drive.
function links(block,byHost){
  const list=[
    ["Mega",safeURL(block?.mega)],
    ["Mediafire",safeURL(block?.mediafire||block?.mf)],
    ["Drive",safeURL(block?.drive||block?.dr)]
  ].filter(([,u])=>u);
  if(byHost){
    list.forEach(l=>{l[0]=hostName(l[1],l[0])});
    const total={},count={};list.forEach(l=>{total[l[0]]=(total[l[0]]||0)+1});
    list.forEach(l=>{if(total[l[0]]>1){count[l[0]]=(count[l[0]]||0)+1;l[0]+=" "+count[l[0]]}});
  }
  return list;
}
function normalizeGame(id,d){
  const base=d.links||{};
  const rawSeasons=Array.isArray(d.temporadas)&&d.temporadas.length?d.temporadas:[{nombre:"Temporada 1",links:base}];
  const seasons=rawSeasons.map((s,i)=>({
    name:String(s.nombre||`Temporada ${i+1}`),
    pc:links(s.links?.pc,true),translation:links(s.links?.traduccion),android:links(s.links?.android)
  }));
  const title=String(d.titulo||"Sin título");
  const categories=[...new Map((Array.isArray(d.categorias)?d.categorias:[]).map(v=>[norm(v),String(v).trim()])).values()].filter(Boolean);
  const g={
    id,slug:String(d.slug||id),title,description:String(d.sinopsis||"Sin sinopsis disponible."),
    size:String(d.peso||""),image:safeURL(d.portadaUrl,true),adult:!!d.portadaAdulta,
    categories,seasons,created:plainDate(d.fechaCreacion),updated:plainDate(d.actualizadoEn),
    featured:!!d.destacado,
    shots:(Array.isArray(d.capturas)?d.capturas:[]).map((u,i)=>({
      url:safeURL(u,true),adult:(d.capturasAdultas||[]).includes(i)
    })).filter(s=>s.url).slice(0,12)
  };
  g.pc=seasons.some(s=>s.pc.length||s.translation.length);
  g.android=seasons.some(s=>s.android.length);
  g.search=norm([title,g.description,...categories].join(" "));
  return g;
}
function categoryButtons(){
  const map=new Map();
  games.forEach(g=>g.categories.forEach(c=>{
    const k=norm(c),item=map.get(k)||{name:c,count:0};
    item.count++;map.set(k,item);
  }));
  const all=[...map].sort((a,b)=>b[1].count-a[1].count);
  if(category&&!map.has(category))category="";
  // Se muestran solo las 3 etiquetas más usadas (y la elegida, si no está entre ellas); el resto aparece con "Ver más".
  const shown=catsOpen?all:all.filter(([k],i)=>i<3||k===category);
  const hidden=all.length-shown.length;
  $("categories").classList.toggle("open",catsOpen);
  $("categories").innerHTML=`<button class="chip" type="button" data-category="" aria-pressed="${!category}">Todas las etiquetas</button>`+
    shown.map(([k,v])=>`<button class="chip" type="button" data-category="${esc(k)}" aria-pressed="${category===k}">${esc(v.name)} <span class="n">${v.count}</span></button>`).join("")+
    (all.length>3?`<button class="chip" type="button" data-morecats="1" aria-expanded="${catsOpen}">${catsOpen?"Ver menos -":"Ver más +"}</button>`:"");
}
function freshness(g){
  const now=Date.now(),created=Date.parse(g.created),updated=Date.parse(g.updated);
  if(created<=now&&now-created<14*864e5)return '<span class="tag accent">Nuevo</span>';
  if(updated<=now&&now-updated<14*864e5)return '<span class="tag gold">Actualizado</span>';
  return "";
}
/* Tiempo relativo en español: "hoy", "hace 3 días", "hace 2 semanas", "hace 1 mes". */
function plural(n,uno,otros){return `${n} ${n===1?uno:otros}`}
function tiempoRelativo(fecha){
  const t=Date.parse(fecha);if(!t)return null;
  const dias=Math.floor((Date.now()-t)/864e5);
  if(dias<0)return null;
  if(dias<1)return "hoy";
  if(dias<7)return "hace "+plural(dias,"día","días");
  if(dias<30)return "hace "+plural(Math.floor(dias/7),"semana","semanas");
  if(dias<365)return "hace "+plural(Math.floor(dias/30),"mes","meses");
  return "hace "+plural(Math.floor(dias/365),"año","años");
}
function fechaCard(g){
  const upd=tiempoRelativo(g.updated),cre=tiempoRelativo(g.created);
  const r=upd||cre;if(!r)return "";
  const verbo=upd?"Actualizado":"Publicado";
  return `<span class="rel-full">${verbo} ${r}</span><span class="rel-short">${r==="hoy"?(upd?"Actualizado hoy":"Hoy"):r.charAt(0).toUpperCase()+r.slice(1)}</span>`;
}
function extracto(texto,max=90){
  const t=String(texto||"").replace(/\s+/g," ").trim();
  if(t.length<=max)return t;
  const corte=t.slice(0,max),ult=corte.lastIndexOf(" ");
  return (ult>40?corte.slice(0,ult):corte).replace(/[\s,.;:–-]+$/,"")+"…";
}
function card(g,o={}){
  const fav=favorites.has(g.slug),blur=concealed(g.adult);
  return `<article class="card">
    <div class="cover">
      ${g.image?`<img src="${esc(g.image)}" width="316" height="129" loading="lazy" decoding="async" alt="" class="${blur?"blur":""}">`:`<div class="cover-placeholder" aria-hidden="true">${esc(g.title[0])}</div>`}
      ${blur?'<div class="cover-label"><span>+18 · Iniciá sesión para ver</span></div>':""}
      <div class="card-tags">${hasNewSeason(g)?'<span class="tag season">Nueva temporada</span>':freshness(g)}</div>
      ${o.rank?`<span class="rank r${Math.min(o.rank,4)}" aria-label="Puesto ${o.rank}">${o.rank}</span>`:""}
      <button class="fav" type="button" data-favorite="${esc(g.slug)}" aria-label="${fav?"Quitar de":"Agregar a"} favoritos: ${esc(g.title)}" aria-pressed="${fav}">${heart(fav)}</button>
    </div>
    <div class="card-body">
      <div class="genres">${g.categories.slice(0,2).map(c=>`<span>${esc(c)}</span>`).join('<span aria-hidden="true">/</span>')}</div>
      <h3 class="card-title"><button type="button" data-game="${esc(g.slug)}">${esc(g.title)}</button></h3>
      ${g.description?`<p class="card-excerpt">${esc(extracto(g.description))}</p>`:""}
      <div class="card-facts"><span class="tag age">+18</span>${g.pc?'<span class="tag">PC</span>':""}${g.android?'<span class="tag green">Android</span>':""}</div>
      <div class="card-meta"><span>${esc(g.size||"Novela visual")}${fechaCard(g)?` · ${fechaCard(g)}`:""}</span><span class="views" data-vis="${esc(g.slug)}"></span></div>
      <button class="card-dl" type="button" data-download="${esc(g.slug)}" aria-label="Descargar ${esc(g.title)}">Descargar</button>
      ${!o.rank&&!o.note&&lists[g.slug]?`<div class="card-note">${lists[g.slug]==="p"?"En tu lista: por jugar":"Terminado"}</div>`:""}
    </div>
  </article>`;
}
function render(){
  const terms=norm(query).split(/\s+/).filter(Boolean);
  filtered=games.filter(g=>
    terms.every(t=>g.search.includes(t))&&
    (!category||g.categories.some(c=>norm(c)===category))&&
    (platform==="all"||g[platform])&&
    (!favoritesOnly||favorites.has(g.slug))&&
    (!libFilter||lists[g.slug]===libFilter)
  );
  filtered.sort((a,b)=>{
    if(sort==="az")return a.title.localeCompare(b.title,"es");
    if(sort==="za")return b.title.localeCompare(a.title,"es");
    if(sort==="popular")return popularScore(b)-popularScore(a)||a.title.localeCompare(b.title,"es");
    if(sort==="foryou"){const d=forYouScore(b)-forYouScore(a);if(d)return d;return popularScore(b)-popularScore(a)}
    const time=g=>Date.parse(sort==="updated"?(g.updated||g.created):g.created)||0;
    return time(b)-time(a)||a.title.localeCompare(b.title,"es");
  });
  const pages=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE));
  page=Math.min(page,pages);
  $("grid").className="grid"+(listMode?" list":"");
  $("grid").innerHTML=filtered.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE).map(g=>card(g)).join("");
  paintAllViews();
  $("grid").setAttribute("aria-busy","false");
  $("empty").hidden=filtered.length>0;
  $("emptyTitle").textContent=favoritesOnly&&!filtered.length?"Todavía no hay favoritos en esta selección":"No encontramos coincidencias";
  $("emptyText").textContent=favoritesOnly?"Guardá juegos con el corazón o probá quitar los otros filtros.":"Probá con otro título o ajustá los filtros.";
  $("resultCount").textContent=`${filtered.length} ${filtered.length===1?"historia":"historias"}`;
  $("favoriteCount").textContent=games.filter(g=>favorites.has(g.slug)).length;
  $("todoCount").textContent=games.filter(g=>lists[g.slug]==="p").length;
  $("doneCount").textContent=games.filter(g=>lists[g.slug]==="t").length;
  $("libFilters").hidden=!(favorites.size||Object.keys(lists).length||favoritesOnly||libFilter);
  [["todoFilter","p"],["doneFilter","t"]].forEach(([id,k])=>{$(id).setAttribute("aria-pressed",String(libFilter===k));$(id).classList.toggle("primary",libFilter===k)});
  const from=filtered.length?(page-1)*PAGE_SIZE+1:0,to=Math.min(page*PAGE_SIZE,filtered.length);
  $("pageInfo").textContent=filtered.length?`Mostrando ${from}–${to} de ${filtered.length} · Página ${page} de ${pages}`:"";
  $("favoritesFilter").setAttribute("aria-pressed",String(favoritesOnly));
  $("favoritesFilter").classList.toggle("primary",favoritesOnly);
  $("gridView").setAttribute("aria-pressed",String(!listMode));
  $("listView").setAttribute("aria-pressed",String(listMode));
  let html="";
  const btn=(n,label,current=false)=>`<button class="btn small" type="button" data-page="${n}" aria-label="Página ${n}" ${current?'aria-current="page"':""}>${label}</button>`;
  if(pages>1){
    if(page>1)html+=btn(page-1,"←");
    const nums=pages<=9?Array.from({length:pages},(_,i)=>i+1):[...new Set([1,2,page-1,page,page+1,pages-1,pages])].filter(n=>n>=1&&n<=pages).sort((a,b)=>a-b);
    nums.forEach((n,i)=>{if(i&&n-nums[i-1]>1)html+='<span aria-hidden="true">...</span>';html+=btn(n,n,n===page)});
    if(page<pages)html+=btn(page+1,"→");
  }
  $("pager").innerHTML=html;
}
function renderFeatured(){
  // El carrusel muestra solo los juegos marcados como "destacado" en el panel (si no hay ninguno, el más reciente).
  const marked=games.filter(g=>g.featured).sort(newestFirst).slice(0,6);
  featured=marked.length?marked:[...games].sort(newestFirst).slice(0,1);
  heroPosition=Math.min(heroPosition,Math.max(0,featured.length-1));
  $("hero").hidden=!featured.length;
  renderRows();
  updateHero();startHero();
}
function startHero(){
  clearInterval(heroTimer);
  return; // sin rotación automática: se cambia de destacado con las flechas o deslizando
  heroTimer=setInterval(()=>{if(!document.hidden&&!active&&!$("hero").matches(":hover"))moveHero(1,true)},6000);
}
function moveHero(d,auto){heroPosition=(heroPosition+d+featured.length)%featured.length;updateHero();if(!auto)startHero()}
function updateHero(){
  const g=featured[heroPosition];if(!g)return;
  $("heroImage").hidden=!g.image;
  if(g.image)$("heroImage").src=g.image;else $("heroImage").removeAttribute("src");
  $("heroImage").classList.toggle("blur",concealed(g.adult));
  $("heroTitle").textContent=g.title;
  $("heroDescription").textContent=g.description;
  $("heroTags").innerHTML='<span class="tag accent">Destacado</span>'+
    (g.pc?'<span class="tag">PC</span>':"")+(g.android?'<span class="tag green">Android</span>':"");
  $("heroIndex").textContent=`${String(heroPosition+1).padStart(2,"0")} / ${String(featured.length).padStart(2,"0")}`;
  $("heroPrev").hidden=$("heroNext").hidden=featured.length<2;
  const rel=tiempoRelativo(g.created);
  $("heroMeta").innerHTML=[g.size?esc(g.size):"",(g.categories||[]).slice(0,3).map(esc).join(" · "),rel?"Publicado "+esc(rel):""].filter(Boolean).map(x=>`<span>${x}</span>`).join("");
  $("heroDots").innerHTML=featured.length>1?featured.map((_,i)=>`<button type="button" class="hero-dot" data-i="${i}" aria-label="Ver destacado ${i+1} de ${featured.length}"${i===heroPosition?' aria-current="true"':""}></button>`).join(""):"";
  const hero=$("hero");hero.classList.remove("swap");void hero.offsetWidth;hero.classList.add("swap");
}
function applyGames(next){
  const activeSlug=active?.slug;
  games=next;
  categoryButtons();annotateSeen();render();renderFeatured();
  document.body.classList.remove("cargando");
  actualizarTrust();
  if(activeSlug){
    const updated=games.find(g=>g.slug===activeSlug);
    if(updated){active=updated;fillGame(false)}
    else closeDialog("gameDialog");
  }
  openInitialLink();
}
function openInitialLink(){
  if(initialLinkHandled||$("ageDialog").open)return;
  const slug=new URLSearchParams(location.search).get("juego");
  const g=games.find(g=>g.slug===slug);
  if(g){initialLinkHandled=true;openGame(g.slug)}
}
async function loadCatalog(){
  const cache=read(CACHE_KEY,null);
  if(cache&&Array.isArray(cache.games))applyGames(cache.games);
  try{
    const F=await database();
    const meta=await F.fs.getDoc(F.fs.doc(F.db,"meta","catalogo"));
    const version=meta.exists()?String(meta.data().version??""):"";
    if(cache&&version&&version===cache.version){$("catalogStatus").textContent="";return}
    const snap=await F.fs.getDocs(F.fs.collection(F.db,"juegos"));
    const next=snap.docs.map(d=>normalizeGame(d.id,d.data()));
    save(CACHE_KEY,{version,games:next});
    applyGames(next);
    $("catalogStatus").textContent=next.length?"":"Todavía no hay juegos publicados.";
  }catch(e){
    console.error(e);
    $("grid").setAttribute("aria-busy","false");
    document.body.classList.remove("cargando");
    if(!cache){games=[];render();$("emptyTitle").textContent="No pudimos cargar el catálogo";$("emptyText").textContent="Revisá tu conexión y volvé a cargar la página."}
    $("catalogStatus").textContent=cache?"Estás viendo una copia guardada. No se pudo comprobar si hay novedades.":"El catálogo no está disponible en este momento.";
  }
}

/* ================= ANALÍTICA, LISTAS Y SINCRONIZACIÓN CON LA CUENTA ================= */
function evento(name,data){try{if(window.gtag)gtag("event",name,data)}catch{}}
const REPORT_EMAIL="tu_correo@example.com"; // correo donde llegan los reportes de enlaces caídos y reclamos
const ADMIN_EMAILS=["braian.diaz.bdm@gmail.com"]; // tiene que coincidir con firestore.rules
const isAdmin=u=>!!u&&!u.isAnonymous&&u.emailVerified&&ADMIN_EMAILS.includes(String(u.email||"").toLowerCase());
const cats=g=>g.categories.map(norm);
const newestFirst=(a,b)=>(Date.parse(b.created)||0)-(Date.parse(a.created)||0);
// Listas personales: favoritos (f), por jugar (p) y terminados (t). "seen" recuerda cuántas temporadas viste de cada juego guardado (para el aviso "Nueva temporada").
const inList=(slug,k)=>k==="f"?favorites.has(slug):lists[slug]===k;
const isSaved=slug=>favorites.has(slug)||!!lists[slug];
const hasNewSeason=g=>!!g&&isSaved(g.slug)&&seen[g.slug]!==undefined&&g.seasons.length>seen[g.slug];
function saveLists(){save("nomada_listas",lists);save("nomada_vistas",seen)}
function annotateSeen(){
  let changed=false;
  games.forEach(g=>{if(isSaved(g.slug)&&seen[g.slug]===undefined){seen[g.slug]=g.seasons.length;changed=true}});
  if(changed){saveLists();uploadLists()}
}
function acknowledgeSeasons(g){
  if(!hasNewSeason(g))return false;
  seen[g.slug]=g.seasons.length;saveLists();uploadLists();return true;
}
function toggleList(slug,k){
  if(lists[slug]===k)delete lists[slug];else lists[slug]=k;
  const g=games.find(x=>x.slug===slug);
  if(g&&isSaved(slug)&&seen[slug]===undefined)seen[slug]=g.seasons.length;
  saveLists();uploadLists();evento("lista",{juego:slug,lista:lists[slug]||"ninguna"});
  render();updateFavoriteButton();
}
function refreshLibrary(){if(games.length){render();renderRows()}updateFavoriteButton()}
let favTimer=null,listsTimer=null,syncedUid="";
function uploadFavs(){
  if(!isMember())return;
  clearTimeout(favTimer);
  favTimer=setTimeout(async()=>{
    try{const F=await authentication();await F.fs.setDoc(F.fs.doc(F.db,"favoritos",F.auth.currentUser.uid),{juegos:[...favorites].slice(0,500),fecha:F.fs.serverTimestamp()})}
    catch(e){console.warn("Favoritos:",e?.code||e)}
  },600);
}
function uploadLists(){
  if(!isMember())return;
  clearTimeout(listsTimer);
  listsTimer=setTimeout(async()=>{
    try{
      const F=await authentication(),keys=Object.keys(lists);
      await F.fs.setDoc(F.fs.doc(F.db,"listas",F.auth.currentUser.uid),{
        pendientes:keys.filter(k=>lists[k]==="p").slice(0,500),terminados:keys.filter(k=>lists[k]==="t").slice(0,500),vistas:seen,fecha:F.fs.serverTimestamp()
      });
    }catch(e){console.warn("Listas:",e?.code||e)}
  },800);
}
async function syncFavs(){
  const u=currentUser;if(!isMember())return;
  try{
    const F=await authentication(),ref=F.fs.doc(F.db,"favoritos",u.uid);
    const snap=await F.fs.getDoc(ref),cloud=snap.exists()?(snap.data().juegos||[]):[];
    let prev="";try{prev=localStorage.getItem("nomada_favs_uid")||""}catch{}
    const next=prev===u.uid?new Set(cloud):new Set([...favorites,...cloud]);
    try{localStorage.setItem("nomada_favs_uid",u.uid)}catch{}
    const same=next.size===cloud.length&&cloud.every(x=>next.has(x));
    favorites=next;save("nomada_favs",[...favorites]);refreshLibrary();
    if(!same)await F.fs.setDoc(ref,{juegos:[...next].slice(0,500),fecha:F.fs.serverTimestamp()});
  }catch(e){console.warn("Favoritos:",e?.code||e)}
}
async function syncLists(){
  const u=currentUser;if(!isMember())return;
  try{
    const F=await authentication(),ref=F.fs.doc(F.db,"listas",u.uid);
    const snap=await F.fs.getDoc(ref),d=snap.exists()?snap.data():{};
    const cloud={};(d.pendientes||[]).forEach(k=>cloud[k]="p");(d.terminados||[]).forEach(k=>cloud[k]="t");
    let prev="";try{prev=localStorage.getItem("nomada_listas_uid")||""}catch{}
    const merged=prev===u.uid?cloud:{...lists,...cloud};
    const nextSeen=prev===u.uid?{...(d.vistas||{})}:{...seen,...(d.vistas||{})};
    try{localStorage.setItem("nomada_listas_uid",u.uid)}catch{}
    lists=merged;seen=nextSeen;saveLists();annotateSeen();refreshLibrary();
    const same=JSON.stringify(Object.keys(cloud).sort())===JSON.stringify(Object.keys(lists).sort());
    if(!snap.exists()||!same)uploadLists();
  }catch(e){console.warn("Listas:",e?.code||e)}
}
function clearLocalAccountData(){
  lists={};seen={};saveLists();favorites=new Set();save("nomada_favs",[]);
  try{["nomada_listas_uid","nomada_favs_uid","nomada_intereses_uid"].forEach(k=>localStorage.removeItem(k))}catch{}
  tastes=emptyTastes();clearTimeout(tastesTimer);saveTastesLocal();syncedUid="";
  refreshLibrary();
}
// Se llama cada vez que alguien entra o sale de su cuenta.
function onSessionChange(){
  if(isMember()&&currentUser.uid!==syncedUid){syncedUid=currentUser.uid;syncFavs();syncLists();syncTastes()}
  if(!isMember())syncedUid="";
}

/* ================= ESTADÍSTICAS PÚBLICAS: VISITAS, FAVORITOS Y DESCARGAS ================= */
// Firestore, colección "estadisticas" (documentos p0..p3). Alimentan "Populares" y "Para vos".
const STAT_WEIGHT={v:1,f:3,d:5};           // cuánto vale cada vista, favorito y descarga
const STAT_HALF_LIFE=45;                    // días: cada 45 días de antigüedad el puntaje vale la mitad
const STAT_NEW_BOOST=10;                    // regalo para que un juego nuevo también aparezca
const STAT_DOCS=4;                          // p0..p3 (tiene que coincidir con firestore.rules y panel.html)
const STAT_CACHE="nomada_stats_v1",STAT_MIN=10; // copia guardada: vale 10 minutos
const ROW_SIZE=12;                          // cuántos juegos muestra cada fila
let stats={},statsT=0,statsPromise=null,statsFail=0;
try{const c=JSON.parse(localStorage.getItem(STAT_CACHE)||"null");if(c&&c.j&&typeof c.j==="object"){stats=c.j;statsT=+c.t||0}}catch{}
const saveStats=()=>{try{localStorage.setItem(STAT_CACHE,JSON.stringify({t:statsT,j:stats}))}catch{}};
function statDoc(slug){let h=0;for(const ch of String(slug))h=(h*31+ch.charCodeAt(0))>>>0;return "p"+(h%STAT_DOCS)}
function loadStats(force){
  if(!force&&statsT&&Date.now()-statsT<STAT_MIN*60000)return Promise.resolve(stats);
  if(statsPromise)return statsPromise;
  if(!force&&statsFail&&Date.now()-statsFail<120000)return Promise.reject(new Error("estadísticas no disponibles por ahora"));
  statsPromise=(async()=>{
    const F=await database();
    const docs=await Promise.all(Array.from({length:STAT_DOCS},(_,i)=>F.fs.getDoc(F.fs.doc(F.db,"estadisticas","p"+i))));
    const j={};
    docs.forEach(d=>{const m=(d.exists()&&d.data().j)||{};for(const k in m){const s=m[k]||{},x=j[k]||(j[k]={v:0,f:0,d:0});x.v+=+s.v||0;x.f+=+s.f||0;x.d+=+s.d||0}});
    stats=j;statsT=Date.now();statsFail=0;saveStats();return j;
  })();
  statsPromise.then(()=>{statsPromise=null;renderRows();paintAllViews();if(sort==="popular"||sort==="foryou")render()},()=>{statsPromise=null;statsFail=Date.now()});
  return statsPromise;
}
async function addStat(slug,field,delta){
  const s=stats[slug]||(stats[slug]={v:0,f:0,d:0});
  if(delta<0&&!((s[field]||0)>0))return;
  s[field]=(s[field]||0)+delta;saveStats();
  try{
    const F=await database();
    await F.fs.setDoc(F.fs.doc(F.db,"estadisticas",statDoc(slug)),{ultimo:slug,j:{[slug]:{[field]:F.fs.increment(delta)}}},{merge:true});
  }catch(e){console.warn("Estadísticas:",e?.code||e)}
}
const rawScore=g=>{const s=stats[g.slug]||{};return (s.v||0)*STAT_WEIGHT.v+(s.f||0)*STAT_WEIGHT.f+(s.d||0)*STAT_WEIGHT.d};
const ageDays=g=>{const t=Math.max(Date.parse(g.created||"")||0,Date.parse(g.updated||"")||0);return t?Math.max(0,(Date.now()-t)/864e5):60};
let popularScore=g=>(rawScore(g)+STAT_NEW_BOOST)*Math.pow(.5,ageDays(g)/STAT_HALF_LIFE);
const viewsText=n=>n>=1000?(Math.round(n/100)/10).toString().replace(".",",")+" mil":String(n);
const EYE='<svg class="icon" style="width:14px;height:14px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>';
function paintViews(slug){
  if(!statsT&&!stats[slug])return;
  const n=stats[slug]?.v||0;
  document.querySelectorAll("[data-vis]").forEach(el=>{if(el.dataset.vis===slug)el.innerHTML=EYE+"<span>"+viewsText(n)+(n===1?" visita":" visitas")+"</span>"});
  if(active&&active.slug===slug)$("gameMeta").textContent=metaText(active);
}
function paintAllViews(){[...new Set([...document.querySelectorAll("[data-vis]")].map(e=>e.dataset.vis))].forEach(paintViews)}
function requestViews(){
  paintAllViews();
  if(statsT&&Date.now()-statsT<STAT_MIN*60000)return;
  loadStats().catch(e=>console.warn("Estadísticas:",e?.code||e));
}
function metaText(g){
  const vn=stats[g.slug]?.v||0;const v=statsT||stats[g.slug]?viewsText(vn)+(vn===1?" visita":" visitas"):"";
  return [g.size,g.pc?"PC":"",g.android?"Android":"","Español",v].filter(Boolean).join(" · ");
}
async function countVisit(g){
  let already=false;try{already=sessionStorage.getItem("nomada_vis_"+g.slug)==="1"}catch{}
  if(!already){try{sessionStorage.setItem("nomada_vis_"+g.slug,"1")}catch{}registerInterest(g,"vista")}
  try{await loadStats()}catch{}
  if(!already)addStat(g.slug,"v",1);
  paintViews(g.slug);
}

/* ================= GUSTOS DE CADA PERSONA: "PARA VOS" ================= */
// Cada vez que abrís, guardás o descargás un juego, suman puntos sus etiquetas y su plataforma. Sin cuenta se guardan en el navegador; con cuenta, también en Firestore (documento "intereses/<tu cuenta>").
const TASTE_POINTS={vista:1,favorito:3,descarga:5};
const TASTE_HALF_LIFE=30;                   // días: los gustos viejos pierden la mitad de su peso
const TASTE_KEY="nomada_intereses_v1";
const emptyTastes=()=>({e:{},p:{},j:{},t:Date.now()});
const tasteMap=m=>{const r={};if(m&&typeof m==="object")for(const k in m){const v=+m[k];if(k&&v>0)r[k]=v}return r};
const cleanTastes=d=>({e:tasteMap(d&&d.e),p:tasteMap(d&&d.p),j:tasteMap(d&&d.j),t:+(d&&d.t)||Date.now()});
let tastes=emptyTastes(),tastesTimer=null,tastesDirty=false;
try{const p=JSON.parse(localStorage.getItem(TASTE_KEY)||"null");if(p)tastes=cleanTastes(p)}catch{}
const hasTastes=()=>Object.keys(tastes.e).length>0;
function saveTastesLocal(){try{localStorage.setItem(TASTE_KEY,JSON.stringify(tastes))}catch{}}
function ageTastes(){
  const days=(Date.now()-tastes.t)/864e5;
  if(days>.01){const k=Math.pow(.5,days/TASTE_HALF_LIFE);["e","p","j"].forEach(m=>{const o=tastes[m];for(const x in o){const v=o[x]*k;if(v<.05)delete o[x];else o[x]=Math.round(v*100)/100}})}
  tastes.t=Date.now();
}
function trim(o,max){const ks=Object.keys(o);if(ks.length>max)ks.sort((a,b)=>o[b]-o[a]).slice(max).forEach(k=>delete o[k])}
function registerInterest(g,type,sign){
  if(!g)return;
  ageTastes();
  const pts=(TASTE_POINTS[type]||0)*(sign||1);
  const add=(o,k)=>{if(!k)return;const v=(o[k]||0)+pts;if(v<.05)delete o[k];else o[k]=Math.round(v*100)/100};
  cats(g).forEach(k=>add(tastes.e,k));
  if(g.pc)add(tastes.p,"pc");
  if(g.android)add(tastes.p,"an");
  add(tastes.j,g.slug);
  trim(tastes.e,200);trim(tastes.j,300);
  saveTastesLocal();uploadTastes();
  if(active)tastesDirty=true;else renderRows();
}
function registerDownload(g){
  if(!g)return;
  const today=new Date().toISOString().slice(0,10);
  let m={};try{m=JSON.parse(localStorage.getItem("nomada_desc_dia")||"{}")||{}}catch{}
  if(m[g.slug]===today)return;
  for(const k in m)if(m[k]!==today)delete m[k];
  m[g.slug]=today;try{localStorage.setItem("nomada_desc_dia",JSON.stringify(m))}catch{}
  addStat(g.slug,"d",1);registerInterest(g,"descarga");
}
function forYouScore(g){
  if(!hasTastes()||!g.categories.length||lists[g.slug]==="t")return 0;
  const e=tastes.e,p=tastes.p,keys=cats(g);
  let s=0;keys.forEach(k=>{s+=e[k]||0});
  if(!s)return 0;
  s/=Math.sqrt(keys.length);
  const tot=(p.pc||0)+(p.an||0);
  if(tot>0)s*=.6+.4*Math.max(g.pc?(p.pc||0)/tot:0,g.android?(p.an||0)/tot:0);
  s*=1+.15*Math.log10(1+rawScore(g));
  s/=1+(tastes.j[g.slug]||0)/4;
  return s;
}
function tasteReason(g){let best=-1,name="";cats(g).forEach((k,i)=>{const v=tastes.e[k]||0;if(v>best){best=v;name=g.categories[i]}});return best>0?name:""}
function forYouList(){
  const r=games.map(g=>({g,s:forYouScore(g)})).filter(x=>x.s>0).sort((a,b)=>b.s-a.s).slice(0,ROW_SIZE).map(x=>({g:x.g,reason:tasteReason(x.g)}));
  if(r.length<6){
    const have=new Set(r.map(x=>x.g.slug));
    [...games].sort((a,b)=>popularScore(b)-popularScore(a)).forEach(g=>{if(r.length<ROW_SIZE&&!have.has(g.slug)&&lists[g.slug]!=="t"){r.push({g,reason:""});have.add(g.slug)}});
  }
  return r;
}
function resetTastes(){
  tastes=emptyTastes();saveTastesLocal();uploadTastes(true);renderRows();
  if(sort==="foryou")render();
  evento("reiniciar_gustos",{});toast("Listo: empezamos de cero con tus recomendaciones.");
}
function uploadTastes(now){
  if(!isMember())return;
  clearTimeout(tastesTimer);
  tastesTimer=setTimeout(async()=>{
    try{const F=await authentication();await F.fs.setDoc(F.fs.doc(F.db,"intereses",F.auth.currentUser.uid),{e:tastes.e,p:tastes.p,j:tastes.j,t:tastes.t,fecha:F.fs.serverTimestamp()})}
    catch(e){console.warn("Intereses:",e?.code||e)}
  },now?0:4000);
}
async function syncTastes(){
  const u=currentUser;if(!isMember())return;
  try{
    const F=await authentication(),ref=F.fs.doc(F.db,"intereses",u.uid),snap=await F.fs.getDoc(ref);
    let prev="";try{prev=localStorage.getItem("nomada_intereses_uid")||""}catch{}
    try{localStorage.setItem("nomada_intereses_uid",u.uid)}catch{}
    let upload=!snap.exists();
    if(snap.exists()){
      const cloud=cleanTastes(snap.data());
      if(prev===u.uid){if(cloud.t>=tastes.t)tastes=cloud;else upload=true}
      else{
        const merged=emptyTastes();
        ["e","p","j"].forEach(m=>{new Set([...Object.keys(tastes[m]),...Object.keys(cloud[m])]).forEach(k=>{merged[m][k]=Math.max(tastes[m][k]||0,cloud[m][k]||0)})});
        merged.t=Math.max(tastes.t,cloud.t);
        upload=JSON.stringify(merged)!==JSON.stringify(cloud);tastes=merged;
      }
    }
    saveTastesLocal();renderRows();if(sort==="foryou")render();
    if(upload&&hasTastes())uploadTastes(true);
  }catch(e){console.warn("Intereses:",e?.code||e)}
}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden"&&tastesTimer&&isMember())uploadTastes(true)});

/* ================= FILAS: POPULARES, PARA VOS Y RELACIONADOS ================= */
function renderRows(){
  const pop=games.length>1?[...games].sort((a,b)=>popularScore(b)-popularScore(a)||newestFirst(a,b)).slice(0,ROW_SIZE):[];
  $("popularSection").hidden=pop.length<2;
  $("popular").innerHTML=pop.map((g,k)=>card(g,{rank:k+1})).join("");
  requestViews();
  if(active)drawRelated(); // "Más como este" incluye los juegos elegidos para vos
}
$("resetTastes").onclick=resetTastes;
// "Más como este": juegos que comparten etiquetas con el que estás mirando (y un empujoncito por tus gustos y los populares).
function relatedGames(g){
  const mine=new Set(cats(g));
  return games.filter(x=>x.slug!==g.slug).map(x=>{
    const k=cats(x),shared=k.filter(c=>mine.has(c)).length;
    return {x,shared,s:shared/Math.sqrt(Math.max(1,k.length*mine.size))+.02*forYouScore(x)+.05*Math.log10(1+rawScore(x))};
  }).filter(r=>r.shared>0).sort((a,b)=>b.s-a.s).slice(0,8).map(r=>r.x);
}
let relatedPaint=null; // lo define el parche "Para vos" (más abajo): mezcla juegos parecidos y elegidos para vos
function drawRelated(){
  if(!active)return;
  if(typeof relatedPaint==="function")relatedPaint();
  else{const list=relatedGames(active);$("relatedSection").hidden=!list.length;$("forYou").innerHTML=list.map(g=>card(g)).join("")}
  paintAllViews();
}

/* ================= FILTROS Y FAVORITOS ================= */
$("search").oninput=e=>{query=e.target.value;page=1;render()};
/* Buscador grande de la portada: sugiere juegos y abre la ficha directo en las descargas. */
(()=>{
  const inp=$("search"),list=$("quickList");
  const cerrar=()=>{list.hidden=true;list.innerHTML=""};
  const pintar=()=>{
    const t=norm(inp.value).split(/\s+/).filter(Boolean);
    if(!t.length){cerrar();return}
    const r=games.filter(g=>t.every(x=>norm(g.title).includes(x))).slice(0,6);
    list.innerHTML=r.map(g=>`<button type="button" data-download="${esc(g.slug)}"><span>${esc(g.title)}</span><span class="q-go">Descargar</span></button>`).join("")
      +`<button type="button" class="q-all" data-quickall="1">${r.length?"Ver todos los resultados":"Sin coincidencias · buscar en el catálogo"}</button>`;
    list.hidden=false;
  };
  inp.addEventListener("input",pintar);
  inp.addEventListener("keydown",e=>{
    if(e.key==="Escape"){cerrar();return}
    if(e.key==="Enter"){e.preventDefault();const b=list.querySelector("button");if(b)b.click()}
  });
  list.addEventListener("click",e=>{
    const all=e.target.closest("[data-quickall]");
    if(all){
      query=inp.value;page=1;render();
      $("catalogo").scrollIntoView({behavior:"smooth",block:"start"});
    }
    cerrar();
  });
  document.addEventListener("click",e=>{if(!e.target.closest("#quick"))cerrar()});
})();
$("sort").onchange=e=>{sort=e.target.value;page=1;render()};
$("platforms").onclick=e=>{
  const b=e.target.closest("[data-platform]");if(!b)return;
  platform=b.dataset.platform;page=1;
  $("platforms").querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));
  render();
};
$("categories").onclick=e=>{
  if(e.target.closest("[data-morecats]")){catsOpen=!catsOpen;categoryButtons();return}
  const b=e.target.closest("[data-category]");if(!b)return;
  category=b.dataset.category;page=1;categoryButtons();render();
};
$("favoritesFilter").onclick=()=>{favoritesOnly=!favoritesOnly;page=1;render()};
$("todoFilter").onclick=()=>{libFilter=libFilter==="p"?"":"p";page=1;render()};
$("doneFilter").onclick=()=>{libFilter=libFilter==="t"?"":"t";page=1;render()};
$("gridView").onclick=()=>{listMode=false;save("nomada_pro_list",false);render()};
$("listView").onclick=()=>{listMode=true;save("nomada_pro_list",true);render()};
$("resetFilters").onclick=()=>{
  query="";category="";platform="all";favoritesOnly=false;libFilter="";page=1;
  $("search").value="";
  $("platforms").querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.platform==="all")));
  categoryButtons();render();
};
$("pager").onclick=e=>{
  const b=e.target.closest("[data-page]");if(!b)return;
  page=Number(b.dataset.page);render();
  $("catalogo").scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
};
$("random").onclick=()=>{
  const pool=filtered.length?filtered:games;
  if(pool.length)openGame(pool[Math.floor(Math.random()*pool.length)].slug);
  else toast("No hay juegos disponibles.");
};
function toggleFavorite(slug){
  const added=!favorites.has(slug);
  if(added)favorites.add(slug);else favorites.delete(slug);
  save("nomada_favs",[...favorites]);
  const g=games.find(x=>x.slug===slug);
  if(g&&isSaved(slug)&&seen[slug]===undefined){seen[slug]=g.seasons.length;saveLists()}
  addStat(slug,"f",added?1:-1);registerInterest(g,"favorito",added?1:-1);
  uploadFavs();uploadLists();evento("favorito",{juego:slug,accion:added?"agregar":"quitar"});
  render();renderRows();updateFavoriteButton();
  toast(added?(isMember()?"Guardado en tus favoritos.":"Guardado en este navegador. Iniciá sesión para tenerlo en todos tus dispositivos."):"Juego eliminado de favoritos.");
}
document.addEventListener("click",e=>{
  const fav=e.target.closest("[data-favorite]");
  if(fav){toggleFavorite(fav.dataset.favorite);return}
  const dl=e.target.closest("[data-download]");
  if(dl){openGame(dl.dataset.download,true);return}
  const game=e.target.closest("[data-game]");
  if(game)openGame(game.dataset.game);
});
$("heroPrev").onclick=()=>moveHero(-1);
$("heroNext").onclick=()=>moveHero(1);
(()=>{let x=null;const h=$("hero");
  h.addEventListener("touchstart",e=>{x=e.touches[0].clientX},{passive:true});
  h.addEventListener("touchend",e=>{if(x===null)return;const d=e.changedTouches[0].clientX-x;x=null;if(Math.abs(d)>50)moveHero(d<0?1:-1)},{passive:true});
})();
$("heroOpen").onclick=()=>{if(featured[heroPosition])openGame(featured[heroPosition].slug)};
$("heroDl").onclick=()=>{if(featured[heroPosition])openGame(featured[heroPosition].slug,true)};
$("heroDots").addEventListener("click",e=>{const b=e.target.closest(".hero-dot");if(!b)return;heroPosition=Number(b.dataset.i)||0;updateHero()});
/* Leve movimiento de la imagen del destacado al mover el mouse (solo computadora). */
if(matchMedia("(hover:hover)").matches&&!matchMedia("(prefers-reduced-motion: reduce)").matches){
  const h=$("hero");
  h.addEventListener("pointermove",e=>{const r=h.getBoundingClientRect();h.style.setProperty("--px",((e.clientX-r.left)/r.width*2-1).toFixed(3));h.style.setProperty("--py",((e.clientY-r.top)/r.height*2-1).toFixed(3))},{passive:true});
  h.addEventListener("pointerleave",()=>{h.style.setProperty("--px",0);h.style.setProperty("--py",0)});
}

/* ================= FICHA Y SINOPSIS ================= */
function openGame(slug,aDescargas){
  const g=games.find(g=>g.slug===slug);if(!g)return;
  active=g;seasonIndex=0;downloadPlatform=g.pc?"pc":"android";synopsisExpanded=false;
  ratingToken++;commentToken++;
  $("commentArea").hidden=true;$("loadComments").hidden=false;
  $("commentList").innerHTML="";$("commentStatus").textContent="";
  $("commentText").value="";
  if(acknowledgeSeasons(g))modalNotice=true;
  fillGame(true);
  openDialog("gameDialog");
  $("gameDialog").scrollTop=0;
  document.title=`${g.title} | Nómada VN`;
  const url=new URL(location.href);url.searchParams.set("juego",g.slug);
  history.replaceState(null,"",url);
  requestAnimationFrame(checkSynopsis);
  loadRating();
  countVisit(g);drawRelated();evento("ver_juego",{juego:g.slug});
  // Desde el botón "Descargar" de una tarjeta, la ficha se abre directo en las descargas.
  if(aDescargas)requestAnimationFrame(()=>requestAnimationFrame(()=>{const d=document.querySelector("#gameDialog .downloads");if(d)d.scrollIntoView({block:"start"})}));
}
function fillGame(reset){
  if(!active)return;
  const g=active;
  seasonIndex=Math.min(seasonIndex,g.seasons.length-1);
  $("gameTitle").textContent=g.title;
  $("gameMeta").textContent=metaText(g);
  $("gameCover").innerHTML=g.image?`<img src="${esc(g.image)}" alt="" class="${concealed(g.adult)?"blur":""}">`:"";
  if(reset)modalCatsOpen=false;
  drawModalCats();
  const details=[
    ["Plataformas",[g.pc?"PC (Windows)":"",g.android?"Android (APK)":""].filter(Boolean).join(" / ")],
    ["Peso",g.size],["Idioma","Traducción al español"],["Publicado",dateText(g.created)],
    ["Actualizado",dateText(g.updated)],["Temporadas",String(g.seasons.length)]
  ].filter(([,v])=>v);
  $("gameDetails").innerHTML=details.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("");
  synopsisParagraphs=g.description.replace(/\r\n?/g,"\n").split(/\n+/).map(s=>s.trim()).filter(Boolean);
  if(!synopsisParagraphs.length)synopsisParagraphs=["Sin sinopsis disponible."];
  if(reset)synopsisExpanded=false;
  drawSynopsis();
  $("season").innerHTML=g.seasons.map((s,i)=>`<option value="${i}">${esc(s.name)}</option>`).join("");
  $("season").value=seasonIndex;
  $("seasonLabel").hidden=g.seasons.length<2;
  drawSeasonSeg();
  updateFavoriteButton();drawDownloads();drawGallery();
}
let modalCatsOpen=false;
// En la ficha se muestran 3 etiquetas; el resto aparece con "Ver más".
function drawModalCats(){
  if(!active)return;
  const all=active.categories,list=modalCatsOpen?all:all.slice(0,3);
  $("gameCategories").innerHTML=list.map(c=>`<span class="chip">${esc(c)}</span>`).join("")+
    (all.length>3?`<button class="chip" type="button" data-modalcats="1" aria-expanded="${modalCatsOpen}">${modalCatsOpen?"Ver menos -":`Ver más + (${all.length-3})`}</button>`:"");
}
$("gameCategories").onclick=e=>{if(e.target.closest("[data-modalcats]")){modalCatsOpen=!modalCatsOpen;drawModalCats()}};
function drawSynopsis(){
  const visible=synopsisParagraphs; // se muestra todo; cuando está cerrada, el CSS la corta a unas 6 líneas con un degradé
  $("synopsis").innerHTML=visible.map(p=>`<p>${esc(p).replace(/\n/g,"<br>")}</p>`).join("");
  $("synopsis").classList.toggle("collapsed",!synopsisExpanded);
  $("readMore").setAttribute("aria-expanded",String(synopsisExpanded));
  $("readMore").textContent=synopsisExpanded?"Ver menos -":"Ver más +";
  requestAnimationFrame(checkSynopsis);
}
function checkSynopsis(){
  if(!$("gameDialog").open)return;
  const el=$("synopsis");
  $("readMore").hidden=!(synopsisExpanded||el.scrollHeight>el.clientHeight+2);
}
$("readMore").onclick=()=>{synopsisExpanded=!synopsisExpanded;drawSynopsis()};
new ResizeObserver(()=>{if(!synopsisExpanded)checkSynopsis()}).observe($("synopsis"));
function updateFavoriteButton(){
  if(!active)return;
  [["todoBtn","p","Por jugar","En por jugar ✓"],["doneBtn","t","Terminado","Terminado ✓"]].forEach(([id,k,a,b])=>{
    const on=lists[active.slug]===k;$(id).textContent=on?b:a;$(id).setAttribute("aria-pressed",String(on));
  });
  const on=favorites.has(active.slug);
  $("modalFavorite").innerHTML=heart(on)+(on?" Guardado":" Guardar favorito");
  $("modalFavorite").setAttribute("aria-pressed",String(on));
}
$("modalFavorite").onclick=()=>{if(active)toggleFavorite(active.slug)};
$("todoBtn").onclick=()=>{if(active)toggleList(active.slug,"p")};
$("doneBtn").onclick=()=>{if(active)toggleList(active.slug,"t")};
$("gameDialog").addEventListener("close",()=>{
  active=null;ratingToken++;commentToken++;replyTo="";
  if(modalNotice){modalNotice=false;setTimeout(render,0)}
  if(tastesDirty){tastesDirty=false;setTimeout(()=>{renderRows();if(sort==="foryou")render()},0)}
  document.title=TITLE;
  const url=new URL(location.href);url.searchParams.delete("juego");
  history.replaceState(null,"",url);
});
$("copyLink").onclick = async () => {
  if (!active) return;
  const url = SHARE_BASE + encodeURIComponent(active.slug);
  // Intenta compartir con el menú nativo, si está disponible.
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({
        title: `${active.title} | Nómada VN`,
        text: `Mirá "${active.title}" en Nómada VN. Novelas visuales en español para PC y Android.`,
        url
      });
      return;
    } catch (error) {
      // Si el usuario cancela, sale sin copiar ni mostrar mensajes.
      if (error?.name === "AbortError") return;
    }
  }
  // Sin soporte o ante otro error, conserva el comportamiento anterior.
  try {
    await navigator.clipboard.writeText(url);
    toast("Enlace copiado.");
  } catch {
    prompt("Copiá el enlace del juego:", url);
  }
};


/* ================= DESCARGAS Y TEMPORADAS ================= */
function downloadBlock(title,items,note="",primary=false){
  if(!items.length)return "";
  return `<div class="download-section"><h4>${title}</h4>${note?`<p>${note}</p>`:""}
    <div class="download-buttons">${items.map(([name,url])=>`<a class="btn ${primary?"primary":""}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(name)}</a>`).join("")}</div></div>`;
}
function drawDownloads(){
  if(!active)return;
  const s=active.seasons[seasonIndex];
  $("downloadPC").setAttribute("aria-pressed",String(downloadPlatform==="pc"));
  $("downloadAndroid").setAttribute("aria-pressed",String(downloadPlatform==="android"));
  let html="";
  if(downloadPlatform==="pc"){
    html=downloadBlock("Juego base para PC",s.pc,"Versión base del juego. Necesitás este archivo + el parche de traducción de abajo.",true)+
      downloadBlock("Parche de traducción al español",s.translation,"¿Ya tenés el juego? Descargá solo este parche: reemplaza archivos del juego base. Hacé una copia de seguridad antes.");
    if(s.translation.length)html+=`<details class="install"><summary>Cómo instalar la traducción</summary><ol><li>Descargá y extraé el archivo.</li><li>Copiá la carpeta <strong>game</strong> dentro de la carpeta del juego.</li><li>Reemplazá los archivos cuando lo solicite.</li></ol><p>Si el archivo incluye instrucciones propias, seguí las indicaciones de esa versión.</p></details>`;
  }else html=downloadBlock("Android (APK)",s.android,"Versión en español. Revisá que tu dispositivo sea compatible.",true);
  $("reportLink").href="mailto:"+REPORT_EMAIL+"?subject="+encodeURIComponent("Enlace caído: "+active.title)+"&body="+encodeURIComponent("Juego: "+active.title+"\nPlataforma (PC o Android):\nEnlace que falla:\n");
  $("downloadContent").innerHTML=html||'<p class="status">Todavía no hay enlaces para esta plataforma y temporada.</p>';
}
$("downloadContent").addEventListener("click",e=>{
  const a=e.target.closest("a[href]");if(!a||!active)return;
  registerDownload(active);evento("descarga",{juego:active.slug,plataforma:downloadPlatform});
});
function drawSeasonSeg(){
  if(!active)return;
  $("seasonSeg").innerHTML=active.seasons.map((x,i)=>`<button type="button" data-season="${i}" aria-pressed="${i===seasonIndex}">${esc(x.name)}</button>`).join("");
}
$("seasonSeg").onclick=e=>{const b=e.target.closest("[data-season]");if(!b)return;seasonIndex=Number(b.dataset.season);$("season").value=seasonIndex;drawSeasonSeg();drawDownloads()};
$("season").onchange=e=>{seasonIndex=Number(e.target.value);drawSeasonSeg();drawDownloads()};
$("downloadPC").onclick=()=>{downloadPlatform="pc";drawDownloads()};
$("downloadAndroid").onclick=()=>{downloadPlatform="android";drawDownloads()};

/* Botón "Descargar" fijo en la ficha: lleva a las descargas y se oculta cuando ya se están viendo. */
$("dlJump").onclick=()=>{const d=document.querySelector("#gameDialog .downloads");if(d)d.scrollIntoView({behavior:"smooth",block:"start"})};
if("IntersectionObserver"in window){
  new IntersectionObserver(en=>{$("dlSticky").classList.toggle("off",en[0].isIntersecting)},{root:$("gameDialog"),threshold:0.15}).observe(document.querySelector("#gameDialog .downloads"));
}

/* ================= GALERÍA ================= */
function drawGallery(){
  if(!active)return;
  $("gallerySection").hidden=!active.shots.length;
  $("gallery").innerHTML=active.shots.map((s,i)=>`<button class="shot" type="button" data-shot="${i}" aria-label="${concealed(s.adult)?"Iniciar sesión para ver":"Ver"} captura ${i+1}">
    <img src="${esc(s.url)}" alt="" loading="lazy" class="${concealed(s.adult)?"blur":""}">
    ${concealed(s.adult)?'<span class="cover-label"><span>+18 · Iniciá sesión</span></span>':""}</button>`).join("");
}
$("gallery").onclick=e=>{
  const b=e.target.closest("[data-shot]");if(!b||!active)return;
  const shot=active.shots[Number(b.dataset.shot)];
  if(concealed(shot.adult)){openAuth();return}
  imageList=active.shots.filter(s=>!concealed(s.adult));
  imagePosition=imageList.indexOf(shot);
  showImage();openDialog("imageDialog");
};
function showImage(){
  if(!imageList.length)return;
  $("viewerImage").src=imageList[imagePosition].url;
  $("imageCount").textContent=`${imagePosition+1} / ${imageList.length}`;
  $("imagePrev").disabled=$("imageNext").disabled=imageList.length<2;
}
function moveImage(delta){
  if(!imageList.length)return;
  imagePosition=(imagePosition+delta+imageList.length)%imageList.length;showImage();
}
$("imagePrev").onclick=()=>moveImage(-1);
$("imageNext").onclick=()=>moveImage(1);
$("imageDialog").onkeydown=e=>{
  if(e.key==="ArrowLeft"){e.preventDefault();moveImage(-1)}
  if(e.key==="ArrowRight"){e.preventDefault();moveImage(1)}
};
$("imageDialog").addEventListener("close",()=>$("viewerImage").removeAttribute("src"));

/* ================= ACCESO ================= */
function updateAccount(){
  $("accountButton").textContent=isMember()?(currentUser.displayName?.split(" ")[0]||"Mi cuenta"):"Iniciar sesión";
  save("nomada_sesion",isMember()?1:0);
  $("authForm").hidden=isMember();
  $("authLogged").hidden=!isMember();
  if(isMember()){
    $("authTitle").textContent="Tu cuenta";
    $("authDescription").textContent=currentUser.email||"Sesión iniciada";
    $("authLogged").innerHTML=`
      <p class="status">${currentUser.emailVerified?"Tu cuenta está verificada.":"Verificá tu correo para publicar comentarios."}</p>
      ${!currentUser.emailVerified?'<button class="btn small" id="sendVerification" type="button" style="margin-top:14px">Reenviar verificación</button><button class="btn small" id="checkVerification" type="button" style="margin-top:10px">Ya verifiqué</button>':""}
      <button class="btn" id="signOut" type="button" style="width:100%;margin-top:18px">Cerrar sesión</button>`;
    $("signOut").onclick=async()=>{
      try{const F=await authentication();await F.am.signOut(F.auth);clearLocalAccountData();toast("Sesión cerrada.")}
      catch(e){$("authStatus").textContent=friendlyError(e)}
    };
    if($("sendVerification"))$("sendVerification").onclick=async()=>{
      try{const F=await authentication();await F.am.sendEmailVerification(F.auth.currentUser);$("authStatus").textContent="Correo enviado. Revisá también el spam."}
      catch(e){$("authStatus").textContent=friendlyError(e)}
    };
    if($("checkVerification"))$("checkVerification").onclick=async()=>{
      try{await currentUser.reload();await currentUser.getIdToken(true);updateAccount();$("authStatus").textContent=currentUser.emailVerified?"Correo verificado.":"La verificación todavía no aparece."}
      catch(e){$("authStatus").textContent=friendlyError(e)}
    };
  }else{
    $("authTitle").textContent=authCreating?"Creá tu cuenta":"Bienvenido a Nómada";
    $("authDescription").textContent="Entrá para comentar y participar en la comunidad.";
  }
  onSessionChange();
  if(games.length){render();renderRows()}
  if(active){
    // Si el foco estaba en algo de la ficha que se vuelve a dibujar, se le devuelve después.
    const fa=document.activeElement,dlg=$("gameDialog");let sel="";
    if(fa&&fa!==document.body&&dlg.contains(fa)){
      if(fa.id)sel="#"+CSS.escape(fa.id);
      else{const k=Object.keys(fa.dataset||{})[0];if(k)sel=`[data-${k.replace(/[A-Z]/g,m=>"-"+m.toLowerCase())}="${CSS.escape(fa.dataset[k])}"]`;else if(fa.getAttribute("href"))sel=`a[href="${CSS.escape(fa.getAttribute("href"))}"]`}
    }
    fillGame(false);
    if(sel){const n=dlg.querySelector(sel);if(n&&n!==document.activeElement)n.focus({preventScroll:true})}
    if(!$("commentArea").hidden)drawCommentAccount();
  }
  if(!isMember()&&$("imageDialog").open)closeDialog("imageDialog");
}
function openAuth(){
  $("authStatus").textContent="";
  openDialog("authDialog");
  authentication().then(updateAccount).catch(e=>$("authStatus").textContent=friendlyError(e));
}
$("accountButton").onclick=openAuth;
$("authMode").onclick=()=>{
  authCreating=!authCreating;
  $("nameLabel").hidden=!authCreating;$("authName").required=authCreating;
  $("authPassword").autocomplete=authCreating?"new-password":"current-password";
  $("authSubmit").textContent=authCreating?"Crear cuenta":"Ingresar";
  $("authMode").textContent=authCreating?"Ya tengo cuenta: ingresar":"No tengo cuenta: registrarme";
  $("authStatus").textContent="";updateAccount();
};
$("googleLogin").onclick=async()=>{
  const b=$("googleLogin");b.disabled=true;$("authStatus").textContent="";
  try{
    const F=await authentication();
    await F.am.signInWithPopup(F.auth,new F.am.GoogleAuthProvider());
    if(active)loadRating();
    closeDialog("authDialog");toast("Sesión iniciada.");
  }catch(e){$("authStatus").textContent=friendlyError(e)}
  finally{b.disabled=false}
};
$("authForm").onsubmit=async e=>{
  e.preventDefault();
  const creating=authCreating,email=$("authEmail").value.trim(),password=$("authPassword").value,name=$("authName").value.trim();
  const b=$("authSubmit");b.disabled=true;$("authStatus").textContent="";
  try{
    const F=await authentication();
    if(creating){
      if(!name)throw new Error("name");
      const cred=await F.am.createUserWithEmailAndPassword(F.auth,email,password);
      await F.am.updateProfile(cred.user,{displayName:name.slice(0,40)});
      await F.am.sendEmailVerification(cred.user);
      currentUser=cred.user;updateAccount();
      $("authStatus").textContent="Cuenta creada. Te enviamos un correo de verificación.";
    }else{
      await F.am.signInWithEmailAndPassword(F.auth,email,password);
      closeDialog("authDialog");toast("Sesión iniciada.");
    }
    $("authPassword").value="";
    if(active)loadRating();
  }catch(e){$("authStatus").textContent=e.message==="name"?"Escribí tu nombre.":friendlyError(e)}
  finally{b.disabled=false}
};
$("resetPassword").onclick=async()=>{
  const email=$("authEmail").value.trim();
  if(!email){$("authStatus").textContent="Escribí tu correo electrónico primero.";return}
  try{
    const F=await authentication();await F.am.sendPasswordResetEmail(F.auth,email);
    $("authStatus").textContent="Si existe una cuenta asociada, recibirás instrucciones para restablecer la contraseña.";
  }catch(e){$("authStatus").textContent=friendlyError(e)}
};

/* ================= VALORACIONES ================= */
let myRating=0;
function drawStars(){
  $("stars").setAttribute("aria-label",myRating?`Tu voto: ${myRating} de 5`:"Valorar de 1 a 5 estrellas");
  $("stars").innerHTML=[1,2,3,4,5].map(n=>`<button type="button" data-rating="${n}" class="${n<=myRating?"on":""}" aria-label="${n} ${n===1?"estrella":"estrellas"}" aria-pressed="${myRating===n}" ${ratingBusy?"disabled":""}>★</button>`).join("");
}
// Promedio, cantidad de votos y cantidad de comentarios: se guardan 10 minutos en el navegador para no leer Firestore cada vez que se abre una ficha.
const AGG_KEY="nomada_agg_v1",AGG_MIN=10;
function aggLeer(slug){try{const o=JSON.parse(localStorage.getItem(AGG_KEY)||"{}")[slug];return o&&Date.now()-o.t<AGG_MIN*60000?o:null}catch{return null}}
function aggGuardar(slug,v){try{const o=JSON.parse(localStorage.getItem(AGG_KEY)||"{}");o[slug]={...v,t:Date.now()};const k=Object.keys(o);if(k.length>150)delete o[k.sort((a,b)=>o[a].t-o[b].t)[0]];localStorage.setItem(AGG_KEY,JSON.stringify(o))}catch{}}
function aggBorrar(slug){try{const o=JSON.parse(localStorage.getItem(AGG_KEY)||"{}");delete o[slug];localStorage.setItem(AGG_KEY,JSON.stringify(o))}catch{}}
function pintarComentarios(n){$("commentCount").textContent=n?`(${n})`:"";$("commentsTitle").textContent=n?`Conversación de la comunidad · ${n} ${n===1?"comentario":"comentarios"}`:"Conversación de la comunidad"}
async function loadRating(force){
  if(!active)return;
  const slug=active.slug,token=++ratingToken;
  myRating=0;drawStars();$("ratingStatus").textContent="Cargando valoraciones...";pintarComentarios(0);
  try{
    const F=await authentication();
    if(force)aggBorrar(slug);
    let agg=aggLeer(slug);
    if(!agg){
      const q=F.fs.query(F.fs.collection(F.db,"valoraciones"),F.fs.where("juego","==",slug));
      const r=(await F.fs.getAggregateFromServer(q,{average:F.fs.average("estrellas"),count:F.fs.count()})).data();
      let com=0;
      try{com=(await F.fs.getAggregateFromServer(F.fs.query(F.fs.collection(F.db,"comentarios"),F.fs.where("juego","==",slug)),{count:F.fs.count()})).data().count||0}catch{}
      agg={average:Number(r.average||0),count:r.count||0,com};
      aggGuardar(slug,agg);
    }
    let mine=0;
    if(F.auth.currentUser){
      const d=await F.fs.getDoc(F.fs.doc(F.db,"valoraciones",slug+"_"+F.auth.currentUser.uid));
      if(d.exists())mine=Number(d.data().estrellas)||0;
    }
    if(token!==ratingToken||active?.slug!==slug)return;
    myRating=mine;drawStars();pintarComentarios(agg.com||0);
    $("ratingStatus").textContent=agg.count?
      `${agg.average.toFixed(1).replace(".",",")} de 5 · ${agg.count} ${agg.count===1?"voto":"votos"}${mine?` · Tu voto: ${mine}`:""}`:
      "Todavía no hay valoraciones. Podés dejar la primera.";
  }catch(e){
    if(token===ratingToken)$("ratingStatus").textContent="Las valoraciones no están disponibles en este momento.";
  }
}
$("stars").onclick=async e=>{
  const b=e.target.closest("[data-rating]");if(!b||!active||ratingBusy)return;
  const slug=active.slug,n=Number(b.dataset.rating);
  ratingBusy=true;drawStars();
  try{
    const F=await votingAuth(),uid=F.auth.currentUser.uid;
    await F.fs.setDoc(F.fs.doc(F.db,"valoraciones",slug+"_"+uid),{
      juego:slug,uid,estrellas:n,fecha:F.fs.serverTimestamp()
    });
    if(active?.slug===slug){myRating=n;toast("Tu valoración se guardó.");await loadRating(true)}
  }catch(e){if(active?.slug===slug)$("ratingStatus").textContent=friendlyError(e)}
  finally{ratingBusy=false;drawStars()}
};

/* ================= COMENTARIOS ================= */
function drawCommentAccount(){
  const allowed=isMember()&&currentUser.emailVerified;
  $("commentForm").hidden=!allowed;
  $("commentAccount").innerHTML=allowed?
    `<p class="status">Comentás como <strong>${esc(currentUser.displayName||"Usuario")}</strong>.</p>`:
    `<button class="btn small" id="commentLogin" type="button">${isMember()?"Verificar mi cuenta":"Iniciar sesión para comentar"}</button>`;
  if($("commentLogin"))$("commentLogin").onclick=openAuth;
}
const isAdminUser=()=>isAdmin(currentUser);
function drawComments(){
  const time=c=>c.fecha?.toMillis?.()||0;
  const roots=comments.filter(c=>!c.padre).sort((a,b)=>time(b)-time(a));
  const mine=u=>!!currentUser&&u===currentUser.uid;
  const acts=(c,root)=>{
    let h="";
    if(isMember()&&currentUser.emailVerified)h+=`<button type="button" data-act="reply" data-id="${esc(root)}" data-name="${esc(c.nombre||"Usuario")}">Responder</button>`;
    if(isAdminUser()){
      h+=`<button type="button" class="del" data-act="del" data-id="${esc(c.id)}">Eliminar</button>`;
      if(!mine(c.uid)&&!c.esAdmin)h+=`<button type="button" class="ban" data-act="ban" data-id="${esc(c.uid)}" data-name="${esc(c.nombre||"")}">${blockedSet.has(c.uid)?"Desbloquear":"Bloquear"}</button>`;
    }
    return h?`<div class="acts">${h}</div>`:"";
  };
  const item=(c,root,reply)=>`<article class="comment${reply?" reply":""}"><strong>${esc(c.nombre||"Usuario")}</strong>${c.esAdmin?' <span class="tag accent" style="font-size:.6rem">Admin</span>':""}<small>${esc(dateText(plainDate(c.fecha)))}</small><p>${esc(c.texto||"")}</p>${acts(c,root)}</article>`;
  $("commentList").innerHTML=roots.map(c=>item(c,c.id,false)+comments.filter(x=>x.padre===c.id).sort((a,b)=>time(a)-time(b)).map(x=>item(x,c.id,true)).join("")).join("");
  $("commentStatus").textContent=roots.length?"":"Todavía no hay comentarios. Empezá la conversación.";
  drawReplyNote();
}
function drawReplyNote(){
  let n=$("replyNote");
  if(!n){n=document.createElement("p");n.id="replyNote";n.className="status";$("commentForm").insertBefore(n,$("commentForm").firstChild)}
  const target=comments.find(c=>c.id===replyTo);
  n.hidden=!target;
  n.innerHTML=target?`Respondiendo a <strong>${esc(target.nombre||"Usuario")}</strong> · <button type="button" id="cancelReply" class="row-reset" style="min-height:32px">Cancelar</button>`:"";
  if($("cancelReply"))$("cancelReply").onclick=()=>{replyTo="";drawReplyNote()};
  $("commentForm").querySelector("button[type=submit]").textContent=target?"Publicar respuesta":"Publicar comentario";
}
async function loadComments(){
  if(!active)return;
  const slug=active.slug,token=++commentToken;
  $("loadComments").hidden=true;$("commentArea").hidden=false;
  $("commentStatus").textContent="Cargando comentarios...";
  try{
    const F=await authentication();drawCommentAccount();
    const snap=await F.fs.getDocs(F.fs.query(F.fs.collection(F.db,"comentarios"),F.fs.where("juego","==",slug)));
    if(token!==commentToken||active?.slug!==slug)return;
    comments=snap.docs.map(d=>({id:d.id,...d.data()}));
    pintarComentarios(comments.length);aggBorrar(slug);
    blockedSet=new Set();
    if(isAdminUser()){try{(await F.fs.getDocs(F.fs.collection(F.db,"bloqueados"))).forEach(d=>blockedSet.add(d.id))}catch{}}
    drawComments();
  }catch(e){
    if(token===commentToken){$("commentStatus").textContent=friendlyError(e);$("loadComments").hidden=false}
  }
}
$("loadComments").onclick=loadComments;
$("commentList").onclick=async e=>{
  const b=e.target.closest("[data-act]");if(!b||!active)return;
  const act=b.dataset.act,id=b.dataset.id;
  if(act==="reply"){replyTo=id;drawComments();$("commentText").focus();return}
  if(!isAdminUser())return;
  try{
    const F=await authentication();
    if(act==="del"){
      const kids=comments.filter(c=>c.padre===id);
      if(!confirm("¿Eliminar este comentario"+(kids.length?" y sus "+kids.length+" respuestas":"")+"?"))return;
      const batch=F.fs.writeBatch(F.db);
      [id,...kids.map(k=>k.id)].forEach(x=>batch.delete(F.fs.doc(F.db,"comentarios",x)));
      await batch.commit();await loadComments();
    }else if(act==="ban"){
      const un=blockedSet.has(id);
      if(!confirm((un?"¿Desbloquear a ":"¿Bloquear a ")+(b.dataset.name||"esta persona")+"?"+(un?"":" No va a poder comentar más.")))return;
      if(un){await F.fs.deleteDoc(F.fs.doc(F.db,"bloqueados",id));blockedSet.delete(id)}
      else{await F.fs.setDoc(F.fs.doc(F.db,"bloqueados",id),{uid:id,nombre:String(b.dataset.name||"").slice(0,40),fecha:F.fs.serverTimestamp()});blockedSet.add(id)}
      drawComments();
    }
  }catch(err){$("commentStatus").textContent=friendlyError(err)}
};
$("commentForm").onsubmit=async e=>{
  e.preventDefault();
  if(!active||!isMember()||!currentUser.emailVerified)return;
  const text=$("commentText").value.trim(),slug=active.slug;
  if(!text)return;
  const b=$("commentForm").querySelector("button[type=submit]");b.disabled=true;
  try{
    const F=await authentication(),u=F.auth.currentUser;
    if(!u||u.isAnonymous||!u.emailVerified)throw new Error("account");
    const blocked=await F.fs.getDoc(F.fs.doc(F.db,"bloqueados",u.uid));
    if(blocked.exists()){
      $("commentStatus").textContent="Esta cuenta no tiene permiso para publicar comentarios.";return;
    }
    await F.fs.addDoc(F.fs.collection(F.db,"comentarios"),{
      juego:slug,texto:text.slice(0,1000),uid:u.uid,
      nombre:(u.displayName||(u.email||"Usuario").split("@")[0]).slice(0,40),padre:replyTo||"",
      esAdmin:isAdmin(u),fecha:F.fs.serverTimestamp()
    });
    evento("comentario",{juego:slug,respuesta:!!replyTo});
    if(active?.slug===slug){$("commentText").value="";replyTo="";await loadComments()}
    toast("Comentario publicado.");
  }catch(e){if(active?.slug===slug)$("commentStatus").textContent=friendlyError(e)}
  finally{b.disabled=false}
};

/* ================= EDAD Y ARRANQUE ================= */
$("ageDialog").addEventListener("cancel",e=>e.preventDefault());
$("acceptAge").onclick=()=>{
  try{localStorage.setItem("age_ok","1")}catch{}
  closeDialog("ageDialog");openInitialLink();
};
let ageConfirmed=false;
try{ageConfirmed=localStorage.getItem("age_ok")==="1"}catch{}
if(!ageConfirmed)openDialog("ageDialog");
loadCatalog();
/* ===== FILTROS PERSISTENTES EN LA URL ===== */
(() => {
  // 1. Configuración local. libFilter = "" | "p" (por jugar) | "t" (terminados).
  const keys = ["cat", "plat", "q", "sort", "fav", "list"];
  const platforms = ["all", "pc", "android"];
  const sorts = ["recent", "popular", "foryou", "updated", "az", "za"];
  const lists = ["p", "t"];
  const $ = (selector) => document.querySelector(selector);
  let searchTimer;

  // 2. Restaurar únicamente parámetros presentes, una sola vez.
  const initial = new URLSearchParams(location.search);
  if (keys.some((key) => initial.has(key))) {
    if (initial.has("cat")) category = initial.get("cat");
    if (initial.has("q")) query = initial.get("q");
    if (initial.has("plat")) {
      platform = platforms.includes(initial.get("plat"))
        ? initial.get("plat") : "all";
    }
    if (initial.has("sort")) {
      sort = sorts.includes(initial.get("sort"))
        ? initial.get("sort") : "recent";
    }
    if (initial.has("fav")) favoritesOnly = initial.get("fav") === "1";
    if (initial.has("list")) {
      libFilter = lists.includes(initial.get("list"))
        ? initial.get("list") : "";
    }
    page = 1;
    render();

    // Sincronizar controles sin disparar eventos ni otro render.
    if ($("#search")) $("#search").value = query;
    if ($("#sort")) $("#sort").value = sort;
    document.querySelectorAll("#categories button[data-category]")
      .forEach((button) => button.setAttribute(
        "aria-pressed", String(button.dataset.category === category)
      ));
    document.querySelectorAll("#platforms button[data-platform]")
      .forEach((button) => button.setAttribute(
        "aria-pressed", String(button.dataset.platform === platform)
      ));
    [
      ["#favoritesFilter", favoritesOnly],
      ["#todoFilter", libFilter === "p"],
      ["#doneFilter", libFilter === "t"]
    ].forEach(([selector, pressed]) => {
      $(selector)?.setAttribute("aria-pressed", String(pressed));
    });
  }

  // 3. Escribir desde el estado actual; conservar juego y otros parámetros.
  function writeURL() {
    const url = new URL(location.href);
    keys.forEach((key) => url.searchParams.delete(key));
    const values = {
      cat: category,
      plat: platform === "all" ? "" : platform,
      q: query,
      sort: sort === "recent" ? "" : sort,
      fav: favoritesOnly ? "1" : "",
      list: libFilter
    };
    Object.entries(values).forEach(([key, value]) => {
      if (value) url.searchParams.set(key, value);
    });
    if (url.href !== location.href) {
      history.replaceState(history.state, "", url.href);
    }
  }

  // 4. Leer variables después del handler existente, sin llamar a render.
  function scheduleWrite(debounce = false) {
    queueMicrotask(() => {
      clearTimeout(searchTimer);
      if (debounce) searchTimer = setTimeout(writeURL, 300);
      else writeURL();
    });
  }

  // Delegación en captura: también admite chips recreados por render().
  document.addEventListener("input", (event) => {
    if (event.target.matches?.("#search")) scheduleWrite(true);
  }, { capture: true });
  document.addEventListener("change", (event) => {
    if (event.target.matches?.("#sort")) scheduleWrite();
  }, { capture: true });
  document.addEventListener("click", (event) => {
    if (event.target.closest?.(
      "#categories button[data-category], #platforms button[data-platform], " +
      "#favoritesFilter, #todoFilter, #doneFilter, #resetFilters"
    )) scheduleWrite();
  }, { capture: true });
})();
/* ===== FIN FILTROS PERSISTENTES EN LA URL ===== */

/* ================= POPULARES CON VALORACIONES Y COMENTARIOS ================= */
(() => {
  "use strict";

  // 1. Dependencias reales: no crea ni supone bindings de Firestore.
  const warn = (...args) => console.warn("[Populares]", ...args);
  if (typeof database !== "function" ||
      typeof popularScore !== "function" ||
      typeof renderRows !== "function" ||
      typeof ageDays !== "function") {
    warn("Faltan database, popularScore, renderRows o ageDays; sin cambios.");
    return;
  }

  const KEY = "nomada_populares_v1";
  const VERSION = 1;
  const TTL = 10 * 60 * 1000;
  const BOOST = 10;
  const HALF_LIFE = 45;
  const originalScore = popularScore;
  const originalRender = renderRows;
  const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const fields = ["score", "v", "f", "d", "estrellas",
                  "count_val", "count_com"];
  const nonnegative = n => Number.isFinite(n) && n >= 0;
  const integer = n => Number.isSafeInteger(n) && n >= 0;
  let current = null;
  let attempted = false;
  let rendering = 0;
  let warnedSlug = false;
  let warnedAge = false;

  // score cacheado = base sin decaimiento ni impulso de novedad.
  const baseScore = a =>
    a.v + 3 * a.f + 5 * a.d +
    5 * a.estrellas +
    3 * Math.log10(1 + a.count_val) +
    2 * Math.log10(1 + a.count_com);

  // Único punto de adaptación si tu catálogo no usa g.slug.
  function gameSlug(g) {
    if (g && typeof g.slug === "string" && g.slug.length) {
      return g.slug;
    }
    if (!warnedSlug) {
      warnedSlug = true;
      warn("No encuentro g.slug; esos juegos usan el score original.");
    }
    return null;
  }

  // 2. Caché: valida estructura, versión, TTL y todos los agregados.
  function validEnvelope(value) {
    if (!value || typeof value !== "object" ||
        value.version !== VERSION || value.ttl !== TTL ||
        !integer(value.savedAt) || value.savedAt > Date.now() ||
        !value.data || typeof value.data !== "object" ||
        Array.isArray(value.data)) return false;

    return Object.entries(value.data).every(([slug, a]) => {
      if (!slug || !a || typeof a !== "object" || Array.isArray(a) ||
          Object.keys(a).length !== fields.length ||
          !fields.every(k => own(a, k))) return false;
      if (![a.score, a.v, a.f, a.d].every(nonnegative) ||
          !integer(a.count_val) || !integer(a.count_com) ||
          !nonnegative(a.estrellas) || a.estrellas > 5 ||
          (a.count_val === 0 && a.estrellas !== 0) ||
          (a.count_val > 0 && a.estrellas < 1)) return false;
      const expected = baseScore(a);
      return Number.isFinite(expected) &&
        Math.abs(a.score - expected) <= 1e-10 * Math.max(1, expected);
    });
  }

  function readCache() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw === null) return null;
      const value = JSON.parse(raw);
      if (!validEnvelope(value)) throw new Error("Formato inválido");
      return value;
    } catch (error) {
      warn("Caché inválido o inaccesible; se recalculará.", error);
      try { localStorage.removeItem(KEY); } catch (_) {}
      return null;
    }
  }

  function saveCache(value) {
    try {
      localStorage.setItem(KEY, JSON.stringify(value));
    } catch (error) {
      warn("No se pudo guardar el caché; se conserva en memoria.", error);
    }
  }

  // 3. Agregación local: nunca persiste texto ni datos de usuarios.
  async function fetchAggregates() {
    // Los números los calcula el Worker (una vez por hora) para no leer Firestore en cada visita.
    const r = await fetch(new URL("/populares.json", SHARE_BASE).href, { cache: "no-store" });
    if (!r.ok) throw new Error("El Worker respondió con el error " + r.status);
    const j = await r.json();
    const result = { version: VERSION, ttl: TTL, savedAt: Date.now(), data: j && j.data };
    if (!validEnvelope(result)) throw new Error("Agregados inválidos");
    return result;
  }

  // 4. Renovación única por carga: evita lecturas por cada render.
  function repaint() {
    if (rendering) return;
    try {
      renderRows();
    } catch (error) {
      warn("No se pudo actualizar la sección.", error);
    }
  }

  function start() {
    if (attempted) return;
    attempted = true;
    if (current && Date.now() - current.savedAt < TTL) return;

    void fetchAggregates().then(result => {
      current = result;
      saveCache(result);
      repaint();
    }).catch(error => {
      warn(current
        ? "Falló Firestore; se conserva el caché anterior."
        : "Falló Firestore; se conserva el score original.", error);
    });
  }

  // 5. Envolturas: mantiene firmas, contexto y retorno originales.
  const wrappedScore = function(g, ...args) {
    if (!current) return originalScore.call(this, g, ...args);
    const slug = gameSlug(g);
    if (slug === null) return originalScore.call(this, g, ...args);

    const days = ageDays(g);
    if (!Number.isFinite(days)) {
      if (!warnedAge) {
        warnedAge = true;
        warn("ageDays devolvió un valor inválido; se usa el score original.");
      }
      return originalScore.call(this, g, ...args);
    }
    const base = own(current.data, slug) ? current.data[slug].score : 0;
    return (base + BOOST) * Math.pow(0.5, Math.max(0, days) / HALF_LIFE);
  };

  const wrappedRender = function(...args) {
    start();
    rendering++;
    try {
      return originalRender.apply(this, args);
    } finally {
      rendering--;
    }
  };

  // Instalación reversible; si un binding no admite escritura, deshace.
  try {
    popularScore = wrappedScore;
    renderRows = wrappedRender;
  } catch (error) {
    try { popularScore = originalScore; } catch (_) {}
    try { renderRows = originalRender; } catch (_) {}
    warn("No se pudieron instalar las envolturas.", error);
    return;
  }

  // 6. Muestra primero el caché disponible; renueva sin bloquear la UI.
  current = readCache();
  if (current) repaint();
  start();
})();

/* ================= CONTADOR DE VISITAS ================= */
// Suma 1 al día de hoy (hora de Argentina) la primera vez que cada navegador entra en el día. Se ven en el panel. No guarda datos de las personas: solo un número por día (Firestore, colección "visitas").
(async()=>{
  try{
    const hoy=new Date(Date.now()-3*3600e3).toISOString().slice(0,10);
    let ya="";try{ya=localStorage.getItem("nomada_visita_dia")||""}catch{}
    if(ya===hoy)return;
    const F=await database();
    await F.fs.setDoc(F.fs.doc(F.db,"visitas",hoy),{n:F.fs.increment(1)},{merge:true});
    try{localStorage.setItem("nomada_visita_dia",hoy)}catch{}
  }catch(e){console.warn("Visitas:",e?.code||e)}
})();

/* Restaura la sesión existente sin crear usuarios anónimos al visitar. */
authentication().catch(()=>{});
/* ===== BUSCADOR EN VIVO (dropdown) ===== */
(() => {
  const input = document.getElementById('search');
  const host = input?.closest('.search');
  if (!input || !host || host.querySelector('.live-search')) return;

  let uid;
  do {
    uid = `live-search-${Math.random().toString(36).slice(2)}`;
  } while (document.getElementById(uid));
  const panel = document.createElement('div');
  panel.id = uid;
  panel.className = 'live-search';
  panel.setAttribute('role', 'listbox');
  panel.setAttribute('aria-label', 'Resultados de búsqueda');
  panel.hidden = true;
  host.append(panel);
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-haspopup', 'listbox');
  input.setAttribute('aria-controls', uid);
  input.setAttribute('aria-expanded', 'false');
  input.removeAttribute('aria-activedescendant');

  let timer, items = [], active = -1;
  const segmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('es', { granularity: 'grapheme' }) : null;

  function titleFragment(value, needle) {
    const title = String(value ?? '');
    const fragment = document.createDocumentFragment();
    const parts = segmenter
      ? [...segmenter.segment(title)].map(p => p.segment)
      : Array.from(title);
    let normalized = '', offset = 0;
    const map = [];
    for (const part of parts) {
      const text = /^\s+$/u.test(part) ? part : norm(part);
      for (let i = 0; i < text.length; i++) {
        map.push([offset, offset + part.length]);
      }
      normalized += text;
      offset += part.length;
    }
    let cursor = 0, from = 0, match;
    while ((match = normalized.indexOf(needle, from)) !== -1) {
      const start = map[match][0];
      const end = map[match + needle.length - 1][1];
      fragment.append(document.createTextNode(title.slice(cursor, start)));
      const mark = document.createElement('mark');
      mark.textContent = title.slice(start, end);
      fragment.append(mark);
      cursor = end;
      from = match + needle.length;
    }
    fragment.append(document.createTextNode(title.slice(cursor)));
    return fragment;
  }

  function close() {
    clearTimeout(timer);
    panel.hidden = true;
    active = -1;
    panel.querySelectorAll('[role="option"]').forEach(option => {
      option.setAttribute('aria-selected', 'false');
    });
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }
  function select(index) {
    active = index;
    [...panel.querySelectorAll('[role="option"]')].forEach((option, i) => {
      option.setAttribute('aria-selected', String(i === index));
    });
    const option = panel.children[index];
    if (option) input.setAttribute('aria-activedescendant', option.id);
    else input.removeAttribute('aria-activedescendant');
  }
  function position() {
    const box = input.getBoundingClientRect();
    const parent = host.getBoundingClientRect();
    panel.style.left = `${box.left - parent.left - host.clientLeft + host.scrollLeft}px`;
    panel.style.top = `${box.bottom - parent.top - host.clientTop + host.scrollTop + 6}px`;
    panel.style.width = `${box.width}px`;
  }

  function show() {
    clearTimeout(timer);
    const needle = norm(input.value);
    if (!needle || document.activeElement !== input) return close();
    items = [];
    for (const game of games) {
      if (norm(game.title ?? '').includes(needle) ||
          (game.categories ?? []).some(cat => norm(cat).includes(needle))) {
        items.push(game);
        if (items.length === 6) break;
      }
    }
    panel.replaceChildren();
    active = -1;
    input.removeAttribute('aria-activedescendant');
    items.forEach((game, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'live-search__option';
      button.id = `${uid}-option-${index}`;
      button.dataset.game = game.slug;
      button.dataset.index = String(index);
      button.tabIndex = -1;
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', 'false');
      const cover = document.createElement('span');
      cover.className = 'live-search__cover';
      cover.setAttribute('aria-hidden', 'true');
      cover.textContent = Array.from(String(game.title ?? '').trim())[0] || '?';
      if (game.image) {
        const image = document.createElement('img');
        image.alt = '';
        image.src = game.image;
        image.addEventListener('error', () => image.remove(), { once: true });
        cover.append(image);
      }
      const content = document.createElement('span');
      content.className = 'live-search__content';
      const title = document.createElement('span');
      title.className = 'live-search__title';
      title.append(titleFragment(game.title, needle));
      const categories = document.createElement('span');
      categories.className = 'live-search__categories';
      categories.textContent = (game.categories ?? []).slice(0, 2).join(' · ');
      content.append(title, categories);
      button.append(cover, content);
      panel.append(button);
    });
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'live-search__empty';
      empty.setAttribute('role', 'presentation');
      empty.textContent = 'Sin resultados';
      panel.append(empty);
    }
    position();
    panel.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }

  input.addEventListener('input', () => {
    close();
    if (norm(input.value)) timer = setTimeout(show, 120);
  });
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Tab') return close();
    if (event.key === 'Escape') {
      if (!panel.hidden) {
        event.preventDefault();
        event.stopPropagation();
        close();
        input.focus({ preventScroll: true });
      } else close();
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!norm(input.value)) return;
      event.preventDefault();
      if (panel.hidden) show();
      if (!items.length || panel.hidden) return;
      const next = active < 0
        ? (event.key === 'ArrowDown' ? 0 : items.length - 1)
        : (active + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      select(next);
    } else if (event.key === 'Enter' && !panel.hidden && active >= 0) {
      event.preventDefault();
      event.stopPropagation();
      const slug = items[active].slug;
      close();
      openGame(slug);
    }
  });

  panel.addEventListener('mousedown', event => event.preventDefault());
  panel.addEventListener('mouseover', event => {
    const option = event.target.closest('.live-search__option');
    if (option) select(Number(option.dataset.index));
  });
  panel.addEventListener('click', event => {
    const option = event.target.closest('.live-search__option');
    if (!option) return;
    event.stopPropagation();
    const slug = option.dataset.game;
    close();
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    openGame(slug);
  });

  document.addEventListener('pointerdown', event => {
    if (event.target !== input && !panel.contains(event.target)) close();
  }, true);

  // FIX 1: dar tiempo al click antes de cerrar por blur (móvil/Safari)
  input.addEventListener('blur', () => setTimeout(close, 120));

  window.addEventListener('scroll', close, { capture: true, passive: true });
  window.addEventListener('resize', close);

  // FIX 2: usar el evento nativo toggle en lugar del MutationObserver
  const dialog = document.getElementById('gameDialog');
  if (dialog) dialog.addEventListener('toggle', close);
})();
/* ===== FIN BUSCADOR EN VIVO ===== */
(() => {
  "use strict";
  // 1. ADAPTADORES: completar estos cuatro; no se adivina tu esquema.
  const A = {
  games: () => games,
  categories: g => g.categories || [],
  title: g => g.title || "",
  platforms: g => [
    ...(g.pc ? ["pc"] : []),
    ...(g.android ? ["an"] : [])
  ],
  slug: g => String(g.slug ?? ""),
  key: label => norm(label),
  rail: () => $("forYou")
};
  if (["games", "categories", "title", "platforms"]
      .some(k => typeof A[k] !== "function")) {
    console.warn("Para vos: completá los cuatro adaptadores del parche.");
    return;
  }
  const original = {
    score: forYouScore, list: forYouList, reason: tasteReason,
    interest: registerInterest, open: openGame
  };
  // Verifica que los bindings admitan wraps antes de instalar cualquiera.
  try {
    forYouScore = original.score; forYouList = original.list;
    tasteReason = original.reason; registerInterest = original.interest;
    openGame = original.open;
  } catch {
    console.warn("Para vos: las funciones deben ser reasignables.");
    return;
  }

  // 2. ESTADO LOCAL: claves nuevas; fallas de storage no rompen la UI.
  const VISIT_KEY = "nomada_vistos_v1";
  const DISMISS_KEY = "nomada_descartados_v1";
  const COVISIT_KEY = "nomada_covisitas_v1";
  const DAY = 86400000, TTL = 30 * DAY;
  const dict = () => Object.create(null);
  const num = x => Number.isFinite(Number(x)) ? Number(x) : 0;
  const positive = x => Math.max(0, num(x));
  const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  let warned = false;
  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch {
      if (!warned) {
        warned = true;
        toast("No se pudo guardar la personalización en este navegador.");
      }
    }
  }
  function numbers(value) {
    const out = dict();
    if (value && typeof value === "object" && !Array.isArray(value))
      for (const [k, v] of Object.entries(value))
        if (positive(v)) out[k] = positive(v);
    return out;
  }
  let seen, dismissed, co;
  function load() {
    const visits = read(VISIT_KEY, []);
    seen = new Set(Array.isArray(visits)
      ? visits.filter(x => typeof x === "string") : []);
    dismissed = numbers(read(DISMISS_KEY, {}));
    const saved = read(COVISIT_KEY, {});
    co = { pairs: numbers(saved?.pairs), t: positive(saved?.t) || Date.now() };
  }
  load();
  function blocked(slug, now) {
    return positive(dismissed[slug]) > now - TTL;
  }
  function tags(g) {
    const unique = new Map();
    for (const value of A.categories(g) || []) {
      const label = String(value), key = String(A.key(label));
      if (key && !unique.has(key)) unique.set(key, { key, label });
    }
    return [...unique.values()].sort((a, b) => cmp(a.key, b.key));
  }
  function points(key) { return positive(tastes.e?.[key]); }
  function rankedTags(g) {
    return tags(g).sort((a, b) =>
      points(b.key) - points(a.key) || cmp(a.key, b.key));
  }
  function primary(g) { return rankedTags(g)[0]?.key || ""; }
  function pairs(g) {
    const list = tags(g), result = [];
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++)
        result.push(JSON.stringify([list[i].key, list[j].key]));
    return result; // JSON evita colisiones si una etiqueta contiene "+".
  }
  function decay(now) {
    return 2 ** (-Math.max(0, now - co.t) /
      (Math.max(1, num(TASTE_HALF_LIFE)) * DAY));
  }
  function remember(g) {
    const now = Date.now(), factor = decay(now);
    seen.add(A.slug(g));
    for (const key of Object.keys(co.pairs)) co.pairs[key] *= factor;
    for (const key of pairs(g)) co.pairs[key] = (co.pairs[key] || 0) + 1;
    co.t = now;
    write(VISIT_KEY, [...seen].sort(cmp));
    write(COVISIT_KEY, co);
    schedule();
  }

  // 3. WRAP: score original + recencia + co-visitas + novedad.
  function scoreAt(g, now) {
    const base = positive(original.score.call(this, g));
    let total = 0, recent = 0;
    for (const { key } of tags(g)) {
      const value = points(key), stamp = positive(tastes.t7?.[key]);
      total += value;
      if (stamp && stamp <= now && now - stamp < 7 * DAY) recent += value;
    }
    const recency = total ? 1 + 0.3 * recent / total : 1;
    const ps = pairs(g), factor = decay(now);
    const mean = ps.length
      ? ps.reduce((sum, key) => sum + positive(co.pairs[key]) * factor, 0)
        / ps.length : 0;
    // Bonus saturado: no crece indefinidamente ni premia tener más etiquetas.
    const bonus = 0.15 * (1 + base) * mean / (1 + mean);
    return (base * recency + bonus) * (seen.has(A.slug(g)) ? 1 : 1.2);
  }
  forYouScore = function(g) { return scoreAt.call(this, g, Date.now()); };

  // 4. WRAP: razón específica; empate de plataformas = sin preferencia.
  tasteReason = function(g) {
    const labels = rankedTags(g).filter(t => points(t.key) > 0)
      .slice(0, 2).map(t => t.label);
    if (!labels.length) return "";
    const pc = positive(tastes.p?.pc), an = positive(tastes.p?.an);
    const preferred = pc > an ? "pc" : an > pc ? "an" : "";
    const suffix = preferred && (A.platforms(g) || []).includes(preferred)
      ? preferred === "pc" ? " · Para PC" : " · Para Android" : "";
    return labels.join(" e ") + suffix;
  };

  // 5. WRAP: universo completo, descartes, diversidad y orden estable.
  function buildList() {
    const now = Date.now(), unique = new Map();
    for (const g of A.games() || []) {
      const slug = A.slug(g);
      if (slug && !unique.has(slug) && !blocked(slug, now))
        unique.set(slug, g);
    }
    const pool = [...unique].map(([slug, g]) => ({
      g, slug, category: primary(g), score: scoreAt(g, now),
      popular: positive(rawScore(g))
    }));
    const ranked = pool.slice().sort((a, b) =>
      b.score - a.score || cmp(a.slug, b.slug));
    const top3 = new Set(ranked.slice(0, 3).map(x => x.slug));
    const counts = new Map(), selected = new Set(), result = [];
    function add(item, cap) {
      const count = counts.get(item.category) || 0;
      if (result.length >= 12 || selected.has(item.slug) || count >= cap)
        return;
      counts.set(item.category, count + 1);
      selected.add(item.slug);
      const reason = !seen.has(item.slug) && top3.has(item.slug)
        ? "Nuevo para vos" : tasteReason(item.g) || "Popular ahora";
      result.push({ g: item.g, reason });
    }
    for (const item of ranked) if (item.score > 0) add(item, 3);
    const popular = pool.slice().sort((a, b) =>
      b.popular - a.popular || cmp(a.slug, b.slug));
    for (const item of popular) add(item, 4);
    return result; // Puede dar menos de 12: nunca rompe el límite de 4.
  }
  forYouList = function() {
    const result = buildList();
    schedule(); // Decora después de que renderRows termine su render normal.
    return result;
  };

  // 6. WRAPS: conservar lógica original y su valor de retorno.
  registerInterest = function(g, type, sign = 1) {
    const result = original.interest.apply(this, arguments);
    if (["vista", "favorito", "descarga"].includes(type) && sign > 0) {
      tastes.t7 = numbers(tastes.t7);
      const now = Date.now();
      for (const { key } of tags(g)) tastes.t7[key] = now;
      write(TASTE_KEY, tastes);
    }
    schedule();
    return result;
  };
  openGame = function(slug) {
    const result = original.open.apply(this, arguments);
    const g = (A.games() || []).find(item => A.slug(item) === String(slug));
    if (g) {
      if (result && typeof result.then === "function")
        result.then(() => remember(g), () => {});
      else remember(g);
    }
    return result;
  };

  // 7. RENDER LOCAL: botón hermano de card(), nunca dentro de su enlace.
  let pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    Promise.resolve().then(() => { pending = false; paint(); });
  }
  // Una sola fila: juegos parecidos al que estás mirando, mezclados con los elegidos para vos.
  function mixed() {
    if (!active) return [];
    const sim = relatedGames(active);
    const pers = hasTastes() ? buildList() : [];
    const out = [], used = new Set([A.slug(active)]);
    const add = (g, reason, p) => {
      const sl = A.slug(g);
      if (used.has(sl) || out.length >= 12) return;
      used.add(sl); out.push({ g, reason, p });
    };
    for (let i = 0; i < Math.max(sim.length, pers.length); i++) {
      if (sim[i]) add(sim[i], "", false);
      if (pers[i]) add(pers[i].g, pers[i].reason, true);
    }
    return out;
  }
  relatedPaint = () => paint();
  function paint() {
    const rail = A.rail();
    if (!rail) return;
    const scroll = rail.scrollLeft;
    const focus = document.activeElement;
    const focusSlug = rail.contains(focus) ? focus?.dataset?.fyDismiss : null;
    const items = mixed();
    $("relatedSection").hidden = !items.length;
    rail.classList.add("fy-plus");
    rail.innerHTML = items.map(({ g, reason, p }) => {
      const slug = esc(A.slug(g)), title = esc(String(A.title(g)));
      return `<div class="fy-item">${card(g)}</div>`;
    }).join("");
    rail.scrollLeft = scroll;
    if (focusSlug != null) {
      const buttons = [...rail.querySelectorAll(".fy-dismiss")];
      (buttons.find(b => b.dataset.fyDismiss === focusSlug)
        || buttons[0])?.focus({ preventScroll: true });
    }
  }

  // Captura: bloquea también handlers delegados de apertura en fase burbuja.
  document.addEventListener("click", event => {
    const button = event.target instanceof Element
      ? event.target.closest(".fy-dismiss") : null;
    const rail = A.rail();
    if (!button || !rail?.contains(button)) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    dismissed[button.dataset.fyDismiss] = Date.now();
    for (const slug of Object.keys(dismissed))
      if (!blocked(slug, Date.now())) delete dismissed[slug];
    write(DISMISS_KEY, dismissed);
    paint();
    toast("No te lo recomendaremos durante 30 días.");
  }, true);
  window.addEventListener("storage", event => {
    if (event.key === null ||
        [VISIT_KEY, DISMISS_KEY, COVISIT_KEY].includes(event.key)) {
      load();
      schedule();
    }
  });
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", schedule, { once: true });
  else schedule();
})();


/* ================= DETALLES PREMIUM ================= */
/* Franja de datos bajo el buscador: cantidad de novelas, plataformas y última novedad. */
function actualizarTrust(){
  const el=$("trust");if(!el||!games.length)return;
  const ultima=games.reduce((m,g)=>Math.max(m,Date.parse(g.updated)||0,Date.parse(g.created)||0),0);
  const rel=tiempoRelativo(new Date(ultima).toISOString());
  const plats=games.some(g=>g.pc)&&games.some(g=>g.android)?"PC y Android":games.some(g=>g.android)?"Android":"PC";
  el.innerHTML=`<span><i class="live" aria-hidden="true"></i><b>${games.length}</b> novelas en español</span><span>Para <b>${plats}</b></span>${rel?`<span>Última novedad: <b>${esc(rel)}</b></span>`:""}`;
  el.classList.add("on");
}
(()=>{
  const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
  /* Brillo rosa que sigue al mouse dentro de cada tarjeta (solo con mouse). */
  if(matchMedia("(hover:hover)").matches&&!reduce){
    document.addEventListener("pointermove",e=>{
      const c=e.target.closest&&e.target.closest(".card");if(!c)return;
      const r=c.getBoundingClientRect();
      c.style.setProperty("--mx",(e.clientX-r.left)+"px");c.style.setProperty("--my",(e.clientY-r.top)+"px");
    },{passive:true});
  }
  /* Las tarjetas y los títulos de sección aparecen suavemente al llegar a la pantalla. */
  if(!reduce&&"IntersectionObserver" in window){
    const sel=".card,.section-head,.support";
    const io=new IntersectionObserver(es=>es.forEach(en=>{
      if(!en.isIntersecting)return;
      const t=en.target;io.unobserve(t);t.classList.add("in");
      t.addEventListener("animationend",()=>{t.classList.remove("rv","in");t.style.removeProperty("--d")},{once:true});
    }),{rootMargin:"0px 0px -5% 0px"});
    const mark=root=>{
      if(!root||!root.querySelectorAll)return;
      const list=[...(root.matches&&root.matches(sel)?[root]:[]),...root.querySelectorAll(sel)].filter(x=>!x.classList.contains("rv")&&!x.closest("dialog"));
      list.forEach((el,i)=>{el.classList.add("rv");el.style.setProperty("--d",(i%6)*60+"ms");io.observe(el)});
    };
    const main=document.querySelector("main");
    mark(main);
    new MutationObserver(ms=>ms.forEach(m=>m.addedNodes.forEach(n=>{if(n.nodeType===1)mark(n)}))).observe(main,{childList:true,subtree:true});
  }
  /* Botón para volver arriba y sombra del encabezado al bajar. */
  const up=document.createElement("button");
  up.type="button";up.className="to-top";up.setAttribute("aria-label","Volver arriba");up.textContent="↑";up.hidden=true;
  up.addEventListener("click",()=>scrollTo({top:0,behavior:reduce?"auto":"smooth"}));
  document.body.appendChild(up);
  const header=document.querySelector(".header");
  let tick=false;
  const onScroll=()=>{
    if(tick)return;tick=true;
    requestAnimationFrame(()=>{
      tick=false;const y=scrollY;
      up.hidden=y<900;
      if(header)header.classList.toggle("scrolled",y>8);
    });
  };
  addEventListener("scroll",onScroll,{passive:true});onScroll();
})();

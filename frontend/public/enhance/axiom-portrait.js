(() => {
  "use strict";
  const base = "/companion/kay/";
  const faceKey = "axiom-companion-portrait-face";
  const style = document.createElement("style");
  style.textContent = `
    .companion-stage .kay-view {display:block;width:100%;height:calc(100% - 30px);object-fit:contain;cursor:pointer;user-select:none;touch-action:none}
    .companion-stage .kay-view:focus-visible {outline:2px solid var(--primary);outline-offset:-3px}
    .companion-stage .portrait-actions {position:absolute;bottom:4px;left:0;right:0;display:flex;justify-content:center;gap:6px}
    .portrait-actions select,.portrait-actions button {color:inherit;background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:2px 6px;font:12px/1.4 system-ui;cursor:pointer;max-width:36%}
    @media(max-height:480px){.companion-stage-region .companion-stage:has(.kay-view){height:100px}}
  `;
  document.head.append(style);
  const svgNode = tag => document.createElementNS("http://www.w3.org/2000/svg",tag);
  const clamp = n => Math.max(0,Math.min(1,n));
  const smooth = n => clamp(n)**2 * (3-2*clamp(n));
  const envelope = (k,a,b) => smooth(k/a)*smooth((1-k)/(1-b));
  const STAND = [[111,206,111,256],[147,206,147,256]];
  const gestures = new Set(["nod","shake","wave","bow","shiver","flap"]);
  const get = name => fetch(base+name).then(r=>r.json());
  let resources;
  function loadImage(url) {
    const image = new Image();
    image.src = url;
    return image.decode();
  }

  // Supply the frame data normally produced by the Coopanion desktop host.
  function controller(pet,figure,words,entries,faces,actions) {
    const lookup = new Map(entries.map(item=>[item.id,item]));
    let t=0,start=0,command=null,pose="idle",facing=1,sit=0,blinkAt=2;
    let drag=null,dx=0,dy=0;
    let target=[0,0],look=[0,0],thinking=false;
    function play(id) {
      const item=lookup.get(id);
      if (!item) return;
      if (id==="turn") facing*=-1;
      if (id==="sit" || id==="sleep") pose=id;
      else if (!["nod","shake","look","wag-happy","tilt-curious","sniff-around","eat-honey","eat-mushroom"].includes(id) && item.kind==="motion") pose="idle";
      command=item;
      start=t;
      actions.value=item.kind==="motion"?id:"";
    }
    function step(dt) {
      t+=dt;
      const elapsed=t-start;
      if(command && elapsed>=command.seconds){
        command=null;
        actions.value=pose==="idle"?"":pose;
      }
      const id=command?.id;
      const k=command?clamp(elapsed/command.seconds):0;
      const env=envelope(k,.15,.82);
      const gesture=(gestures.has(id)||words[id]?.motion)?{kind:id,k}:null;
      const travel=id==="walk" || id==="run";
      const jumping=id==="jump" || id==="hop";
      const mode=drag?"drag":travel||id==="dance"?id:jumping?"air":pose;
      sit+=(Number(pose!=="idle")-sit)*(1-Math.exp(-dt*9));
      let face=faces.value;
      if (thinking) face="thinking";
      if (command?.kind==="expression") face=id;
      if (id==="dizzy") face="dizzy";
      if (pose==="sleep") face="sleep";
      if (drag) face="dragged";
      dx+=((drag?.x||0)-dx)*(1-Math.exp(-dt*15));
      dy+=((drag?.y||0)-dy)*(1-Math.exp(-dt*15));
      const phase=elapsed*(id==="run"?14:7.5);
      const legs=travel?STAND.map(([x,y,fx,fy],i)=>{
        const angle=phase+i*Math.PI;
        return [x,y,fx+Math.sin(angle)*env*(id==="run"?28:17),fy-Math.max(0,Math.cos(angle))*env*11];
      }):STAND;
      const stride=2*Math.PI*k*(id==="run"?3:2);
      const shift=travel?Math.sin(stride)*env*facing*46:0;
      const direction=travel && Math.cos(stride)<0?-facing:facing;
      const jump=jumping?Math.max(0,1-((k-.45)/.34)**2)*(id==="jump"?32:16):0;
      const spin=id==="spin"?360*smooth(k):id==="dance"?9*Math.sin(elapsed*7)*env:0;
      const flip=id==="turn"?-Math.cos(Math.PI*k):1;
      const sway=id==="dizzy"?Math.sin(k*23)*env*9:0;
      pet.setAttribute("transform",`translate(${128+shift+dx} ${136-jump+dy}) rotate(${spin}) scale(${direction*flip} 1) translate(-128 -136)`);
      if(t>blinkAt+.18)blinkAt=t+2+Math.random()*3;
      const blink=Math.max(0,1-Math.abs(t-blinkAt-.09)/.09);
      const aim=id==="look"?[6*Math.sin(k*10)*env,-3*env]:[target[0]*direction,target[1]];
      look=look.map((x,i)=>x+(aim[i]-x)*(1-Math.exp(-dt*10)));
      const marks={orbit:face==="dizzy"||id==="eat-mushroom"&&elapsed>1.88&&elapsed<6.2,
        think:face==="thinking",question:face==="confused",bang:face==="surprised"};
      figure.draw(pet,marks,{t,mode,modeT:elapsed,sit,face,gesture,look,legs,blink,
        eyeClose:pose==="sleep"?1:0,groupRot:sway,facing:direction,
        low:travel?-Math.abs(Math.sin(phase))*env*3:0,swing:drag?(drag.x-dx)*.7:travel?Math.sin(phase)*env*16:0});
    }
    return {step,do:play,pointer(type,p){if(type==="move")target=p;
        if(type==="down"){pose="idle";command=null;actions.value="";drag=p}
        if(type==="up")drag=null;},
      set(s){if("thinking" in s)thinking=s.thinking},
      choose(){pose="idle";command=null;actions.value=""}};
  }

  async function attach(stage) {
    const fallback=new Image();
    fallback.className="kay-view";
    fallback.alt="小刻";
    fallback.src=base+"thumb.png";
    stage.append(fallback);
    resources ??= Promise.all([import(base+"figure.js"),get("model.json"),get("figure.json")]);
    const [{createKayBody},model,{vocab}]=await resources;
    const svg=svgNode("svg"),pet=svgNode("g");
    svg.setAttribute("viewBox","-22 -38 300 305");
    svg.setAttribute("class","kay-view");
    svg.setAttribute("role","button");
    svg.setAttribute("aria-label","和小刻互动");
    svg.setAttribute("tabindex","0");
    svg.append(pet);
    const bar=document.createElement("div");
    bar.className="portrait-actions";
    function menu(kind,label) {
      const select=document.createElement("select");
      select.setAttribute("aria-label",label);
      select.title=label;
      if(kind==="motion")select.add(new Option("动作",""));
      for(const v of vocab.filter(item=>item.kind===kind))
        select.add(new Option(v.names.zh[0],v.id));
      bar.append(select);
      return select;
    }
    const faces=menu("expression","小刻表情"),actions=menu("motion","小刻动作");
    try {faces.value=localStorage.getItem(faceKey)||"neutral"} catch {}
    if(!faces.value) faces.value="neutral";
    const kit={STAND,envelope,createBody:(_, {figure,words})=>controller(pet,figure,words,vocab,faces,actions)};
    const body=await createKayBody(base,{model,kit,host:{},asset:path=>base+path,loadImage});
    if(!stage.isConnected)return;
    body.step(.016);
    fallback.replaceWith(svg);
    stage.append(bar);
    const pause=document.createElement("button");
    pause.type="button";bar.append(pause);
    let paused=false,raf=0,last=0,visible=true;
    const status=stage.parentElement.querySelector(".companion-status");
    let busy=false;
    function frame(now){
      raf=0;
      if(!stage.isConnected){cleanup();return}
      if(!visible||paused||document.hidden)return;
      if(now-last>=1000/30-1){
        const next=status?.dataset.state==="busy";
        if(next!==busy){
          busy=next;body.set({thinking:busy});
          if(!busy && !actions.value)body.do("nod");
        }
        body.step(Math.min(.05,(now-last)/1000));
        last=now;
      }
      raf=requestAnimationFrame(frame);
    }
    function resume(){
      if(!paused && visible && !document.hidden && !raf)raf=requestAnimationFrame(frame);
    }
    function setPaused(value){
      paused=value;
      pause.textContent=paused?"继续":"暂停";
      pause.setAttribute("aria-pressed",String(paused));
      resume();
    }
    pause.onclick=()=>setPaused(!paused);
    faces.onchange=()=>{
      try{localStorage.setItem(faceKey,faces.value)}catch{}
      body.choose();body.step(.016);
    };
    actions.onchange=()=>{setPaused(false);body.do(actions.value||"stand")};
    const choices=["wave","wag-happy","tilt-curious","hop-joy","act-plead","eat-honey","sniff-around"];
    let index=0;
    function greet(){
      setPaused(false);
      body.do(choices[index++%choices.length]);
    }
    let hold=null;
    svg.addEventListener("pointerdown",e=>{
      if(e.button!==0 || !e.isPrimary)return;
      const rect=svg.getBoundingClientRect();
      hold={id:e.pointerId,x:e.clientX,y:e.clientY,scale:Math.max(300/rect.width,305/rect.height),dragged:false};
      svg.setPointerCapture(e.pointerId);
    });
    svg.addEventListener("pointermove",e=>{
      if(!hold || e.pointerId!==hold.id)return;
      const x=e.clientX-hold.x,y=e.clientY-hold.y;
      if(!hold.dragged && Math.hypot(x,y)<5)return;
      hold.dragged=true;
      setPaused(false);
      body.pointer("down",{x:Math.max(-36,Math.min(36,x*hold.scale)),y:Math.max(-30,Math.min(0,y*hold.scale))});
    });
    function release(e){
      if(!hold || e.pointerId!==hold.id)return;
      const dragged=hold.dragged;
      hold=null;
      body.pointer("up");
      if(e.type==="pointerup"){
        if(dragged)body.do("nod");
        else greet();
      }
    }
    for(const name of ["pointerup","pointercancel","lostpointercapture"])svg.addEventListener(name,release);
    svg.onclick=e=>{if(e.detail===0)greet()};
    svg.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();greet()}};
    function track(e){
      if(!visible||paused)return;
      const rect=svg.getBoundingClientRect();
      body.pointer("move",[6*Math.tanh((e.clientX-rect.left-rect.width/2)/140),
        5*Math.tanh((e.clientY-rect.top-rect.height*.5)/110)]);
    }
    const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;resume()});
    observer.observe(svg);
    window.addEventListener("pointermove",track,{passive:true});
    document.addEventListener("visibilitychange",resume);
    function cleanup(){
      observer.disconnect();
      window.removeEventListener("pointermove",track);
      document.removeEventListener("visibilitychange",resume);
      cancelAnimationFrame(raf);
      stages.delete(stage);
    }
    stages.set(stage,cleanup);
    if(faces.value==="neutral")body.do("wave");
    setPaused(false);
  }
  const stages=new Map();
  function scan(){
    for(const [stage,cleanup] of stages)if(!stage.isConnected)cleanup();
    for(const stage of document.querySelectorAll(".companion-stage"))
      if(!stage.querySelector(".kay-view"))attach(stage).catch(err=>console.error("小刻加载失败",err));
  }
  new MutationObserver(records=>{
    if(records.some(r=>!r.target.closest?.(".kay-view") && [...r.addedNodes,...r.removedNodes].some(n=>
      n.nodeType===1 && (n.matches(".companion-stage")||n.querySelector(".companion-stage")))))scan();
  }).observe(document.body,{childList:true,subtree:true});
  scan();
})();

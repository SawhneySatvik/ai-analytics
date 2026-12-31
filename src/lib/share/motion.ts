// The one moment on a shared page: the year draws itself from its days. Flat letters
// stand there from the start, readable. A wave runs along the dates; each day rises
// as it passes, the letters swell under it, and the mascot is lifted by its day.
//
// The finished drawing is what the server sends. This only plays the way there, so
// without it, or with reduced motion, the page is complete. Any tap, key or scroll
// jumps to the end. Plain JavaScript, sent as it stands.

export const DRAW_SCRIPT = `(function(){
if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
var WAVE=1100,RISE=560,WAIT=280,ALL=WAIT+WAVE+RISE*1.6;
var ease=function(t){return t<=0?0:t>=1?1:1-Math.pow(1-t,4)};
var shown=Array.prototype.filter.call(document.querySelectorAll("svg[data-draw]"),function(s){return s.getBoundingClientRect().width>0});
if(!shown.length)return;
var parts=[],masks=[],notes=[];
shown.forEach(function(svg){
  var box=svg.viewBox.baseVal,at=function(x){return Math.max(0,Math.min(1,(x-box.x)/box.width))*WAVE};
  svg.querySelectorAll("path[data-from]").forEach(function(p){
    var end=p.getAttribute("d"),a=p.dataset.from.split(/([MLHVZz ]+)/),b=end.split(/([MLHVZz ]+)/);
    if(a.length!==b.length)return;
    var x=0,when=[],isY=[],cmd="M",n=0;
    for(var i=0;i<b.length;i++){
      if(i%2){var c=b[i].replace(/[ Zz]/g,"");if(c){cmd=c;n=0}else if(b[i]===" ")n=1;when.push(0);isY.push(false);continue}
      var y=cmd==="V"||(cmd!=="H"&&n===1);
      if(!y)x=+b[i]||0;
      when.push(at(x));isY.push(y&&a[i]!==b[i]);
    }
    parts.push({p:p,end:end,a:a.map(Number),b:b,to:b.map(Number),when:when,isY:isY});
  });
  svg.querySelectorAll("[data-lift]").forEach(function(g){masks.push({g:g,by:+g.dataset.lift,when:at(+g.dataset.x)})});
  svg.querySelectorAll("[data-note]").forEach(function(g){notes.push({g:g,when:at(+g.dataset.x)+RISE*.6})});
});
var paint=function(t){
  parts.forEach(function(q){
    var out="";
    for(var i=0;i<q.b.length;i++)out+=q.isY[i]?Math.round((q.a[i]+(q.to[i]-q.a[i])*ease((t-q.when[i])/RISE))*10)/10:q.b[i];
    q.p.setAttribute("d",out);
  });
  masks.forEach(function(m){m.g.setAttribute("transform","translate(0 "+(m.by*(1-ease((t-m.when)/RISE))).toFixed(1)+")")});
  notes.forEach(function(m){m.g.style.opacity=ease((t-m.when)/RISE)});
};
var over=false,from=null,began=0,on=["pointerdown","keydown","wheel","touchmove"];
var finish=function(){
  if(over)return;over=true;
  parts.forEach(function(q){q.p.setAttribute("d",q.end)});
  masks.forEach(function(m){m.g.removeAttribute("transform")});
  notes.forEach(function(m){m.g.style.opacity=""});
  on.forEach(function(e){removeEventListener(e,finish)});
};
var step=function(now){
  if(over)return;
  if(from===null){from=now;began=Date.now()}
  var t=now-from-WAIT;
  if(t+WAIT>=ALL)return finish();
  paint(t);requestAnimationFrame(step);
};
on.forEach(function(e){addEventListener(e,finish,{passive:true})});
paint(-1);requestAnimationFrame(step);
// A tab in the background waits for its reader. One that is in view and gets no
// frames, as in a screenshot, is given the finished drawing.
setTimeout(function(){if(!document.hidden&&(from===null||Date.now()-began>=ALL))finish()},ALL+400);
})();`;

/** Copy the line to paste. It is always in view, so nobody pastes something they have not seen. */
export const COPY_SCRIPT = `(function(){
var button=document.getElementById("copy"),line=document.getElementById("line"),said=document.getElementById("said"),send=document.getElementById("send");
button.addEventListener("click",function(){
  var done=function(){said.textContent="Copied. Now paste it into Claude Code, Codex or OpenCode, on the computer you work on:"};
  var by=function(){getSelection().selectAllChildren(line);said.textContent="Your browser did not let us copy it. Copy this line and paste it into Claude Code, Codex or OpenCode:"};
  if(navigator.clipboard)navigator.clipboard.writeText(line.textContent).then(done,by);else by();
});
send.addEventListener("click",function(){
  if(navigator.share)return void navigator.share({url:location.href}).catch(function(){});
  var told=function(t){return function(){said.textContent=t}};
  if(navigator.clipboard)navigator.clipboard.writeText(location.href).then(told("Link copied. Send it to yourself and open it on your computer."),told("Copy the address of this page and open it on your computer."));
  else told("Copy the address of this page and open it on your computer.")();
});
})();`;

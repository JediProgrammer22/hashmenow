/* #hashmenow hero: digital rain made of SHA-256 hex characters.
   Dense columns, long fading trails, glowing white heads, flickering glyphs, three depth layers.
   Pauses when the hero is off screen or the tab is hidden; one still frame for reduced motion. */
(function(){
  var c=document.getElementById("rain"); if(!c||!c.getContext)return;
  var ctx=c.getContext("2d");
  var GLYPHS="0123456789abcdef0123456789abcdef";            // hex, the alphabet of a fingerprint
  var LAYERS=[                                              // far to near
    {size:12, speed:.28, alpha:.35, blur:0,  density:.55},
    {size:17, speed:.45, alpha:.7,  blur:6,  density:.6},
    {size:24, speed:.7,  alpha:1,   blur:14, density:.35}
  ];
  var FPS=30, reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var streams=[], w=0, h=0, dpr=1, running=false, last=0, visible=true, raf=0, px=-9999, py=-9999;

  function rnd(a,b){return a+Math.random()*(b-a)}
  function g(){return GLYPHS[(Math.random()*GLYPHS.length)|0]}
  function makeStream(L,x,fresh){
    var rows=Math.ceil(h/L.size)+2, len=((rnd(.35,1)*rows*.9)|0)+6;
    var s={L:L,x:x,y:fresh?rnd(-rows,rows):rnd(-rows*.6,-2),v:L.speed*rnd(.6,1.4),len:Math.max(6,len),chars:[]};
    for(var i=0;i<rows+len;i++)s.chars.push(g());
    return s;
  }
  function setup(){
    var r=c.getBoundingClientRect(); dpr=Math.min(window.devicePixelRatio||1,2);
    w=r.width; h=r.height; c.width=w*dpr; c.height=h*dpr; ctx.setTransform(dpr,0,0,dpr,0,0);
    streams=[];
    LAYERS.forEach(function(L){
      var n=Math.ceil(w/L.size);
      for(var i=0;i<n;i++) if(Math.random()<L.density) streams.push(makeStream(L,i*L.size,true));
    });
  }
  function draw(){
    ctx.clearRect(0,0,w,h);
    for(var s=0;s<streams.length;s++){
      var st=streams[s], L=st.L, head=Math.floor(st.y);
      ctx.font="500 "+L.size+"px 'Geist Mono', ui-monospace, Menlo, monospace";
      var near=Math.abs(st.x-px)<110;
      for(var k=0;k<st.len;k++){
        var row=head-k; if(row<0)break; var y=row*L.size; if(y>h+L.size)continue;
        if(Math.random()<.035)st.chars[row]=g();            // glyphs flicker while they fall
        var a=Math.pow(1-k/st.len,1.6)*L.alpha*(near?1.25:1);
        if(k===0){
          ctx.shadowColor="rgba(182,240,204,.95)"; ctx.shadowBlur=L.blur;
          ctx.fillStyle="rgba(240,255,246,"+Math.min(1,L.alpha+.1)+")";
        } else if(k<3){
          ctx.shadowBlur=L.blur*.5; ctx.fillStyle="rgba(182,240,204,"+a+")";
        } else {
          ctx.shadowBlur=0; ctx.fillStyle=(k<st.len*.45?"rgba(144,224,176,":"rgba(63,191,130,")+a+")";
        }
        ctx.fillText(st.chars[row]||g(),st.x,y);
      }
      ctx.shadowBlur=0;
      st.y+=st.v*(near?1.5:1);
      if((head-st.len)*L.size>h) streams[s]=makeStream(L,st.x,false);
    }
  }
  function frame(t){ raf=requestAnimationFrame(frame); if(t-last<1000/FPS)return; last=t; draw(); }
  function still(){ draw(); }
  function start(){ if(running||reduced||!visible||document.hidden)return; running=true; last=0; raf=requestAnimationFrame(frame); }
  function stop(){ running=false; cancelAnimationFrame(raf); }

  ctx.textBaseline="top";
  setup(); if(reduced||document.hidden)still(); else start();
  window.__rainStill=still; /* used by the self-test only */
  var rt; window.addEventListener("resize",function(){clearTimeout(rt);rt=setTimeout(function(){stop();setup();ctx.textBaseline="top";if(reduced)still();else start()},150)});
  document.addEventListener("visibilitychange",function(){document.hidden?stop():start()});
  if("IntersectionObserver" in window)new IntersectionObserver(function(e){visible=e[0].isIntersecting;visible?start():stop()}).observe(c);
  c.parentElement.addEventListener("pointermove",function(e){var r=c.getBoundingClientRect();px=e.clientX-r.left;py=e.clientY-r.top});
  c.parentElement.addEventListener("pointerleave",function(){px=py=-9999});
})();

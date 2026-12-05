/* Floating nav: tucks away while scrolling down so it never covers what you're reading,
   and comes back as soon as you scroll up or reach the top. */
(function(){
  var nav=document.querySelector(".nav"); if(!nav)return;
  var last=window.scrollY, ticking=false;
  function update(){
    var y=window.scrollY, down=y>last+4, up=y<last-4;
    if(y<120||up) nav.classList.remove("tucked");
    else if(down) nav.classList.add("tucked");
    if(down||up) last=y;
    ticking=false;
  }
  window.addEventListener("scroll",function(){ if(!ticking){ticking=true;requestAnimationFrame(update)} },{passive:true});
  // keyboard users tabbing into the nav always get it back
  nav.addEventListener("focusin",function(){nav.classList.remove("tucked")});
})();

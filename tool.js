/* #hashmenow interactive demo.
   Logic is the updated tracker-demo.html (hashing, hash-chained log, flags, printable report).
   Only the rendering changed, to fit the dashboard layout. Nothing is saved or sent anywhere. */
(function(){
  var $=function(id){return document.getElementById("td-"+id)};
  var HOUR=3600000, T0=Date.parse("2026-11-25T09:00:00Z"), GENESIS=new Array(65).join("0");
  var ORIGINAL="Case 2026-12-4: information capstone disk image";
  var enc=new TextEncoder();
  var ALGO_NOTE={
    "MD5":"MD5: 128-bit, 32 characters. Researchers can build two different inputs with the same MD5, but it is still common in older forensic work.",
    "SHA-1":"SHA-1: 160-bit, 40 characters. NIST said in 2022 that SHA-1 should be phased out by the end of 2030.",
    "SHA-256":"SHA-256: 256-bit, 64 characters. This is what the real tracker uses.",
    "SHA-512":"SHA-512: 512-bit, 128 characters. A longer digest from the same family as SHA-256."
  };
  var DEVICES=[
    {id:"laptop",img:"dev-hdd",name:"Portable hard drive",lname:"portable hard drive",size:"512 GB",text:"Case 2026-12-4: information capstone disk image"},
    {id:"usb",img:"dev-usb",name:"USB flash drive",lname:"USB flash drive",size:"32 GB",text:"Case 2026-12-4: information capstone USB drive image"},
    {id:"phone",img:"dev-phone",name:"Smartphone",lname:"smartphone",size:"128 GB",text:"Case 2026-12-4: information capstone phone image"},
    {id:"sd",img:"dev-sd",name:"Memory card",lname:"memory card",size:"64 GB",text:"Case 2026-12-4: information capstone memory card image"}
  ];
  var device=DEVICES[0], acqToken=0;
  var SVG=function(id){return '<svg class="ico" aria-hidden="true"><use href="#'+id+'"/></svg>'};
  var REDUCED=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var algo="SHA-256", base="", now="", holder="Nate Paige", clock=T0+HOUR, log=[], busy=false, toastT=null, heroDone=false;

  /* ---------- MD5 (not built into browsers) ---------- */
  function md5(bytes){
    function add(x,y){return (x+y)|0}
    function rol(n,c){return (n<<c)|(n>>>(32-c))}
    var S=[7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
    var K=new Int32Array(64),i;
    for(i=0;i<64;i++)K[i]=Math.floor(Math.abs(Math.sin(i+1))*4294967296)|0;
    var len=bytes.length,nb=((len+8)>>>6)+1,w=new Int32Array(nb*16);
    for(i=0;i<len;i++)w[i>>2]|=bytes[i]<<((i%4)*8);
    w[len>>2]|=0x80<<((len%4)*8);
    w[nb*16-2]=(len*8)|0; w[nb*16-1]=Math.floor(len/536870912)|0;
    var a0=0x67452301,b0=0xefcdab89|0,c0=0x98badcfe|0,d0=0x10325476;
    for(var o=0;o<nb*16;o+=16){
      var A=a0,B=b0,C=c0,D=d0;
      for(i=0;i<64;i++){
        var F,g;
        if(i<16){F=(B&C)|(~B&D);g=i}
        else if(i<32){F=(D&B)|(~D&C);g=(5*i+1)%16}
        else if(i<48){F=B^C^D;g=(3*i+5)%16}
        else{F=C^(B|~D);g=(7*i)%16}
        F=add(add(F,A),add(K[i],w[o+g]));
        A=D;D=C;C=B;B=add(B,rol(F,S[i]));
      }
      a0=add(a0,A);b0=add(b0,B);c0=add(c0,C);d0=add(d0,D);
    }
    return [a0,b0,c0,d0].map(function(x){var s="";for(var j=0;j<4;j++)s+=("0"+((x>>>(j*8))&255).toString(16)).slice(-2);return s}).join("");
  }
  function hex(buf){return Array.prototype.map.call(new Uint8Array(buf),function(x){return ("0"+x.toString(16)).slice(-2)}).join("")}
  function hashBytes(a,bytes){
    if(a==="MD5")return Promise.resolve(md5(bytes));
    return crypto.subtle.digest(a,bytes).then(hex);
  }
  function hashText(a,t){return hashBytes(a,enc.encode(t))}
  window.__tdHash=hashBytes; /* used by the self-test only */

  /* ---------- helpers ---------- */
  function fmt(ms){return new Date(ms).toISOString().slice(0,19)+"Z"}
  function same(a,b){return a.trim().toLowerCase()===b.trim().toLowerCase()}
  function me(){return $("who").value.trim().slice(0,30)}
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
  function say(msg,good){
    var t=$("toast");t.innerHTML=SVG(good?"i-check":"i-x");
    var s=document.createElement("span");s.textContent=msg;t.appendChild(s);
    var x=document.createElement("button");x.type="button";x.className="toast-x";x.setAttribute("aria-label","Dismiss message");x.innerHTML=SVG("i-x");
    x.addEventListener("click",function(){t.hidden=true;clearTimeout(toastT)});t.appendChild(x);
    t.className=good?"good":"badt";t.hidden=true;void t.offsetWidth;t.hidden=false;
    clearTimeout(toastT);toastT=setTimeout(function(){t.hidden=true},4000);
    var gl=$("glast"); if(gl&&!$("tool").hidden){gl.className="g-last "+(good?"good":"bad");gl.innerHTML=SVG(good?"i-check":"i-x");var gs=document.createElement("span");gs.textContent=msg;gl.appendChild(gs);gl.hidden=false}
  }
  var signedIn=false;
  function flash(kind){
    if(REDUCED)return;
    [".c-print",".tile.status"].forEach(function(sel){ var el=document.querySelector(sel); if(!el)return;
      el.classList.remove("flash-ok","flash-bad"); void el.offsetWidth; el.classList.add(kind==="ok"?"flash-ok":"flash-bad") });
  }
  function needName(){
    if(!me()){say("Type your name and press Enter first. Every action in the log needs a person attached to it.");showWho();return true}
    if(!signedIn)confirmName(true);
    return false;
  }
  function showWho(){ $("whoform").hidden=false; $("signed").hidden=true; $("who").focus(); }
  function confirmName(quiet){
    var v=me();
    if(!v){say("Type your name first.");showWho();return false}
    signedIn=true; $("whoname").textContent=v; $("whoform").hidden=true; $("signed").hidden=false;
    step("name");
    if(!quiet)say("Signed in as "+v+". Every action you take is now logged under this name.",true);
    return true;
  }
  /* ---------- mission guide: one clear next step at a time ---------- */
  var GUIDE=[
    {id:"name",   t:"Sign in with your name",    x:"Every entry in a custody log needs a person attached to it. Type your name in the Step 1 card and press Enter.", sel:".c-name", btn:"#td-who"},
    {id:"take",   t:"Take custody",              x:"The evidence is still with Nate Paige. Press Take custody so the log records the handoff to you.", sel:".c-custody", btn:"#td-take"},
    {id:"verify1",t:"Run the integrity check",   x:"Press Verify now. The file is untouched, so it should PASS.", sel:".c-verify", btn:"#td-verify"},
    {id:"tamper", t:"Change or accept the hash", x:"Choose: Change the hash flips one bit of the file, Accept the hash leaves it as it is. Watch the fingerprint either way.", sel:".c-file", btn:"#td-choice"},
    {id:"verify2",t:"Check it again",            x:"Press Verify again. A changed file FAILS with HASH_MISMATCH. An accepted file PASSES.", sel:".c-verify2", btn:"#td-verify2"},
    {id:"edit",   t:"Try to cover it up",        x:"Press Attempt an edit to change a past record. The database refuses.", sel:".c-edit", btn:"#td-edit"},
    {id:"bypass", t:"Go around the protection",  x:"Press Bypass the protection and edit. The hash chain still catches it.", sel:".c-bypass", btn:"#td-bypass"},
    {id:"report", t:"Print the custody report",  x:"Press Open printable report to see everything a court would see.", sel:".c-report", btn:"#td-report"}
  ];
  var done={};
  function step(id){ if(!done[id]){done[id]=true;renderGuide();advance(id)} }
  function current(){ return GUIDE.filter(function(g){return !done[g.id]})[0] }
  function curId(){ var c=current(); return c?c.id:null }
  /* after a step succeeds: leave a "Next step" button on that card, then glide to the next card
     and put the cursor on its main button, so pressing Enter does the next step */
  /* after a step succeeds: show where its result appears, then wait for Enter (or a click) to move on */
  var RESULT={name:".c-name", take:".c-custody", verify1:".c-verify", tamper:".c-print", verify2:".c-print", edit:".c-edit", bypass:".c-log", report:null};
  var DONE_MSG={
    name:"Signed in. Every action is now logged under your name.",
    take:"You hold the evidence now. The handoff is in the custody log.",
    verify1:"PASS. The fingerprint still matches the original.",
    tamper:"The fingerprint changed. Every red character is different: one flipped bit changed almost all of them.",
    verify2:"FAIL. The check caught the change and logged HASH_MISMATCH.",
    edit:"Blocked. The log will not let a past record change.",
    bypass:"Caught. The hash chain flagged the rewritten record as LOG_TAMPERED."
  };
  /* Go back: reopen the step just finished (and anything after it) so it can be done again.
     Log entries stay, because the custody log is append-only, which is the point of the tool. */
  function goBack(id){
    clearContinue();
    var i=GUIDE.findIndex(function(g){return g.id===id}); if(i<0)return;
    GUIDE.slice(i).forEach(function(g){done[g.id]=false});
    if(GUIDE.slice(i).some(function(g){return g.id==="tamper"})){ choice=null; $("txt").value=ORIGINAL; recompute().then(setV2Hint) }
    renderGuide();
    var g=GUIDE[i]; jumpTo(g.sel,g.btn);
    say("Back to step "+(i+1)+". Anything already written to the custody log stays there: the log is append-only.",true);
  }
  function clearContinue(){ document.querySelectorAll(".console .continue-bar").forEach(function(b){b.remove()}) }
  function advance(prevId){
    clearContinue();
    var cur=current(), resSel=RESULT[prevId], res=resSel&&document.querySelector(resSel);
    if(!cur||!res)return;
    var n=GUIDE.indexOf(cur)+1;
    var bar=document.createElement("div"); bar.className="continue-bar"; bar.setAttribute("role","status");
    bar.innerHTML='<span class="cb-ico">'+SVG("i-check")+'</span><span class="cb-msg"></span>'+
      '<span class="cb-actions"><button type="button" class="btn line sm cb-back">'+SVG("i-back")+'Go back</button>'+
      '<button type="button" class="btn mint sm cb-go"><span></span><kbd>Enter</kbd></button></span>';
    var msg=DONE_MSG[prevId]||"Step done.";
    if(prevId==="tamper"&&choice==="accepted") msg="You accepted the file. The fingerprint still matches, character for character.";
    if(prevId==="verify2"&&!lastBad) msg="PASS. Nothing changed, so the check passes again and the log records it.";
    bar.querySelector(".cb-msg").textContent=msg;
    bar.querySelector(".cb-go span").textContent="Continue to step "+n+": "+cur.t;
    bar.querySelector(".cb-go").addEventListener("click",function(){ clearContinue(); var c=current(); if(c)jumpTo(c.sel,c.btn) });
    bar.querySelector(".cb-back").addEventListener("click",function(){ goBack(prevId) });
    var anchor=resSel===".c-print"?res.querySelector(".verdict"):null;   // keep hashes, verdict and Continue on one screen
    if(anchor)anchor.insertAdjacentElement("afterend",bar); else res.appendChild(bar);
    var ae=document.activeElement;
    if(ae&&ae.tagName==="TEXTAREA")return;            // someone typing in the evidence file keeps their cursor
    res.scrollIntoView({block:resSel===".c-print"?"start":"center",behavior:REDUCED?"auto":"smooth"});
    setTimeout(function(){ var go=bar.querySelector(".cb-go"); if(go&&go.isConnected)go.focus({preventScroll:true}) },REDUCED?0:500);
  }
  function resetGuide(){ done={}; $("glast").hidden=true; renderGuide() }
  function renderGuide(){
    var cur=null,n=0; GUIDE.forEach(function(g){ if(done[g.id])n++; else if(!cur)cur=g });
    document.querySelectorAll(".console .focus").forEach(function(el){el.classList.remove("focus")});
    var ol=$("gsteps"); ol.innerHTML="";
    GUIDE.forEach(function(g,i){
      var li=document.createElement("li"); li.className=done[g.id]?"done":(g===cur?"cur":"");
      var bt=document.createElement("button"); bt.type="button"; bt.dataset.i=i;
      bt.setAttribute("aria-label","Step "+(i+1)+": "+g.t+(done[g.id]?" (done)":g===cur?" (current)":"")+". Show me where.");
      bt.innerHTML='<span class="gs-n">'+(done[g.id]?SVG("i-check"):(i+1))+'</span>';
      var tx=document.createElement("span"); tx.className="gs-t"; tx.textContent=g.t; bt.appendChild(tx);
      var go=document.createElement("span"); go.className="gs-go"; go.innerHTML=SVG("i-arrow"); bt.appendChild(go);
      li.appendChild(bt); ol.appendChild(li);
    });
    if(cur){
      $("gcount").textContent="Part 2, step "+(GUIDE.indexOf(cur)+1)+" of "+GUIDE.length;
      $("gtitle").textContent=cur.t; $("gtext").textContent=cur.x;
      $("gshow").hidden=false; $("gagain").hidden=true;
      var el=document.querySelector(cur.sel); if(el)el.classList.add("focus");
    } else {
      $("gcount").textContent="All "+GUIDE.length+" steps done";
      $("gtitle").textContent="Mission complete";
      $("gtext").textContent="You saw every protection work: the fingerprint caught the changed file, the database blocked the edit, and the hash chain caught the bypass. Try handing the evidence to someone before taking custody, or fast-forward 3 days, to raise the other flags.";
      $("gshow").hidden=true; $("gagain").hidden=false;
    }
    $("gbar").style.width=Math.round(n/GUIDE.length*100)+"%";
    var ci=cur?GUIDE.indexOf(cur):GUIDE.length; $("gback").hidden=!(ci>0);
    var open4=ci>=3; $("txt").readOnly=!open4; ["flip","accept","undo"].forEach(function(k){$(k).disabled=!open4});
    document.querySelector(".c-file").classList.toggle("locked4",!open4);
    stepTags(cur);
    document.querySelectorAll(".console .enter-hint").forEach(function(h){h.remove()});
    if(cur&&cur.id!=="name"&&cur.id!=="tamper"){ var mb=document.querySelector(cur.btn);
      if(mb){ var hint=document.createElement("button"); hint.type="button"; hint.className="enter-hint"; hint.setAttribute("aria-label","Do this step (same as pressing Enter)");
        hint.addEventListener("click",function(){ mb.click() });
        hint.innerHTML='<kbd>Enter</kbd>'; mb.insertAdjacentElement("afterend",hint) } }
  }
  /* a "Step N" tag on every task card, matching the guide */
  function stepTags(cur){
    var bySel={};
    GUIDE.forEach(function(g,i){ (bySel[g.sel]=bySel[g.sel]||[]).push({g:g,n:i+1}) });
    Object.keys(bySel).forEach(function(sel){
      var el=document.querySelector(sel); if(!el)return;
      var tag=el.querySelector(":scope > .step-tag");
      if(!tag){ tag=document.createElement("span"); tag.className="step-tag"; el.insertBefore(tag,el.firstChild); }
      var list=bySel[sel], nums=list.map(function(x){return x.n});
      var all=list.every(function(x){return done[x.g.id]}), isCur=list.some(function(x){return x.g===cur});
      tag.className="step-tag"+(all?" done":isCur?" cur":"");
      var curN=cur?GUIDE.indexOf(cur)+1:99, later=!all&&!isCur&&nums[0]>curN;
      el.classList.toggle("later",later); el.classList.toggle("finished",all&&!isCur);
      var label=(nums.length>1?"Steps "+nums.join(" and "):"Step "+nums[0]);
      tag.innerHTML=later
        ? '<span class="st-n">'+SVG("i-lock")+'</span><span>'+label+', unlocks after step '+(nums[0]-1)+'</span>'
        : '<span class="st-n">'+(all?SVG("i-check"):nums[0])+'</span><span>'+label+(all?", done":isCur?", do this now":"")+'</span>';
      if(later) tag.classList.add("locked");
    });
  }
  function jumpTo(sel,btnSel){
    var el=document.querySelector(sel); if(!el)return;
    el.scrollIntoView({block:sel===".c-file"?"start":"center",behavior:REDUCED?"auto":"smooth"});
    el.classList.remove("peek"); void el.offsetWidth; el.classList.add("peek");
    setTimeout(function(){el.classList.remove("peek")},1800);
    var f=null;
    if(btnSel){ var b=document.querySelector(btnSel); if(b&&b.offsetParent!==null)f=b }
    if(!f) f=el.querySelector("input:not([hidden]),button:not([hidden])");
    if(f)setTimeout(function(){f.focus({preventScroll:true})},REDUCED?0:450);
  }
  function nudgeChoice(){
    var c=$("choice"); jumpTo(".c-file","#td-choice");
    c.classList.remove("nudge"); void c.offsetWidth; c.classList.add("nudge");
    say("Step 4 is a choice. Click Change the hash or Accept the hash (or Tab to one and press Enter).",true);
  }
  function showCurrent(){ var cur=current(); if(cur)jumpTo(cur.sel,cur.btn) }

  function lines(h,mark){
    var out=[],i,j,row;
    for(i=0;i<h.length;i+=32){row="";for(j=i;j<Math.min(i+32,h.length);j++)row+=(mark&&h[j]!==base[j])?"<u>"+h[j]+"</u>":h[j];out.push(row)}
    return out.join("<br>");
  }
  function changed(){var n=0;for(var i=0;i<base.length;i++)if(now[i]!==base[i])n++;return n}

  /* ---------- hash-chained log (always SHA-256, like the real tracker) ---------- */
  function recStr(e,prev){return [e.kind,e.who,e.ms,e.note,e.ok,e.chainBad?1:0,prev].join("|")}
  function seal(e,prev){e.prev=prev;return hashText("SHA-256",recStr(e,prev)).then(function(h){e.hash=h})}
  function addEntry(e){
    clock+=5*60000;e.ms=clock;
    var prev=log.length?log[log.length-1].hash:GENESIS;
    return seal(e,prev).then(function(){log.push(e)});
  }
  function checkChain(){
    var prev=GENESIS,i=0;
    function step(){
      if(i>=log.length)return Promise.resolve(-1);
      var e=log[i];
      if(e.prev!==prev)return Promise.resolve(i);
      return hashText("SHA-256",recStr(e,e.prev)).then(function(h){
        if(h!==e.hash)return i;
        prev=e.hash;i++;return step();
      });
    }
    return step();
  }

  /* ---------- state + render ---------- */
  function resetState(){
    holder="Nate Paige";clock=T0+HOUR;log=[];wasChanged=false;choice=null;setV2Hint();if(typeof clearContinue==="function")clearContinue();
    $("txt").value=ORIGINAL;$("toName").value="";
    var first={kind:"Acquired",who:"Nate Paige",ms:T0,note:"Imaged from "+device.name+" through a write blocker"};
    return seal(first,GENESIS).then(function(){log.push(first);return hashText(algo,ORIGINAL)}).then(function(h){base=h;now=h;return render()});
  }
  function flagsNow(badIdx){
    var f=[];
    if(changed()>0)f.push(["HASH_MISMATCH","File changed since it was logged"]);
    if(log.some(function(e){return e.chainBad}))f.push(["BROKEN_CHAIN","A handoff came from someone who did not hold the evidence"]);
    if(log.some(function(e,i){return i>0&&e.ms-log[i-1].ms>48*HOUR}))f.push(["TIME_GAP","More than 48 hours with no log entry"]);
    if(badIdx>=0)f.push(["LOG_TAMPERED","Log record #"+(badIdx+1)+" does not match its seal"]);
    if(!log.some(function(e){return e.kind==="Verify"}))f.push(["UNVERIFIED","Never re-verified since it was logged"]);
    return f;
  }
  var WARN_CODES={TIME_GAP:1,UNVERIFIED:1};
  function render(){
    if(!base||!now)return Promise.resolve();
    return checkChain().then(function(badIdx){
      var n=changed(),bad=n>0,pct=Math.round((base.length-n)/base.length*100);
      $("h0").innerHTML=lines(base,false);$("h1").innerHTML=lines(now,true);
      $("l0").textContent="Original "+algo+" fingerprint, logged at collection";
      $("box1").classList.toggle("bad",bad);$("verdict").classList.toggle("bad",bad);
      $("verdict").querySelector(".v-ico").innerHTML=SVG(bad?"i-x":"i-check");
      $("vtext").textContent=bad?"HASH_MISMATCH: "+n+" of "+base.length+" characters changed, so the file was altered.":"Match. The file is unchanged.";
      $("gauge").style.setProperty("--p",pct);$("gauge").classList.toggle("bad",bad);$("pct").textContent=pct+"%";
      $("holder").textContent=holder;
      $("devname").textContent=device.name;$("devlabel").textContent=device.size+" image, sample data";
      $("bardev").src="img/"+device.img+".webp";
      $("algonote").textContent=ALGO_NOTE[algo];
      var flags=flagsNow(badIdx),problem=flags.some(function(f){return f[0]==="HASH_MISMATCH"||f[0]==="BROKEN_CHAIN"||f[0]==="LOG_TAMPERED"});
      var level=problem?"bad":flags.length?"warn":"ok";
      var b=$("badge");b.textContent=problem?"Problem":flags.length?"Review":"Clean";b.className="badge "+level;
      $("statustile").className="tile status "+level;
      $("statustile").querySelector(".t-ico").innerHTML=SVG(level==="ok"?"i-ok":level==="warn"?"i-warn":"i-bad");
      $("flagcount").textContent=flags.length;
      $("entries").textContent=log.length;
      var fl=$("flagl");fl.innerHTML="";
      if(!flags.length){var li0=document.createElement("li");li0.className="none";li0.textContent="No flags.";fl.appendChild(li0)}
      flags.forEach(function(f){var li=document.createElement("li"),bb=document.createElement("b");bb.textContent=f[0];if(WARN_CODES[f[0]])bb.className="warn";li.appendChild(bb);li.appendChild(document.createTextNode(" "+f[1]));fl.appendChild(li)});
      var L=$("log");L.innerHTML="";
      log.forEach(function(e,i){
        var isBad=e.ok===false||e.chainBad||i===badIdx;
        var row=document.createElement("div");row.className="lg"+(isBad?" bad":"");row.setAttribute("role","row");
        var cn=document.createElement("span");cn.className="n";cn.textContent="#"+(i+1);
        var ct=document.createElement("span");ct.className="t";ct.textContent=fmt(e.ms).replace("T"," ").replace("Z","");
        var ce=document.createElement("span");ce.className="e";
        var k=document.createElement("b");k.textContent=e.kind+" by "+e.who;ce.appendChild(k);
        var nt=document.createElement("span");nt.textContent=e.note;ce.appendChild(nt);
        var tags=[];
        if(i===badIdx)tags.push(["LOG_TAMPERED","bad"]);
        else if(e.chainBad)tags.push(["BROKEN_CHAIN","bad"]);
        else if(e.ok===true)tags.push(["PASS","ok"]);
        else if(e.ok===false)tags.push(["FAIL","bad"]);
        else tags.push(["Logged",""]);
        var cr=document.createElement("span");cr.className="res "+tags[0][1];cr.textContent=tags[0][0];
        var cs=document.createElement("code");cs.textContent=e.hash.slice(0,12);cs.title="Seal: "+e.hash;
        [cn,ct,ce,cr,cs].forEach(function(c){c.setAttribute("role","cell");row.appendChild(c)});
        L.appendChild(row);
      });
      return badIdx;
    });
  }
  var wasChanged=false, choice=null;
  function setV2Hint(){ var h=$("v2hint"); if(!h)return;
    h.textContent = choice==="changed" ? "You changed the file in step 4, so this check should FAIL with HASH_MISMATCH."
                  : choice==="accepted" ? "You accepted the file unchanged in step 4, so this check should PASS again."
                  : "Run the same check again on whatever you chose in step 4." }
  function recompute(){return hashText(algo,$("txt").value).then(function(h){now=h;return render()}).then(function(){
    var c=changed()>0;
    if(c&&!wasChanged){ flash("bad"); var hb=$("box1"); if(hb&&!REDUCED){hb.classList.remove("hash-hit");void hb.offsetWidth;hb.classList.add("hash-hit")} }
    wasChanged=c; if(c&&curId()==="tamper"){choice="changed";setV2Hint();step("tamper")}
  })}

  /* ---------- hero: the real fingerprint resolves out of noise ---------- */
  /* ---------- hero mockup: the real fingerprint types itself out, then the check runs ---------- */
  function typeHash(el,target,dur){
    return new Promise(function(done){
      if(!el){done();return}
      if(REDUCED){el.textContent=target;done();return}
      var HEX="0123456789abcdef",start=performance.now();
      (function frame(t){
        var k=Math.min(1,(t-start)/dur),fixed=Math.floor(k*target.length),s=target.slice(0,fixed);
        for(var i=fixed;i<target.length;i++)s+=HEX[(Math.random()*16)|0];
        el.textContent=s;
        if(k<1)requestAnimationFrame(frame);else done();
      })(start);
    });
  }
  function heroMock(){
    var dev=DEVICES[0], g=document.getElementById("hero-gauge"); if(!g)return;
    var pause=function(ms){return new Promise(function(r){setTimeout(r,REDUCED?0:ms)})};
    var log=document.getElementById("hero-log"), verdict=document.getElementById("hero-verdict"), pct=document.getElementById("hero-pct");
    var rows=[["Acquired","Nate Paige","Imaged through a write blocker","Logged"],
              ["Transfer","Nate Paige to Dana Ruiz","Moved to evidence locker","Logged"],
              ["Verify","Dana Ruiz","Hash matches original","PASS"]];
    var seals=[],prev=GENESIS;
    hashText("SHA-256",dev.text).then(function(fp){
      // real seals: each one hashes its entry together with the seal before it
      var chain=Promise.resolve();
      rows.forEach(function(r,i){ chain=chain.then(function(){ return hashText("SHA-256",[r[0],r[1],r[2],r[3],prev].join("|")).then(function(h){seals[i]=h;prev=h}) }) });
      return chain.then(function(){return fp});
    }).then(function(fp){
      return typeHash(document.getElementById("hero-hash"),fp,1400)
        .then(function(){return pause(250)})
        .then(function(){return typeHash(document.getElementById("hero-hash2"),fp,1100)})
        .then(function(){ g.style.setProperty("--p",100); var n=0,t0=performance.now();
          (function count(t){ n=Math.min(100,Math.round((t-t0)/7)); pct.textContent=(REDUCED?100:n)+"%"; if(n<100&&!REDUCED)requestAnimationFrame(count) })(t0);
          return pause(750) })
        .then(function(){ verdict.classList.add("on"); return pause(350) })
        .then(function(){
          var p=Promise.resolve();
          rows.forEach(function(r,i){ p=p.then(function(){
            var li=document.createElement("li");
            li.innerHTML='<span class="ml-n">#'+(i+1)+'</span><span class="ml-e"><b></b><small></small></span><span class="res '+(r[3]==="PASS"?"ok":"")+'"></span><code></code>';
            li.querySelector("b").textContent=r[0]+(r[0]==="Transfer"?": ":" by ")+r[1];
            li.querySelector("small").textContent=r[2];
            li.querySelector(".res").textContent=r[3];
            li.querySelector("code").textContent=seals[i].slice(0,8);
            log.appendChild(li); return pause(260) }) });
          return p;
        });
    });
  }

  /* ---------- actions ---------- */
  function run(fn){ if(busy)return; busy=true; Promise.resolve().then(fn).then(function(){busy=false},function(e){busy=false;console.error(e);say("Something went wrong. Try Reset demo.")}) }

  function onTake(){
    if(needName())return;var m=me();
    if(same(m,holder)){say("You already hold the evidence, "+m+".");return}
    return addEntry({kind:"Transfer",who:holder+" to "+m,note:"Custody taken"}).then(function(){holder=m;step("take");say("Recorded. "+m+" now holds the evidence.",true);return render()});
  }
  function onXfer(){
    if(needName())return;var m=me(),to=$("toName").value.trim().slice(0,30);
    if(!to){say("Type who you are handing the evidence to.");return}
    if(same(to,holder)){say(to+" already holds the evidence.");return}
    var legit=same(m,holder),from=holder;
    return addEntry({kind:"Transfer",who:from+" to "+to,note:"Handed over by "+m,chainBad:!legit}).then(function(){
      holder=to;$("toName").value="";
      if(legit)say("Recorded. "+to+" now holds the evidence.",true);
      else {flash("bad");say("BROKEN_CHAIN: "+from+" holds the evidence, not "+m+". The handoff was logged, but flagged.")}
      return render();
    });
  }
  var lastBad=false;
  function onVerify(){
    if(needName())return;var n=changed(),bad=n>0;
    return addEntry({kind:"Verify",who:me(),ok:!bad,note:bad?"HASH_MISMATCH: hash does not match the original":"Hash matches original"}).then(function(){
      lastBad=bad;
      var id=curId();
      flash(bad?"bad":"ok");
      if(id==="verify1"||id==="verify2")step(id);
      if(bad)say("HASH_MISMATCH: the file changed ("+n+" of "+base.length+" characters). The failed check is now in the log.");
      else say("PASS. The file matches the original fingerprint."+(id==="tamper"?" Now make your step 4 choice.":""),true);
      return render();
    });
  }
  function onBypass(){
    if(needName())return;
    var target=-1,i;
    for(i=log.length-1;i>=0;i--)if(log[i].ok===false){target=i;break}
    var msg;
    if(target>=0){log[target].ok=true;log[target].note="Hash matches original";msg="You removed the database protection and rewrote record #"+(target+1)+" from FAIL to PASS."}
    else{target=0;log[0].who=me();msg="You removed the database protection and rewrote record #1 to say "+me()+" collected the evidence."}
    return render().then(function(idx){
      if(idx>=0){flash("bad");step("bypass");say(msg+" The hash chain caught it: LOG_TAMPERED on record #"+(idx+1)+".")}
    });
  }
  function onAlgo(){
    algo=$("algo").value;
    return resetState().then(function(){say("Hash type set to "+algo+". The demo restarted, because the original fingerprint has to be recalculated.",true)});
  }

  /* ---------- printable report ---------- */
  function onReport(){
    step("report");
    return checkChain().then(function(badIdx){
      var n=changed(),flags=flagsNow(badIdx),gen=new Date().toISOString().slice(0,19)+"Z";
      var rows=log.map(function(e,i){return "<tr><td>"+(i+1)+"</td><td>"+fmt(e.ms)+"</td><td>"+esc(e.kind)+"</td><td>"+esc(e.who)+"</td><td>"+(i===badIdx?"<b class=r>PASS (record altered, seal broken)</b>":e.ok===undefined?"-":e.ok?"PASS":"<b class=r>FAIL</b>")+"</td><td>"+esc(e.note)+(e.chainBad?" <b class=r>(BROKEN_CHAIN)</b>":"")+(i===badIdx?" <b class=r>(LOG_TAMPERED)</b>":"")+"</td></tr>"}).join("");
      var fl=flags.length?flags.map(function(f){return "<li><b class=r>"+f[0]+"</b> "+esc(f[1])+"</li>"}).join(""):"<li>None.</li>";
      var html='<!DOCTYPE html><html><head><meta charset="utf-8"><title>Chain of Custody Report (simulation)</title><style>body{font-family:Arial,sans-serif;color:#13201a;max-width:7.2in;margin:24px auto;padding:0 16px;font-size:13px;line-height:1.45}h1{margin:0;font-size:22px}h2{font-size:15px;margin:16px 0 4px}.sub{color:#4b5a52}.r{color:#b4231a}.ok{color:#19580c}code{font-family:Courier,monospace;font-size:11px;word-break:break-all}u{text-decoration:none;color:#b4231a;font-weight:bold}.tw{overflow-x:auto}table{border-collapse:collapse;width:100%;min-width:600px}td,th{border-bottom:1px solid #cfd8d0;padding:4px 8px;text-align:left;vertical-align:top}th,td:nth-child(1),td:nth-child(2),td:nth-child(3),td:nth-child(5){white-space:nowrap}td:nth-child(4),td:nth-child(6){word-break:break-word}th{background:#dcebd6}.sig{display:flex;gap:30px;margin-top:40px}.sig div{flex:1;border-top:1px solid #13201a;padding-top:3px;font-size:11px;color:#4b5a52}button{margin:12px 0;padding:8px 14px}@media print{button{display:none}}</style></head><body><button onclick="window.print()">Print or save as PDF</button><h1>Chain of Custody Report</h1><div class="sub">Generated '+gen+' by the #hashmenow Evidence Integrity Tracker browser simulation. Sample data only.</div><h2>Item</h2><div>Source device: '+esc(device.name)+' ('+device.size+', sample). Evidence item: &quot;'+esc(ORIGINAL)+'&quot; (sample text). Current holder: '+esc(holder)+'.</div><h2>Integrity result ('+algo+')</h2><div class="'+(n>0?"r":"ok")+'"><b>'+(n>0?"HASH MISMATCH: the file has changed since it was logged.":"No change detected: the file matches the fingerprint taken at collection.")+'</b></div><div class="sub">Original</div><code>'+base+'</code><div class="sub">When this report was generated'+(n>0?' (changed characters in red)':'')+'</div><code>'+now.split("").map(function(c,k){return c!==base[k]?"<u>"+c+"</u>":c}).join("")+'</code><h2>Flags raised</h2><ul>'+fl+'</ul><h2>Custody log integrity</h2><div>'+(badIdx<0?"The hash chain over the custody log is intact.":'<b class="r">Record #'+(badIdx+1)+" does not match its seal. The log may have been altered.</b>")+'</div><h2>Custody history</h2><div class="tw"><table><tr><th>#</th><th>Date and time (UTC)</th><th>Event</th><th>Who</th><th>Result</th><th>Note</th></tr>'+rows+'</table></div><div class="sig"><div>Examiner</div><div>Date</div><div>Supervisor</div><div>Date</div></div><p class="sub">This is a classroom simulation. It supports chain of custody concepts and is not a legal record. Method: hashing with a hash-chained, append-only custody log, informed by NIST SP 800-86 and ISO/IEC 27037.</p></body></html>';
      var url=URL.createObjectURL(new Blob([html],{type:"text/html"}));
      var w=window.open(url,"_blank");
      if(!w){var a=document.createElement("a");a.href=url;a.download="custody-report-simulation.html";document.body.appendChild(a);a.click();a.remove();say("Pop-ups are blocked, so the report was downloaded instead. Open it, then print or save as PDF.",true)}
    });
  }

  /* ---------- hero video: pause control, and paused for reduced motion ---------- */
  var vid=document.getElementById("hero-video"),vt=document.getElementById("vid-toggle");
  if(vid&&vt){
    var PAUSE='<svg class="ico" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>',PLAY='<svg class="ico" aria-hidden="true"><path d="M7 5l12 7-12 7z"/></svg>';
    var sync=function(){var p=vid.paused;vt.innerHTML=p?PLAY:PAUSE;vt.setAttribute("aria-label",p?"Play animation":"Pause animation")};
    if(REDUCED){vid.removeAttribute("autoplay");vid.pause();vid.currentTime=4.5}
    vt.addEventListener("click",function(){if(vid.paused)playVid();else vid.pause()});
    vid.addEventListener("play",sync);vid.addEventListener("pause",sync);sync();
    function playVid(){ var p=vid.play(); if(p&&p.catch)p.catch(function(){}) }
    var CUT=4.85; vid.removeAttribute("loop");
    var watch=function(){ if(vid.currentTime>=CUT){vid.currentTime=0;if(!REDUCED)playVid()} };
    if("requestVideoFrameCallback" in vid){ var tick=function(){watch();vid.requestVideoFrameCallback(tick)}; vid.requestVideoFrameCallback(tick) }
    else vid.addEventListener("timeupdate",watch);
    vid.addEventListener("ended",function(){vid.currentTime=0;playVid()});
  }

  /* ---------- wire up ---------- */
  if(!window.crypto||!crypto.subtle){document.querySelector(".console").innerHTML="<p class='hint'>Your browser blocked the hashing demo. Open this page over https.</p>";return}
  $("flip").addEventListener("click",function(){run(function(){choice="changed";setV2Hint();var v=$("txt").value;if(!v)return;$("txt").value=String.fromCharCode(v.charCodeAt(0)^1)+v.slice(1);return recompute()})});
  $("undo").addEventListener("click",function(){run(function(){$("txt").value=ORIGINAL;return recompute()})});
  $("accept").addEventListener("click",function(){run(function(){
    $("txt").value=ORIGINAL;
    return recompute().then(function(){ choice="accepted"; setV2Hint(); flash("ok");
      say("Accepted. The file is unchanged, so its fingerprint still matches.",true); if(curId()==="tamper")step("tamper") });
  })});
  $("txt").addEventListener("input",function(){recompute()});
  $("take").addEventListener("click",function(){run(onTake)});
  $("xfer").addEventListener("click",function(){run(onXfer)});
  $("verify").addEventListener("click",function(){run(onVerify)});
  $("verify2").addEventListener("click",function(){run(onVerify)});
  $("ff").addEventListener("click",function(){clock+=72*HOUR;say("Three days pass. The next log entry will show a gap over 48 hours (TIME_GAP).",true)});
  $("edit").addEventListener("click",function(){if(needName())return;step("edit");say("Blocked by the database: "+me()+", you cannot change a past record. The custody log is append-only.")});
  $("bypass").addEventListener("click",function(){run(onBypass)});
  $("algo").addEventListener("change",function(){run(onAlgo)});
  $("report").addEventListener("click",function(){run(onReport)});
  $("reset").addEventListener("click",function(){backToPick()});
  $("gagain").addEventListener("click",function(){backToPick()});
  $("gshow").addEventListener("click",showCurrent);
  $("gback").addEventListener("click",function(){ var c=current(), ci=c?GUIDE.indexOf(c):GUIDE.length; if(ci>0)goBack(GUIDE[ci-1].id) });
  [["h0",function(){return base}],["h1",function(){return now}]].forEach(function(pair){
    var box=$(pair[0]).parentNode, b=document.createElement("button");
    b.type="button"; b.className="copy-hash"; b.setAttribute("aria-label","Copy this fingerprint"); b.innerHTML=SVG("i-copy")+"<span>Copy</span>";
    b.addEventListener("click",function(){
      var v=pair[1](); if(!v)return;
      (navigator.clipboard?navigator.clipboard.writeText(v):Promise.reject()).then(function(){ b.querySelector("span").textContent="Copied"; setTimeout(function(){b.querySelector("span").textContent="Copy"},1400) },
        function(){ say("Copy isn't available here. Select the fingerprint and copy it by hand.") });
    });
    box.appendChild(b);
  });
  document.addEventListener("keydown",function(e){
    if(e.key!=="Enter"||$("tool").hidden||e.defaultPrevented)return;
    var t=e.target, tag=t&&t.tagName;
    if(tag==="INPUT"||tag==="TEXTAREA"||tag==="SELECT"||tag==="BUTTON"||tag==="A"||(t&&t.isContentEditable))return;
    e.preventDefault();
    var go=document.querySelector(".console .continue-bar .cb-go"); if(go){go.click();return}
    if(curId()==="tamper"){ nudgeChoice(); return }
    showCurrent();
  });
  $("whoform").addEventListener("submit",function(e){e.preventDefault();confirmName()});
  $("whoedit").addEventListener("click",function(){showWho();$("who").select()});
  $("who").addEventListener("input",function(){ if(signedIn&&me()!==$("whoname").textContent){signedIn=false} });
  $("toName").addEventListener("keydown",function(e){ if(e.key==="Enter"){e.preventDefault();run(onXfer)} });
  $("gsteps").addEventListener("click",function(e){ var b=e.target.closest("button[data-i]"); if(b)jumpTo(GUIDE[+b.dataset.i].sel) });

  /* ---------- part 1: pick a device, then acquire it ---------- */
  var fast=REDUCED;
  function wait(ms){return new Promise(function(r){setTimeout(r,fast?0:ms)})}
  function part(n){$("p1").className=n===1?"on":"done";$("p2").className=n===2?"on":"";}
  function follow(el,block){ if(!el)return; var r=el.getBoundingClientRect(), top=88;
    if(r.top<top||r.bottom>innerHeight-16) el.scrollIntoView({block:block||"center",behavior:fast?"auto":"smooth"}) }
  function okLine(el,msg){el.innerHTML=SVG("i-check");var s=document.createElement("span");s.textContent=msg;el.appendChild(s);el.classList.add("ok")}
  function chooseDevice(id){
    device=DEVICES.filter(function(d){return d.id===id})[0];ORIGINAL=device.text;
    var tok=++acqToken;
    DEVICES.forEach(function(d){var b=$("dev-"+d.id);b.classList.toggle("sel",d.id===id);b.setAttribute("aria-pressed",d.id===id)});
    $("acq").hidden=false;$("start").hidden=true;$("a0").innerHTML="";$("a1").innerHTML="";$("av").innerHTML="";$("av").className="verdict hide";
    $("acqt").textContent="Acquire the "+device.lname;
    $("rigdev").src="img/"+device.img+".webp";
    ["s1","s2"].forEach(function(k){$(k).className="hint";$(k).textContent="Waiting..."});
    $("s1").textContent="Connecting...";$("bar").style.width="0";$("acq").style.setProperty("--copy","0%");
    ["st1","st2","s3box"].forEach(function(k){$(k).className=""});$("wb").classList.remove("on");$("acq").classList.remove("copying","done");
    $("a0l").textContent="Fingerprint of the original device ("+algo+")";$("a1l").textContent="Fingerprint of the image ("+algo+")";
    $("acq").scrollIntoView&&$("acq").scrollIntoView({block:"nearest",behavior:fast?"auto":"smooth"});
    (async function(){
      $("st1").className="active";
      await wait(700);if(tok!==acqToken)return;
      okLine($("s1"),"Write blocker on. Nothing can be written to the "+device.lname+".");
      $("wb").classList.add("on");$("st1").className="done";$("st2").className="active";$("acq").classList.add("copying");
      for(var p=5;p<=100;p+=5){
        await wait(90);if(tok!==acqToken)return;
        $("bar").style.width=p+"%";$("s2").textContent="Copying "+p+"% of "+device.size;$("acq").style.setProperty("--copy",p+"%");
      }
      okLine($("s2"),"Image created ("+device.size+").");
      $("st2").className="done";$("s3box").className="active";$("acq").classList.remove("copying");
      follow($("s3box"),"center");                          // follow the work down to the hashing step
      var h0=await hashText(algo,device.text),h1=await hashText(algo,device.text);if(tok!==acqToken)return;
      $("a0").innerHTML=lines(h0,false);await wait(400);if(tok!==acqToken)return;
      $("a1").innerHTML=lines(h1,false);
      var ok=h0===h1,v=$("av");
      v.className="verdict"+(ok?"":" bad");
      v.innerHTML='<span class="v-ico" aria-hidden="true">'+SVG(ok?"i-check":"i-x")+'</span><span>'+(ok?"Match. The image is an exact copy, so the original can go back in the locker.":"Mismatch. The copy is not exact.")+"</span>";
      $("s3box").className="done";$("acq").classList.add("done");
      $("start").hidden=!ok;
      if(!ok)return;
      // finished: show the match, then move on to Part 2 by itself (the button still works to go sooner)
      var note=document.createElement("span"); note.className="av-next"; note.textContent=" Moving on to Part 2...";
      v.lastElementChild.appendChild(note);
      var sb=$("start").getBoundingClientRect();           // bring the match and the Start button into view, with room below
      if(sb.bottom>innerHeight-40) scrollBy({top:sb.bottom-innerHeight+64,behavior:fast?"auto":"smooth"});
      await wait(2200); if(tok!==acqToken||!$("tool").hidden||$("acq").hidden)return;
      $("start").click();
    })();
  }
  DEVICES.forEach(function(d){$("dev-"+d.id).setAttribute("aria-pressed","false");$("dev-"+d.id).addEventListener("click",function(){chooseDevice(d.id)})});
  $("start").addEventListener("click",function(){run(function(){
    $("pick").hidden=true;$("acq").hidden=true;$("tool").hidden=false;$("toast").hidden=true;part(2);
    resetGuide(); if(signedIn)step("name");
    document.querySelector(".console").scrollIntoView({block:"start",behavior:REDUCED?"auto":"smooth"});
    return resetState().then(function(){say("Custody log started for the "+device.lname+". Now try to get away with something.",true)});
  })});
  $("back").addEventListener("click",function(){acqToken++;$("acq").hidden=true;DEVICES.forEach(function(d){$("dev-"+d.id).classList.remove("sel");$("dev-"+d.id).setAttribute("aria-pressed","false")})});
  function backToPick(){
    acqToken++;busy=false;$("tool").hidden=true;$("acq").hidden=true;$("pick").hidden=false;$("toast").hidden=true;part(1);
    DEVICES.forEach(function(d){$("dev-"+d.id).classList.remove("sel");$("dev-"+d.id).setAttribute("aria-pressed","false")});
    $("toName").value="";
    document.querySelector(".console").scrollIntoView({block:"start",behavior:REDUCED?"auto":"smooth"});
  }
  $("change").addEventListener("click",backToPick);

  /* hero card: the real SHA-256 of the default sample evidence */
  heroMock();
  (function(){
    var nums=document.querySelectorAll("[data-count]"); if(!nums.length)return;
    if(REDUCED||!("IntersectionObserver" in window)){nums.forEach(function(n){n.textContent=n.dataset.count});return}
    var io=new IntersectionObserver(function(es){ es.forEach(function(e){ if(!e.isIntersecting)return; io.unobserve(e.target);
      var el=e.target,end=+el.dataset.count,t0=performance.now();
      (function tick(t){ var k=Math.min(1,(t-t0)/1200); el.textContent=Math.round(end*(1-Math.pow(1-k,3))); if(k<1)requestAnimationFrame(tick) })(t0);
    }) },{threshold:.4});
    nums.forEach(function(n){ n.textContent="0"; io.observe(n) });
  })();
})();

// What a shared page does when its buttons are pressed. Plain JavaScript, sent as it stands.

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

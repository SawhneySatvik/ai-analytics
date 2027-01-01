// What the front page looks like, in whatever look it wears. Its finished state is what
// stands here: nothing waits to be brought in by a script, so nothing is missing without one.

import { PICTURE_STYLE } from "../share/picture";

/** Where the handoff is long enough to hold still while it happens. */
const HOLDS = "@media (min-width:1200px) and (min-height:740px) and (prefers-reduced-motion:no-preference)";

export const LANDING_STYLE = `${PICTURE_STYLE}
html{scroll-padding-top:0}
html.js .no-js{display:none}
main h1{--h:clamp(24px,8.4vw,92px)}
main h1>span,main h2>span{white-space:nowrap}
.lead{font-size:clamp(18px,1.45vw,21px);line-height:1.5;max-width:36em}
.do{display:flex;flex-wrap:wrap;align-items:center;gap:12px 14px}
.away{display:none}
@media (hover:none) and (pointer:coarse){.here{display:none}.away{display:inline}}
.text{min-height:44px;padding:0;border:0;background:none;font-weight:600;text-decoration:underline;text-underline-offset:.18em;text-decoration-thickness:1.5px}
q{quotes:"“" "”"}
kbd{display:inline-flex;align-items:center;justify-content:center;min-width:30px;min-height:30px;padding:0 8px;border:1.5px solid var(--fg);border-radius:min(var(--corner),8px);font:600 15px/1 var(--text)}

/* 1 to 3: one city, and what is said about it */
.world{position:relative;margin-top:-72px;border-bottom:1.5px solid var(--fg)}
.sky{position:absolute;inset:0}
.sky canvas{position:sticky;top:0;width:100%;height:100vh;height:100svh}
.own{position:absolute;inset:0;width:100%;height:100%}
.own{display:none}
.sky img{width:100%;height:auto}
.beat{position:relative;min-height:100vh;min-height:100svh}
.beat .say{position:relative;z-index:1}
.beat .say:focus-within{opacity:1!important}
.beat .do .button:not(.main),.set span{background:var(--bg)}
.first .say{padding-top:calc(72px + clamp(8px,3.4vh,44px))}
.first .lead{margin:clamp(14px,2.2vh,24px) 0 clamp(16px,2.6vh,28px)}
.first .what{margin-top:12px}
@media (max-width:820px) and (max-height:740px){.roomy{display:none}}
.pick{position:relative;display:inline-block;white-space:nowrap}
.pick>[aria-hidden]{text-decoration:underline;text-decoration-color:var(--spot);text-decoration-thickness:.055em;text-underline-offset:.13em}
.pick select{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;font-size:18px;appearance:none}
.pick:focus-within{outline:3px solid var(--accent);outline-offset:4px;border-radius:min(var(--corner),6px)}
html.js .pick::after{content:"";display:inline-block;width:max(.17em,9px);height:max(.17em,9px);margin-left:.14em;border:solid var(--spot);border-width:0 max(.05em,2.5px) max(.05em,2.5px) 0;rotate:45deg;translate:0 -.3em;transition:translate 160ms var(--out)}
@media (hover:hover){.pick:hover::after{translate:0 -.22em}}
.yours .say{padding-top:clamp(28px,9vh,104px);display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(10px,2vh,20px) clamp(28px,5vw,80px);align-items:start}
.yours h2{grid-row:1/3}
.yours .do{grid-column:1;grid-row:3}
.yours .do p{flex:1 1 9em;max-width:26em}
.facts>*+*{margin-top:6px}
.walk{display:grid;grid-template-columns:1fr;gap:2px}
.walk label{font-weight:600}
.walk output{min-height:1.55em;font-variant-numeric:tabular-nums}
input[type=range]{appearance:none;width:100%;height:44px;margin:0;background:none}
input[type=range]::-webkit-slider-runnable-track{height:4px;background:var(--fg);border-radius:2px}
input[type=range]::-moz-range-track{height:4px;background:var(--fg);border-radius:2px}
input[type=range]::-webkit-slider-thumb{appearance:none;width:26px;height:26px;margin-top:-11px;border:3px solid var(--bg);border-radius:max(3px,var(--corner));background:var(--spot);box-shadow:0 0 0 1.5px var(--fg)}
input[type=range]::-moz-range-thumb{width:20px;height:20px;border:3px solid var(--bg);border-radius:max(3px,var(--corner));background:var(--spot);box-shadow:0 0 0 1.5px var(--fg)}
.set{display:flex;flex-wrap:wrap;gap:8px;margin:0;padding:0;border:0}
.set label{position:relative;display:inline-flex}
.set input{position:absolute;inset:0;opacity:0;margin:0}
.set span{display:inline-flex;align-items:center;min-height:44px;padding:0 15px;border:1.5px solid var(--fg);border-radius:var(--corner);font-size:16px;font-weight:600}
.set i{font-style:normal}
.set input:checked+span{background:var(--fg);color:var(--bg)}
.set input:focus-visible+span{outline:3px solid var(--accent);outline-offset:3px}
.reading{grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:center;gap:10px 18px}
/* There is nothing to see all of, or to forget, until it has been read. */
.yours:has(.reading:not([hidden])) .do{visibility:hidden}
.aside:empty{display:none}
.aside{grid-column:1/-1;font-size:17px}
.reading progress{appearance:none;flex:1 1 180px;max-width:360px;height:10px;border:1.5px solid var(--fg);border-radius:var(--corner);background:none;overflow:hidden}
.reading progress::-webkit-progress-bar{background:none}
.reading progress::-webkit-progress-value{background:var(--spot)}
.reading progress::-moz-progress-bar{background:var(--spot)}
.asked{min-height:calc(150vh + var(--lift,0px));min-height:calc(150svh + var(--lift,0px))}
.hold{position:relative}
.asked .hold{position:sticky;top:calc(0px - var(--lift,0px));height:calc(100vh + var(--lift,0px));height:calc(100svh + var(--lift,0px));min-height:560px;overflow:clip}
.asked .say{padding-top:clamp(28px,9vh,104px)}
.asked h2{--h:clamp(32px,4.3vw,64px)}
.typed{width:min(100%,560px);min-height:58px;margin-top:clamp(14px,2.6vh,28px);padding:12px 16px;border:2px solid var(--fg);border-radius:var(--corner);background:var(--panel);font-size:clamp(18px,1.6vw,22px);font-weight:600;line-height:30px;white-space:nowrap;overflow:hidden}
.typed.on::after{content:"";display:inline-block;width:2px;height:1.1em;margin-left:2px;vertical-align:-.18em;background:var(--accent)}
.questions{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 10px;max-width:640px}
.questions button{min-height:44px;padding:6px 14px;border:1.5px solid var(--fg);border-radius:var(--corner);background:var(--bg);font-size:16px;font-weight:600;text-align:left;line-height:1.3;transition:transform 160ms var(--out)}
.questions button:active{transform:scale(.97)}
.questions button[aria-pressed=true]{background:var(--fg);color:var(--bg)}
.said{position:relative;z-index:2;width:min(430px,calc(100vw - 32px));margin:20px auto;padding:20px 22px;border-radius:min(var(--corner),14px);background:var(--fg);color:var(--bg)}
html.js .asked .said{position:absolute;left:0;top:0;margin:0;visibility:hidden}
html.js .asked .said.open{visibility:visible}
.said::after{content:"";position:absolute;left:var(--stem,50%);top:100%;width:2px;height:var(--drop,0);margin-left:-1px;background:var(--fg)}
.asked .say .soft{width:fit-content;margin-left:-8px;padding:0 8px;border-radius:min(var(--corner),6px);background:var(--bg)}
.also span{position:absolute;left:0;top:0;padding:2px 7px;border-radius:min(var(--corner),6px);background:var(--bg);font-size:15px;font-weight:600;line-height:1.4;white-space:nowrap}
.also:not(:has(+.open)),.also [hidden]{display:none}
.said figcaption{font-size:16px;opacity:.86}
.said .of{margin-top:8px;font-size:16px;opacity:.86}
.said blockquote{margin:8px 0 12px;font-size:20px;font-weight:600;line-height:1.4;letter-spacing:-.01em}
.said .source code{font-size:15px}
.said button{min-height:44px;margin-top:10px;padding:0 14px;border:1.5px solid var(--bg);border-radius:var(--corner);background:none;color:var(--bg);font-weight:600;font-size:16px}
.said :focus-visible,.said:focus-visible{outline-color:var(--bg);outline-offset:-5px}
@media (max-width:820px){
main h2{--h:clamp(24px,9.1vw,46px)}
.yours .say{grid-template-columns:minmax(0,1fr);padding-top:36px}
.yours h2,.yours .do{grid-row:auto}
.yours h2,.asked h2{--h:clamp(24px,8vw,46px)}
.set i{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.yours .lead,.asked .soft{font-size:17px}
.asked .say{padding-top:28px}
/* The longest question stays on one line, whole, on the narrowest phone. */
.typed{padding-inline:12px;font-size:clamp(14px,4.1vw,18px)}
/* The question being asked is in the box above, which shows its focus too. */
.asked .questions button{padding-inline:12px}
.asked .questions [aria-pressed=true]{position:absolute;min-height:0;width:1px;height:1px;padding:0;overflow:hidden;clip-path:inset(50%)}
.asked .say:has([aria-pressed=true]:focus-visible) .typed{outline:3px solid var(--accent);outline-offset:3px}
.said{padding:14px 16px}.said blockquote{font-size:18px;margin:4px 0 8px}
}
/* A short phone: the building has to be seen under its answer. */
@media (max-width:820px) and (max-height:740px){
.asked .say{padding-top:14px}
.asked h2{--h:clamp(22px,7vw,40px)}
.typed{min-height:48px;margin-top:10px;padding-block:7px}
.asked .questions{margin-block:8px 6px;gap:6px}
.said .source{display:inline}
}
/* Where there is no room for the words above the city, they pass over it on a sheet of their own. */
@media (max-width:820px),(max-height:640px){
.yours{min-height:0;padding-bottom:54vh;padding-bottom:54svh}
.yours .say,.asked .say{padding-bottom:14px;background:var(--bg);box-shadow:0 0 0 100vmax var(--bg);clip-path:inset(0 -100vmax)}
}
@media (max-height:620px){
.first{min-height:0;padding-bottom:54vh;padding-bottom:54svh}
.first .say{padding-bottom:18px;background:var(--bg);box-shadow:0 0 0 100vmax var(--bg);clip-path:inset(0 -100vmax)}
}
@media (min-width:821px) and (max-width:1180px){.asked .say>:not(h2){max-width:46vw}.said{max-width:calc(54vw - 60px)}}
@media (prefers-reduced-motion:reduce){
.sky canvas{position:relative}
html.js .own{display:block}.first .own{display:none}
.asked,.asked .hold{min-height:0;position:relative}
.asked .hold{height:100vh;height:100svh;min-height:760px}
}
html:not(.js) .world{display:flex;flex-direction:column}
html:not(.js) .sky{position:static;order:1}
html:not(.js) .first~.beat{order:2}
html:not(.js) main canvas{display:none}
html:not(.js) .wire{height:auto}
html:not(.js) .window{position:static;margin-inline:auto calc(max(0px,(100vw - 1320px)/2) + var(--edge))}
@media (max-width:820px){html:not(.js) .window{margin-inline:20px auto}}
html:not(.js) .end{min-height:0}
html:not(.js) .beat{min-height:0;padding-bottom:64px}
html:not(.js) .asked .hold{position:static;height:auto}

.asking{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:20px clamp(28px,5vw,80px);align-items:start;padding-block:clamp(44px,8vh,84px)}
.asking .cmd{justify-self:start}
.asking p+p{margin-top:14px}
.asking p{max-width:62ch}

/* 4: one line, then one page, from one agent to the other */
.pass{position:relative;background:var(--fg);color:var(--bg)}
.pass :focus-visible{outline-color:var(--bg)}
.pass .hold{padding-block:clamp(56px,9vh,96px)}
.pass .head{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:14px clamp(28px,5vw,80px);align-items:end}
.slips{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(16px,2.6vw,36px);list-style:none}
.slips li{padding:20px 22px;border-radius:min(var(--corner),12px);background:var(--panel);color:var(--fg)}
.slips q{display:block;font-size:clamp(18px,1.9vw,27px);font-weight:600;line-height:1.35}
.slips code{display:block;margin-top:10px;font-size:14px;color:var(--muted)}
.stage{margin-top:clamp(28px,5vh,52px)}
.kept{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 24px;margin-top:22px;padding:13px 20px;border:2px solid var(--bg);border-radius:min(var(--corner),12px)}
.kept b{font-size:clamp(19px,1.8vw,25px);letter-spacing:-.015em}
.kept span{font-size:16px}
.carry{position:relative;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.5fr) minmax(0,1fr);gap:clamp(18px,2.6vw,36px);align-items:start;margin-top:36px}
.win{padding:18px 20px;border:1.5px solid color-mix(in srgb,var(--bg) 55%,var(--fg));border-radius:min(var(--corner),14px);font-size:17px;line-height:1.5}
.win h3{font-size:18px}
.win p{margin-top:12px}
.pass .soft{color:inherit;opacity:.9;font-size:16px}
.you{padding-left:14px;border-left:3px solid var(--spot);font-weight:600}
.pass .you{border-color:var(--bg)}
.got{display:inline-block;padding:3px 12px;border-radius:min(var(--corner),8px);background:var(--panel);color:var(--fg);font-size:16px;font-weight:600}
.sheet{margin:0;padding:18px 24px 20px;border-radius:min(var(--corner),10px);background:var(--panel);color:var(--fg);font-size:16px;line-height:1.45}
.sheet div{display:grid;grid-template-columns:6.2em minmax(0,1fr);gap:12px;padding:8px 0}
.sheet dt{color:var(--muted)}
.sheet code{font-size:15px}
.sheet .top-line{padding-bottom:10px;border-bottom:1.5px solid var(--fg)}
.sheet .top-line dt{color:var(--fg);font-weight:640}
.sheet .left dd{font-weight:640}
.bar{display:inline-block;padding:0 8px;background:var(--fg);color:var(--panel);font:500 14px/1.6 var(--mono)}
.carrier{display:none}
.carrier svg{position:relative;width:44px;color:var(--spot)}
[data-theme=tune] .carrier svg{color:var(--bg)}
.carrier i{display:block;width:30px;height:38px;margin:0 auto -3px;background:repeating-linear-gradient(var(--fg) 0 2px,transparent 2px 7px) 50% 8px/18px 22px no-repeat,var(--panel);border-radius:2px}
${HOLDS}{
html.moves .pass{height:320vh;height:320svh}
html.moves .pass .hold{position:sticky;top:0;height:100vh;height:100svh;display:flex;flex-direction:column;padding-block:clamp(28px,5vh,56px) 84px;overflow:clip}
html.moves .stage{position:relative;flex:1;width:100%;margin-top:clamp(20px,3.4vh,40px)}
html.moves .again,html.moves .carry{position:absolute;inset:0 clamp(20px,4vw,48px) 0}
html.moves .carry{margin:0;height:max-content}
html.moves .slips{align-items:start;padding-top:5vh}
html.moves .slips li:nth-child(2){margin-top:12vh}
html.moves .slips li:nth-child(3){margin-top:24vh}
html.moves .kept{position:absolute;left:0;right:0;bottom:0;margin:0}
html.moves .carrier{display:block;position:absolute;left:0;top:0;width:44px;visibility:hidden}
html.moves .pass h2{--h:clamp(38px,min(5vw,7.4vh),74px)}
}
@media (max-height:820px){html.moves .sheet{padding-block:14px 12px}html.moves .sheet div{padding-block:6px}}
.versus{padding-block:clamp(56px,9vh,104px) 0}
.versus h3{font:var(--head-weight) calc(clamp(28px,3.4vw,48px)*var(--head-size))/1.1 var(--head);letter-spacing:var(--head-track)}
.versus h4{margin:0;font-size:18px}
.two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:28px clamp(28px,5vw,80px);margin:24px 0 18px}
.two h4{padding-bottom:10px;border-bottom:1.5px solid}
.two p{margin-top:14px;max-width:56ch}
.with,.without{padding:22px 24px 26px;border:1.5px solid var(--line);border-radius:min(var(--corner),14px)}
.with{border-color:var(--fg);background:var(--panel)}
.without{color:var(--muted)}
.how{margin-top:52px}
@media (max-width:820px){.asking,.pass .head,.slips,.carry,.two{grid-template-columns:minmax(0,1fr)}.slips{gap:10px}.slips li{padding:14px 16px}.slips code{margin-top:4px}.sheet{padding:14px 16px}.sheet div{grid-template-columns:1fr;gap:0}}
@media (min-width:821px) and (max-width:999px){.carry{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.sheet{grid-column:1/-1;grid-row:1}}

/* 5: a request goes through the city to a window, and the answer comes back */
.serve{padding-top:clamp(72px,13vh,150px);overflow:clip}
.serve .in{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:30px clamp(28px,5vw,80px);align-items:center}
.words>*+*{margin-top:18px}
.words p{max-width:36em}
.term{padding:22px 24px 24px;border:1.5px solid var(--fg);border-radius:min(var(--corner),14px);background:var(--panel)}
.term pre{margin:0 0 18px;overflow-x:auto;font:500 15px/1.7 var(--mono);tab-size:2}
.term code{font:inherit;overflow-wrap:normal}
.term .n{color:var(--muted)}
.term mark{padding:2px 4px;background:var(--spot);color:var(--on-spot)}
.wire{position:relative;height:clamp(300px,42vh,460px);margin-top:12px}
.wire canvas{position:absolute;inset:0;width:100%;height:100%}
.light{position:absolute;left:0;top:0;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:var(--spot);box-shadow:0 0 0 6px color-mix(in srgb,var(--spot),transparent 66%),0 0 0 14px color-mix(in srgb,var(--spot),transparent 84%);visibility:hidden}
.window{--edge:clamp(20px,4vw,48px);position:absolute;right:calc(max(0px,(100vw - 1320px)/2) + var(--edge));top:0;width:calc((min(100vw,1320px) - 2*var(--edge) - clamp(28px,5vw,80px))/2);padding:16px 20px;border-radius:min(var(--corner),14px);background:var(--fg);color:var(--bg)}
.window p{min-height:1.45em;font-size:19px;font-weight:600;line-height:1.45}
.window small{display:block;margin-top:6px;font-size:15px;opacity:.86}
@media (prefers-reduced-motion:reduce){[data-run]{display:none}}
@media (max-width:820px){.serve .in{grid-template-columns:minmax(0,1fr)}.term{padding:16px}.term pre{font-size:13.5px}.wire{height:360px}.window{right:20px;width:auto;left:20px}}

/* 6: a table, and the same thing in the city */
.spent{padding-top:clamp(72px,13vh,150px)}
.spent .in{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);grid-template-rows:auto 1fr;gap:20px clamp(28px,5vw,80px)}
@media (max-width:1100px){.spent .in{grid-template-columns:minmax(0,1.2fr) minmax(0,1fr)}}
.spent .table{grid-column:2;grid-row:1/3}
.spent canvas{--bleed:calc(max(0px,(100vw - 1320px)/2) + clamp(20px,4vw,48px));width:calc(100% + var(--bleed));height:100%;min-height:280px;margin-left:calc(-1*var(--bleed))}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
caption{padding-bottom:10px;text-align:left;font-weight:640}
thead th{font-size:16px;font-weight:500;color:var(--muted)}
th,td{padding:0 12px;text-align:right;border-bottom:1px solid var(--line)}
th:first-child{text-align:left}
td,tbody th{height:46px;font-weight:500}
tbody th button{width:100%;min-height:45px;padding:0;border:0;background:none;text-align:left;font-weight:600}
tbody tr{position:relative}
tbody th button::after{content:"";position:absolute;inset:0}
tbody th button:focus-visible{outline:0}
tbody tr:has(:focus-visible){outline:3px solid var(--accent);outline-offset:-3px}
tr:has([aria-pressed=true]){background:var(--spot);color:var(--on-spot)}
tr:has([data-model="-1"][aria-pressed=true]){background:color-mix(in oklab,var(--fg),transparent 91%);color:inherit}
html.js table:not(.all) [data-rest]{display:none}
@media (hover:hover){tbody tr:not(:has([aria-pressed=true])):hover{background:color-mix(in oklab,var(--fg),transparent 91%)}}
@media (max-width:820px){.spent .in{grid-template-columns:minmax(0,1fr)}.spent .table{grid-column:auto;grid-row:auto}.spent canvas{height:250px;min-height:0;width:calc(100% + 40px);margin-inline:-20px}th,td{padding:0 8px}}

/* 7: nine small cities */
.try{padding-top:clamp(72px,13vh,150px)}
.try .lead{margin-top:16px}
.nine{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px;margin-top:36px}
.nine button{position:relative;grid-column:span 1;display:flex;flex-direction:column;padding:0;border:0;border-radius:6px;overflow:clip;background:var(--look-bg);color:var(--look-fg);text-align:left;transition:transform 160ms var(--out)}
.nine .lead-look{grid-column:span 2}
.nine button:active{transform:scale(.985)}
.nine canvas{width:100%;height:clamp(120px,15vw,170px)}
.nine .lead-look canvas{height:clamp(170px,21vw,290px)}
.nine span{background:var(--look-land);padding:10px 14px 14px;font-size:16px;line-height:1.35}
.nine b{display:block;font-size:19px;font-weight:640}
.nine button[aria-pressed=true]{outline:4px solid var(--fg);outline-offset:-4px}
.nine button:focus-visible{outline:4px solid var(--accent);outline-offset:3px}
@media (max-width:1100px){.nine button{grid-column:span 2}}
@media (max-width:820px){.nine button{grid-column:span 3}.nine .lead-look{grid-column:1/-1}.nine .lead-look canvas{height:180px}}

/* 8: three posters, in three styles of their own */
.post{padding-top:clamp(72px,13vh,150px);overflow:clip}
/* Two of the posters have the colours of these looks, and would melt into the page. */
/* On paper of its own, in the same place as in the other looks. */
[data-theme=hatch] .post,[data-theme=tune] .post{--above:clamp(28px,5vh,58px);margin-top:var(--above);padding-top:calc(clamp(72px,13vh,150px) - var(--above));padding-bottom:clamp(72px,13vh,150px);background:var(--panel)}
[data-theme=hatch] .post+.quest,[data-theme=tune] .post+.quest{margin-top:0}
.post .in{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:26px;align-items:end}
.post .words{display:contents}
.post .words h2{grid-column:1/-1}
.post .words>*{margin:0;justify-self:start}
.wall{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(12px,1.6vw,22px);margin-top:14px}
.wall figure{position:relative}
.wall img{width:100%;height:auto;border-radius:4px;outline:1.5px solid var(--fg);outline-offset:-1.5px}
.wall canvas{position:absolute;left:0;top:0;width:100%;height:auto;border-radius:4px}
.wall figcaption{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:start;gap:10px 16px;padding-top:12px;font-size:16px;line-height:1.4}
.wall figcaption span{flex:1 1 9em}
.wall figcaption b{display:block;font-size:19px;font-weight:640}
@media (max-width:820px){.post .in{grid-template-columns:minmax(0,1fr)}.wall{grid-template-columns:1fr 1fr}.wall .city{grid-column:1/-1}}

.quest{margin-top:clamp(72px,13vh,150px);background:var(--fg);color:var(--bg)}
.quest :focus-visible{outline-color:var(--bg)}
.answers{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:20px clamp(28px,5vw,80px);padding-block:clamp(56px,10vh,112px)}
.answers details{border-bottom:1.5px solid}
.answers details:first-child{border-top:1.5px solid}
.answers summary{display:flex;justify-content:space-between;align-items:center;gap:16px;min-height:60px;padding:10px 0;font-size:20px;font-weight:600;letter-spacing:-.01em;list-style:none}
.answers summary::-webkit-details-marker{display:none}
.answers summary::after{content:"";flex:none;width:11px;height:11px;margin-right:4px;border:solid;border-width:0 2px 2px 0;rotate:45deg;translate:0 -3px;transition:rotate 200ms var(--out)}
.answers [open] summary::after{rotate:225deg;translate:0 3px}
.answers details p{max-width:64ch;padding-bottom:22px}
@media (max-width:820px){.answers{grid-template-columns:minmax(0,1fr)}}

.end{position:relative;min-height:100vh;min-height:100svh;padding-top:clamp(36px,8vh,90px);overflow:clip}
.end .say{position:relative;z-index:1}
.end .lead{margin:18px 0 24px}
.end canvas{position:absolute;inset:0;width:100%;height:100%}
@media (max-height:620px){.end{min-height:0;padding-bottom:54vh;padding-bottom:54svh}}
body{padding-bottom:0}
.foot{max-width:none;margin:0;padding:28px max(clamp(20px,4vw,48px),calc((100vw - 1320px)/2 + 48px)) calc(112px + env(safe-area-inset-bottom));background:var(--land);color:var(--fg)}

dialog{width:min(600px,calc(100vw - 24px));max-height:calc(100dvh - 24px);padding:26px 28px 28px;border:0;border-radius:min(calc(var(--corner) + 6px),24px);background:var(--panel);color:var(--fg);overflow:auto}
dialog::backdrop{background:color-mix(in srgb,var(--fg),transparent 46%)}
[data-theme=dark] dialog::backdrop,[data-theme=night] dialog::backdrop,[data-theme=blueprint] dialog::backdrop{background:rgb(0 0 0/.62)}
dialog h2{--h:34px;padding-right:44px}
dialog>*+*{margin-top:14px}
dialog .close{position:absolute;right:14px;top:14px;width:44px;height:44px;border:0;background:none;font-size:28px;line-height:1}
dialog ol{display:grid;gap:8px;margin-top:8px;list-style:none}
dialog li{display:flex;align-items:center;gap:10px}
dialog li span{display:inline-flex;gap:5px;min-width:112px}
dialog .cmd{margin-top:4px}
[data-found]:empty{display:none}
[data-found]{padding:12px 16px;border:1.5px solid var(--warn);border-radius:min(var(--corner),12px)}
.dropping{position:fixed;inset:14px;z-index:9;display:grid;place-items:center;border:3px dashed var(--spot);border-radius:calc(var(--corner) + 6px);background:color-mix(in srgb,var(--bg),transparent 8%);font:var(--head-weight) calc(clamp(32px,6vw,80px)*var(--head-size))/1.1 var(--head);text-align:center;pointer-events:none}
@media (max-width:560px){dialog{padding:20px}}
`;

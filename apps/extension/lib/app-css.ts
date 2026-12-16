/** Layout for the extension pages (history, projects, settings…). */
export const APP_CSS = `
body{background:var(--bg,#f6f7fb)}
.ferry.app{background:var(--wash);background-color:var(--bg);background-attachment:fixed;min-height:100vh}
.app{display:grid;grid-template-columns:232px 1fr;min-height:100vh}
.side{position:sticky;top:0;height:100vh;display:flex;flex-direction:column;gap:18px;padding:20px 14px;border-right:1px solid var(--line);background:color-mix(in srgb,var(--bg2) 55%,transparent)}
.side-brand{display:flex;align-items:center;gap:8px;padding:2px 8px;text-decoration:none}.side-brand b{font-size:16px;letter-spacing:-.02em}.side-brand .zh{font-family:'Songti SC','STSong','Noto Serif SC',serif;font-weight:700;background:linear-gradient(120deg,var(--acc),var(--acc2));-webkit-background-clip:text;background-clip:text;color:transparent}
.side nav{display:grid;gap:2px}
.nav-i{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:9px;text-decoration:none;color:var(--tx2);font-weight:550;transition:background var(--fast),color var(--fast)}
.nav-i:hover{background:var(--hover);color:var(--tx)}.nav-i.on{background:var(--accsoft);color:var(--tx)}.nav-i.on .ic{color:var(--acc)}
.side-ft{margin-top:auto;font-size:11px;line-height:1.6;padding:0 10px}
.main{padding:28px 36px 64px;max-width:1180px;width:100%;outline:none}
.ph{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;margin-bottom:18px;flex-wrap:wrap}
.ph h1{font-size:24px;line-height:1.25;letter-spacing:-.02em;margin:0;font-weight:680}.ph p{margin:4px 0 0;font-size:13px}
.ph-acts{display:flex;gap:6px;flex-wrap:wrap}.ph-acts label.btn,.chips label.btn{cursor:pointer}
.search{position:relative;margin-bottom:10px}.search>.ic{position:absolute;left:11px;top:50%;transform:translateY(-50%);color:var(--tx3)}.search .input{padding-left:34px;height:38px}
.filters{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;align-items:center}.filters select,.filters .input{width:auto;height:32px;padding:4px 8px;font-size:12.5px}.tag-in{max-width:120px}
.ck{display:inline-flex;align-items:center;gap:7px;font-size:12.5px;margin:4px 12px 4px 0;cursor:pointer}.ck input,.radio input{accent-color:var(--acc)}
.bulk{display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:8px 10px;border-radius:10px;background:var(--accsoft);margin-bottom:10px;font-size:12.5px}.bulk select{width:auto;height:30px;padding:2px 8px}
.hits{list-style:none;margin:0;padding:0;display:grid;gap:2px}
.hr{display:grid;grid-template-columns:auto auto 1fr auto auto;gap:8px;align-items:center;padding:6px 8px;border-radius:10px;transition:background var(--fast)}
.hr:hover,.hr.sel{background:var(--hover)}
.hr-star{color:var(--tx3);display:grid;place-items:center;width:24px;height:24px;border-radius:6px}.hr-star.on{color:var(--warn)}
.hr-main{display:flex;gap:10px;align-items:flex-start;text-decoration:none;min-width:0;padding:4px 0}
.hr-body{display:flex;flex-direction:column;min-width:0}.hr-t{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.hr-m{font-size:12px}
.hr-snips{display:grid;gap:2px;margin-top:4px;font-size:12px;color:var(--tx2)}.snip{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
mark{background:color-mix(in srgb,var(--acc) 28%,transparent);color:inherit;border-radius:3px;padding:0 1px}
.hr-acts{display:flex;gap:1px;opacity:0;transition:opacity var(--fast)}.hr:hover .hr-acts,.hr:focus-within .hr-acts{opacity:1}
.pj{color:var(--pc)}.tag{color:var(--tx2)}
.logo{display:inline-grid;place-items:center;background:var(--tilebg);border-radius:7px;box-shadow:0 0 0 1px var(--line);flex:none}.logo img{border-radius:4px;display:block}
.empty{display:grid;justify-items:center;gap:10px;text-align:center;padding:64px 20px;color:var(--tx2)}.empty .ic{color:var(--tx3)}.empty p{max-width:420px;margin:0;line-height:1.6}
.two{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:24px;align-items:start}
.aside{display:grid;gap:10px;align-content:start}.aside h3,.panel h3{font-size:12px;font-weight:650;letter-spacing:.04em;text-transform:uppercase;color:var(--tx3);margin:6px 0 2px;display:flex;align-items:center;gap:6px}
.sticky{position:sticky;top:20px}
.panel-stack{display:grid;gap:14px}
.panel{background:var(--card);border-radius:14px;padding:16px 18px;box-shadow:inset 0 0 0 1px var(--line);display:grid;gap:10px}
.narrow{max-width:720px}.center{text-align:center;justify-items:center}
.fld{display:grid;gap:5px;font-size:12px;color:var(--tx2);font-weight:550}
.row2{display:grid;grid-template-columns:1fr 1fr;gap:10px;align-items:end}
.radios{display:grid;gap:8px}.radios.inline{display:flex;flex-wrap:wrap;gap:6px 16px}
.radio{display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer}.radio.dis{color:var(--tx3);cursor:not-allowed}
.radio select,.radio .num-in{width:auto;height:28px;padding:2px 6px}.num-in{width:72px!important}
.parts{display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-size:12.5px}
.picks{list-style:none;margin:0;padding:0;max-height:340px;overflow:auto;display:grid;gap:2px;border-top:1px solid var(--line);padding-top:8px}
.picks label{display:grid;grid-template-columns:auto auto auto 1fr;gap:8px;align-items:baseline;padding:5px 6px;border-radius:8px;font-size:12.5px;cursor:pointer}.picks label:hover{background:var(--hover)}
.pk-t{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--tx2)}
.hint{font-size:12px;line-height:1.55;margin:0}
.chips{display:flex;gap:6px;flex-wrap:wrap}.chips.center{justify-content:center}
.banner{display:flex;gap:10px;padding:12px 14px;border-radius:12px;margin-bottom:14px;font-size:12.5px}
.banner.warn{background:color-mix(in srgb,var(--warn) 10%,var(--card))}.banner.warn>.ic{color:var(--warn)}
.banner.info{background:color-mix(in srgb,var(--info) 9%,var(--card))}
.banner b{font-size:13px}.banner p{margin:2px 0 8px;color:var(--tx2)}
.tg-mini{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.tgm{display:grid;justify-items:center;gap:4px;padding:8px 2px;border-radius:10px;background:var(--bg2);box-shadow:inset 0 0 0 1px var(--line);font-size:11px;transition:box-shadow var(--fast)}
.tgm.on{box-shadow:inset 0 0 0 1.5px var(--acc),0 0 0 3px var(--accsoft)}.tgm:disabled{opacity:.45}
.finds{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.fd{padding:10px;border-radius:10px;background:var(--bg2);display:grid;gap:6px}
.fd-h{display:flex;gap:8px;align-items:center;font-size:12px}
.fd-c{font-size:12px;word-break:break-all;color:var(--tx2)}
.seg{display:inline-flex;background:var(--hover);border-radius:8px;padding:2px;width:max-content}
.seg button{padding:4px 10px;border-radius:6px;font-size:12px;color:var(--tx2)}.seg button.on{background:var(--card);color:var(--tx);box-shadow:0 1px 2px rgba(0,0,0,.12)}
.preview{white-space:pre-wrap;font:12px/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--bg2);padding:10px 12px;border-radius:10px;margin:0;max-height:260px;overflow:auto;box-shadow:inset 0 0 0 1px var(--line)}
.preview.tall{max-height:70vh}
.conv{display:grid;gap:10px}
.cm{padding:12px 14px;border-radius:12px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line)}.cm.u{background:color-mix(in srgb,var(--acc) 6%,var(--card))}.cm.dim{opacity:.4}
.cm header{display:flex;gap:10px;align-items:baseline;margin-bottom:4px;font-size:12px}
.cm-b{white-space:pre-wrap;word-wrap:break-word;font-size:13.5px;line-height:1.65}
.cm-att{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:4px}.cm-att li{display:flex;gap:8px;align-items:center;font-size:12.5px}
.branch{border-left:2px solid var(--line2);padding-left:12px}.branch summary{cursor:pointer;color:var(--tx2);font-size:12.5px;margin:6px 0}
.meta{display:grid;grid-template-columns:auto 1fr;gap:6px 12px;margin:0;font-size:12.5px}.meta dt{color:var(--tx3)}.meta dd{margin:0;word-break:break-all}
.drop{display:grid;justify-items:center;gap:8px;padding:56px 20px;border-radius:16px;border:1.5px dashed var(--line2);cursor:pointer;text-align:center;transition:background var(--fast),border-color var(--fast)}
.drop:hover,.drop.over{background:var(--accsoft);border-color:var(--acc)}.drop .ic{color:var(--acc)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px}
.pc{display:grid;gap:4px;padding:14px 16px;border-radius:14px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line);text-decoration:none;position:relative;transition:transform var(--fast) var(--ease),box-shadow var(--fast)}
.pc:hover{transform:translateY(-1px);box-shadow:inset 0 0 0 1px var(--line2)}.pc.arch{opacity:.6}
.pc-dot{position:absolute;top:16px;right:16px;width:10px;height:10px;border-radius:50%;background:var(--pc)}
.pc-n{font-weight:650;font-size:14px}.pc-d{font-size:12.5px;line-height:1.5}.pc-m{font-size:11.5px}
.arch-list{margin-top:18px}.arch-list summary{cursor:pointer;color:var(--tx2);margin-bottom:10px}
.mini{list-style:none;margin:0;padding:0;display:grid;gap:4px}.mini li{display:flex;gap:8px;align-items:center;font-size:12.5px}.mini a{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mem-items{list-style:none;margin:0;padding:0;display:grid;gap:10px}.mi{display:grid;gap:6px;padding:10px;border-radius:10px;background:var(--bg2)}
.mi-f{display:flex;justify-content:space-between;align-items:center}
.order{list-style:none;margin:0;padding:0;display:grid;gap:4px}.order li{display:flex;gap:10px;align-items:center;padding:4px 6px;border-radius:8px}.order li>span:not(.logo){flex:1}.order li .logo{flex:none}.order li:hover{background:var(--hover)}
.pinb.on{color:var(--acc)}
.usage .bar{height:6px;border-radius:999px;background:var(--hover);overflow:hidden}.usage .bar span{display:block;height:100%;background:var(--acc)}
.usage p{font-size:12px;margin:6px 0 0}
.danger-zone{border-top:1px solid var(--line);padding-top:12px;display:grid;gap:6px}.danger-zone p{margin:0;font-size:12px}
.color{height:38px;padding:4px}
.ok-t{color:var(--ok);font-size:12.5px;margin:0}
@media (max-width:900px){.app{grid-template-columns:1fr}.side{position:static;height:auto;flex-direction:row;flex-wrap:wrap;align-items:center}.side nav{display:flex;flex-wrap:wrap}.side-ft{display:none}.two{grid-template-columns:1fr}.main{padding:20px 16px 48px}.sticky{position:static}}
.bad-t{color:var(--bad)}
.sum-t{width:100%;font:13px/1.55 var(--font);resize:vertical;margin:6px 0}
.uncertain{border-radius:14px;padding:14px 16px;margin:0 0 14px;background:color-mix(in srgb,var(--warn) 10%,var(--card));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--warn) 35%,transparent)}
.uncertain p{margin:4px 0 10px;font-size:12.5px}
.uncertain ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.uncertain li{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.uncertain .u-t{flex:1;min-width:120px;font-weight:600;font-size:13px}
.welcome-app{display:block!important;min-height:100vh;background:radial-gradient(90% 60% at 50% 0%,color-mix(in srgb,var(--acc) 10%,transparent),transparent 70%),var(--bg)}
.wl-main{max-width:640px!important;width:100%;margin:0 auto!important;padding:64px 24px}
.wl{display:flex;flex-direction:column;gap:22px}
.wl-dots{list-style:none;display:flex;gap:6px;padding:0;margin:0}
.wl-dots li{width:22px;height:4px;border-radius:4px;background:var(--line2);transition:background .3s,width .3s}
.wl-dots li.on{width:36px;background:var(--acc)}.wl-dots li.past{background:color-mix(in srgb,var(--acc) 50%,transparent)}
.wl-card{background:var(--card);border-radius:20px;box-shadow:var(--shadow);padding:30px 28px;animation:rise .4s var(--ease)}
.wl-card h1{font-size:26px;letter-spacing:-.02em;margin:10px 0 8px}
.wl-lede{color:var(--tx2);margin:0 0 16px;line-height:1.6}
.wl-sail{color:var(--acc);animation:bob 4s ease-in-out infinite}
@keyframes bob{50%{transform:translateY(-4px) rotate(-2deg)}}
.wl-points{margin:0;padding-left:18px;display:grid;gap:6px;color:var(--tx2);font-size:13.5px}.wl-points.small{font-size:12.5px;margin-top:14px}
.wl-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.wl-pf{display:flex;flex-direction:column;align-items:center;gap:6px;padding:12px 6px;border-radius:12px;box-shadow:inset 0 0 0 1px var(--line);font-size:12.5px;position:relative;transition:box-shadow .2s,background .2s}
.wl-pf:hover{background:var(--hover)}
.wl-pf.on{box-shadow:inset 0 0 0 1.5px var(--acc);background:var(--accsoft)}
.wl-pf .chip{position:absolute;top:-8px;right:-4px;font-size:10px}
.wl-demo{display:grid;gap:12px;justify-items:center}
.wl-steps{list-style:none;margin:0;padding:0;display:grid;gap:6px;font-size:13px;color:var(--tx3);justify-self:stretch}
.wl-steps li{display:flex;gap:8px;align-items:center}.wl-steps li::before{content:'';width:12px;height:12px;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--line2)}
.wl-steps li.on{color:var(--tx)}.wl-steps li.on::before{box-shadow:inset 0 0 0 4px var(--acc)}
.wl-steps li.done{color:var(--tx2)}.wl-steps li.done::before{background:var(--acc);box-shadow:none}
.wl-acts{display:flex;justify-content:space-between;align-items:center;gap:12px}.wl-acts .btn{width:auto;flex:none;padding:0 22px}.wl-acts .link{white-space:nowrap}
@media (prefers-reduced-motion:reduce){.wl-sail{animation:none}}
@media (max-width:560px){.wl-grid{grid-template-columns:repeat(2,1fr)}}

/* The workspace stays navigable when either the sidebar or the page grows. */
.app:not(.welcome-app){font-size:14px}
.main{min-width:0;margin-inline:auto;padding:clamp(22px,4vw,56px) clamp(18px,4vw,60px) 72px}
.side{overflow:auto;padding:26px 16px}
.side-brand b{font-size:21px}.side-brand{padding-inline:12px}
.nav-group{margin:20px 11px 7px;color:var(--tx3);font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.1em}
.nav-i{padding:10px 12px;gap:12px}.side-ft .nav-i{padding-left:0;font-size:13px}
.ph{align-items:center;margin-bottom:28px}.ph h1{font-size:30px;letter-spacing:-.045em}
.ph p{font-size:14px;line-height:1.65;max-width:58ch;margin-top:8px}.ph-acts{gap:8px}
.app .ph-acts .btn{height:35px;padding-inline:14px}
.app .launch,.app .ph-acts [data-act$="-new"]{background:var(--acc);color:var(--onacc);font-weight:600;padding-inline:16px}
.app .launch:hover,.app .ph-acts [data-act$="-new"]:hover{background:var(--acc);filter:brightness(1.08)}
.app .first-steps{display:grid;grid-template-columns:34% 1fr;gap:6%;align-items:center;padding:clamp(20px,4vw,56px);border-radius:18px;background:linear-gradient(115deg,var(--accsoft),transparent 76%),var(--card);border:1px solid var(--line)}
.first-steps h2{font-size:23px;line-height:1.3;margin:0;letter-spacing:-.04em}
.illustration{color:var(--acc)}.illustration svg{display:block;width:100%;max-width:265px;margin:auto}
.first-steps p{line-height:1.8;color:var(--tx2);margin:12px 0 20px;max-width:46ch}
.launchpad{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:22px}
.launchpad a{display:grid;align-content:start;gap:7px;text-decoration:none;padding:21px;border:1px solid var(--line);border-radius:14px;background:var(--card)}
.launchpad a:hover,.app .pc:hover{border-color:var(--acc)}
.launchpad .ic{color:var(--acc);margin-bottom:10px}.launchpad span{font-size:13px;color:var(--tx2)}
.grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,270px),1fr));gap:18px;margin-top:18px}
.pc{padding:22px;min-height:148px;align-content:start;gap:10px;border:1px solid var(--line);box-shadow:none;overflow-wrap:anywhere}
.pc-n{font-size:17px;padding-right:16px}.pc-d{font-size:14px}.pc-m{margin-top:12px;font-size:12px}
.panel-stack,.aside{gap:18px}.panel{padding:22px;gap:14px;min-width:0}.panel h3{font-size:14px;letter-spacing:0}
.search .input{height:44px}.filters{gap:8px;margin-bottom:20px}
.hits{background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden}
.hr{border-radius:0;padding:13px 14px;grid-template-columns:auto auto minmax(0,1fr) auto auto}
.hr+.hr{border-top:1px solid var(--line)}.hr-main{gap:14px}.hr-t{font-size:14px}.hr-m{margin-top:4px}
@media(max-width:900px){.nav-group{display:none}.side{padding:14px;gap:10px}.nav-i{font-size:13px;gap:6px;padding:8px}.main{padding:22px 16px}.ph h1{font-size:25px}.hr-acts{opacity:1}}
@media(max-width:640px){.app .first-steps,.launchpad{grid-template-columns:1fr;gap:16px}.first-steps{text-align:center}.illustration svg{width:150px}.launchpad a{grid-template-columns:22px 1fr;align-items:center;padding:16px}.launchpad span{grid-column:2}.launchpad .ic{margin:0}.hr{grid-template-columns:auto auto minmax(0,1fr);padding:10px}.hr-acts{grid-column:3}.row2{grid-template-columns:1fr}.panel{padding:15px}.ph{margin-bottom:16px}}

/* One look with the popup: the same navy wash, glass panels, gradient accent and the real Ferry logo. */
.ferry.app,.welcome-app{background:var(--wash)!important;background-color:var(--bg)!important;background-attachment:fixed!important}
.side{background:color-mix(in srgb,var(--bg) 70%,transparent);backdrop-filter:blur(10px)}
.side-brand{gap:10px}.side-brand .ferry-logo{box-shadow:0 4px 12px -4px rgba(0,0,0,.45)}
.side-brand .zh{font-size:18px}
.side-ft .nav-i .ferry-logo{border-radius:5px!important}
.nav-i.on{background:linear-gradient(110deg,color-mix(in srgb,var(--acc) 16%,transparent),color-mix(in srgb,var(--acc2) 10%,transparent));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--acc) 22%,transparent)}
.panel,.pc,.launchpad a,.hits,.cm{background:var(--panel);border:1px solid var(--line);box-shadow:none}
.panel{border-radius:16px}
.app .launch,.app .ph-acts [data-act$="-new"],.ferry .btn.primary{background:linear-gradient(110deg,var(--acc),var(--acc2));color:var(--onacc);box-shadow:var(--glow)}
.app .launch:hover,.app .ph-acts [data-act$="-new"]:hover{background:linear-gradient(110deg,var(--acc),var(--acc2));filter:brightness(1.06)}
.app .first-steps{background:linear-gradient(115deg,color-mix(in srgb,var(--acc) 10%,transparent),transparent 70%),var(--panel)}
.illustration img{display:block;width:100%;max-width:200px;height:auto;margin:auto;border-radius:22%;box-shadow:0 24px 50px -20px rgba(0,0,0,.6),0 0 60px -10px color-mix(in srgb,var(--acc2) 35%,transparent)}
.ferry select,.input,.ferry textarea{background:var(--panel2)}
/* first run */
.wl-card{background:var(--panel);border:1px solid var(--line);backdrop-filter:blur(12px);padding:32px 30px}
.wl-sail{width:max-content;margin-bottom:6px}.wl-sail .ferry-logo{box-shadow:0 12px 28px -12px rgba(0,0,0,.6)}
.wl-grid{gap:10px}
.wl-pf{padding:14px 6px 12px;gap:8px;border:1px solid var(--line);background:var(--panel);box-shadow:none;color:var(--tx2);font-weight:500;line-height:1.3}
.wl-pf:hover{border-color:var(--line2);background:var(--panel2)}
.wl-pf.on{color:var(--tx);font-weight:600;border:1px solid transparent;background:linear-gradient(var(--bg2),var(--bg2)) padding-box,linear-gradient(135deg,var(--acc),var(--acc2)) border-box;box-shadow:0 8px 20px -10px color-mix(in srgb,var(--acc) 70%,transparent)}
.wl-pf .logo{border-radius:8px}
.wl-demo .btn{height:38px;padding:0 22px;border-radius:10px;border:1px solid var(--line2);background:var(--panel);box-shadow:none;white-space:nowrap;margin-top:4px}
.wl-demo .btn:hover{background:var(--panel2)}
.wl-acts .btn.primary{height:44px;padding:0 26px}
.wl-acts .btn.ghost,.wl-acts .link{color:var(--tx2)}
`;

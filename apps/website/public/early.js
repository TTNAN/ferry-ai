// Runs before first paint: JS is on (the demo starts empty) and the theme is resolved.
// Default is Daylight; a visitor can pick Morning Voyage (light) or follow the system. No tracking.
(function(){var r=document.documentElement;r.classList.add('js');var t='light';try{t=localStorage.getItem('ferry-theme')||'light';}catch(e){}
var res=t==='system'?(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):(t==='light'?'light':'dark');r.dataset.theme=t;r.dataset.themeResolved=res;})();

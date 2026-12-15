// Runs before first paint: mark JS available (the demo starts empty) and apply a saved theme. No tracking.
(function(){var r=document.documentElement;r.classList.add('js');try{var t=localStorage.getItem('ferry-theme');if(t==='dark'||t==='light')r.dataset.theme=t;}catch(e){}})();

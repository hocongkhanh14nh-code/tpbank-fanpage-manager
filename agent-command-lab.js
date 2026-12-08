import {commandCenter} from "./agent-command-ui.js";
function el(tag,attrs={},...children){const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==="text")n.textContent=v;else if(k==="onclick")n.addEventListener("click",v);else if(k==="checked")n.checked=v;else n.setAttribute(k,String(v));}n.append(...children);return n;}
document.getElementById("agent-lab").replaceChildren(commandCenter(el));

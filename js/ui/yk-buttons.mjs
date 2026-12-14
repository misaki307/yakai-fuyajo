const paths={
 map:'<path d="M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16"/><path d="M12 8l2 4-2-1-2 1z" fill="currentColor" stroke="none"/>',
 book:'<path d="M12 5v15M12 5C8 2 4 3 2.5 4.5v15C6 18 9 18 12 20c3-2 6-2 9.5-.5v-15C18 3 15 3 12 5zM5.5 8h3M5.5 11h3M15.5 8h3M15.5 11h3"/>',
 areas:'<rect x="3" y="3" width="6" height="6"/><rect x="15" y="3" width="6" height="6"/><rect x="3" y="15" width="6" height="6"/><rect x="15" y="15" width="6" height="6"/><path d="M12 4v16M4 12h16" stroke-dasharray="1 3"/>',
 observe:'<circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/>',
 enter:'<path d="M5 21V3h12v18M8 21V6l6 2v13M16 12h6m-3-3 3 3-3 3M2 21h19"/>',
 back:'<path d="M10 5l-7 7 7 7M3 12h18"/>',
 home:'<path d="M3 11l9-8 9 8M5 10v11h14V10M10 21v-7h4v7"/><path d="M12 7v3"/>',
 sound:'<path d="M3 9h4l5-4v14l-5-4H3zM15 8c2 2 2 6 0 8M18 5c4 4 4 10 0 14"/>',
 muted:'<path d="M3 9h4l5-4v14l-5-4H3zM16 9l5 6M21 9l-5 6"/>',
 auto:'<circle cx="12" cy="12" r="9" stroke-dasharray="3 3"/><path d="M9 7l8 5-8 5z" fill="currentColor" stroke="none"/>',
 pause:'<circle cx="12" cy="12" r="9"/><path d="M10 8v8M14 8v8" stroke-width="2.6"/>',
 fullscreen:'<path d="M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6"/>',
 settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/><circle cx="12" cy="12" r="7"/>',
 close:'<path d="M5 5l14 14M19 5L5 19"/>',
 interact:'<path d="M12 20c-1-.8-9-5.5-9-11a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 5.5-8 10.2-9 11z"/>',
 feed:'<path d="M3 14c5-7 11-7 15-2l3-3v8l-3-3c-4 5-10 5-15 0z"/><circle cx="8" cy="13" r="1" fill="currentColor"/>',
 discover:'<path d="M12 2l2.2 6.6H21l-5.5 4 2.1 6.6L12 15.2l-5.6 4 2.1-6.6L3 8.6h6.8z"/>',
 photo:'<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/>',
 pin:'<path d="M12 21s7-8 7-12a7 7 0 0 0-14 0c0 4 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
 help:'<path d="M7 8h10c3 0 4.5 3 5 7 .4 3-2 4-3.5 2.4L16 15H8l-2.5 2.4C4 19 1.6 18 2 15c.5-4 2-7 5-7z"/><path d="M7 11v3M5.5 12.5h3"/><circle cx="16" cy="11.5" r=".8" fill="currentColor"/><circle cx="18" cy="13" r=".8" fill="currentColor"/>'
};
export const BUTTONS={
 map:{label:'マップ',sub:'MAP',key:'M'},book:{label:'図鑑',sub:'LOG',key:'J'},areas:{label:'エリア',sub:'AREA'},
 observe:{label:'観察する',sub:'OBSERVE',key:'E',kind:'primary'},enter:{label:'入る',sub:'ENTER',key:'E',kind:'primary'},
 back:{label:'戻る',sub:'BACK'},home:{label:'広場へ',sub:'RETURN'},sound:{label:'音量',sub:'SOUND',kind:'compact'},
 muted:{label:'消音',sub:'MUTED',kind:'compact'},auto:{label:'自動観察',sub:'AUTO',kind:'compact'},pause:{label:'自動観察を終了',sub:'STOP',kind:'compact'},
 fullscreen:{label:'全画面',sub:'FULL',kind:'compact'},settings:{label:'設定',sub:'SETTINGS',kind:'compact'},
 close:{label:'閉じる',sub:'CLOSE',kind:'compact'},interact:{label:'なでる',sub:'TOUCH',kind:'quiet'},feed:{label:'餌をあげる',sub:'FEED',kind:'quiet'},discover:{label:'発見する',sub:'DISCOVER',key:'E',kind:'primary'},photo:{label:'撮影',sub:'PHOTO',key:'C'},pin:{label:'目的地にする',sub:'NAVIGATE',kind:'primary'},help:{label:'操作',sub:'GUIDE',key:'H',kind:'compact'}
};
export function icon(name){
 const el=document.createElement('span');el.className='yk-icon';el.setAttribute('aria-hidden','true');
 el.innerHTML='<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">'+(paths[name]||paths.observe)+'</svg>';
 return el;
}
export function makeButton(name,{onClick,label,sub,key,kind,pressed,disabled=false}={}){
 const def=BUTTONS[name];if(!def)throw new Error('Unknown button '+name);
 const b=document.createElement('button');b.type='button';b.className='yk-button'+((kind||def.kind)?' yk-'+(kind||def.kind):'');
 b.dataset.action=name;b.setAttribute('aria-label',label||def.label);b.title=label||def.label;b.disabled=disabled;
 if(typeof pressed==='boolean')b.setAttribute('aria-pressed',String(pressed));
 b.append(icon(name));const text=document.createElement('span');text.className='yk-text';
 const title=document.createElement('span');title.className='yk-label';title.textContent=label||def.label;
 const caption=document.createElement('span');caption.className='yk-sub';caption.textContent=sub??def.sub;
 text.append(title,caption);b.append(text);
 const binding=key??def.key;if(binding){const k=document.createElement('kbd');k.className='yk-key';k.textContent=binding;b.append(k);}
 if(onClick)b.addEventListener('click',onClick);
 return b;
}
export function createToolbar(container,{handlers={},show=['areas','map','book','fullscreen','settings'],state={}}={}){
 container.classList.add('yk-ui','yk-toolbar');
 const buttons=new Map();
 for(const name of show){const b=makeButton(name,{onClick:e=>handlers[name]?.(e),pressed:state[name]});container.append(b);buttons.set(name,b);}
 return {buttons,setPressed(name,value){buttons.get(name)?.setAttribute('aria-pressed',String(value));},destroy(){for(const b of buttons.values())b.remove();}};
}
export function createContextButtons(container,{type='observe',handlers={},label}={}){
 container.classList.add('yk-ui','yk-actionbar');
 const names=type==='observe'?['observe']:type==='enter'?['enter']:type==='creature'?['interact','feed','back']:type==='inside'?['back']:['pin','back'];
 const nodes=names.map(n=>makeButton(n,{onClick:e=>handlers[n]?.(e),...(label&&n===type?{label}:{})}));
 nodes.forEach(n=>container.append(n));
 return {destroy(){nodes.forEach(n=>n.remove());}};
}

/** Tab overrides protect active work; the existing browser key remains the latest fallback. */
export function readWorkspace(key:string):string|null {
 if(typeof window==='undefined')return null;
 try{const value=window.sessionStorage.getItem(key);if(value!==null)return value;}catch{}
 try{return window.localStorage.getItem(key);}catch{return null;}
}
export function persistWorkspace(key:string,value:string):{tab:boolean;browser:boolean}{
 let tab=false,browser=false;
 if(typeof window==='undefined')return {tab,browser};
 try{window.sessionStorage.setItem(key,value);tab=true;}catch{}
 try{window.localStorage.setItem(key,value);browser=true;}catch{}
 return {tab,browser};
}

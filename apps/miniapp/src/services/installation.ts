const key='random-installation-id';
export function installationId():string {
 const current:unknown=uni.getStorageSync(key);if(typeof current==='string'&&/^[A-Za-z0-9_-]{16,128}$/.test(current))return current;
 const bytes=new Uint8Array(24);
 // #ifdef H5
 if(typeof crypto!=='undefined'&&typeof crypto.getRandomValues==='function')crypto.getRandomValues(bytes);else
 // #endif
 for(let i=0;i<bytes.length;i++)bytes[i]=Math.floor(Math.random()*256);
 const value=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');uni.setStorageSync(key,value);return value;
}

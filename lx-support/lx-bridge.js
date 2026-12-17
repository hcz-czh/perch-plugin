// LX mobile event protocol adapter. Network and storage use this script's isolated host.
const catalog = require('./lx-catalog.js');
const names = {wy:'网易云',tx:'QQ音乐',kw:'酷我',kg:'酷狗',mg:'咪咕'};
const supportedQualities = ['128k','192k','320k','flac','flac24bit','hires'];
let handlers = [], initialized = false, sourceInfo, moduleSources, resolveInit, rejectInit;
const ready = new Promise((resolve,reject) => {resolveInit=resolve;rejectInit=reject;});
ready.catch(()=>{});

function normalize(raw) {
  const sources={};
  for(const key of Object.keys(names)){
    const s=raw?.[key]; if(!s||s.type!=='music')continue;
    const actions=['musicUrl','lyric','pic'].filter(a=>Array.isArray(s.actions)&&s.actions.includes(a));
    const qualitys=supportedQualities.filter(q=>Array.isArray(s.qualitys)&&s.qualitys.includes(q));
    if(actions.includes('musicUrl')&&qualitys.length)sources[key]={name:names[key],type:'music',actions,qualitys};
  }
  return sources;
}
// Some LX sources export their sources through module.exports instead of
// calling lx.send(inited). Accept that shape without changing the mobile API.
function accept(exported) {
  if(initialized||!exported)return;
  const raw=exported.sources||exported;
  const sources=normalize(raw);
  if(!Object.keys(sources).length)return;
  moduleSources=raw; sourceInfo={sources}; initialized=true; resolveInit(sourceInfo);
}

function request(url, rawOptions, rawCallback) {
  const options = typeof rawOptions === 'function' ? {} : (rawOptions || {});
  const callback = typeof rawOptions === 'function' ? rawOptions : rawCallback;
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),Math.min(60000,Math.max(1,options.timeout||15000)));
  const headers={...options.headers}; let body=options.body;
  if(options.form){body=new URLSearchParams(options.form).toString();headers['Content-Type']='application/x-www-form-urlencoded';}
  if(options.formData){
    const boundary=`----MyGoLXBoundary${Date.now().toString(16)}${Math.random().toString(16).slice(2,10)}`;
    const chunks=[];
    const enc=new TextEncoder();
    for(const [k,v] of Object.entries(options.formData)){
      const safeName=String(k).replace(/["\r\n]/g,'');
      if(v&&typeof v==='object'&&ArrayBuffer.isView(v)){
        chunks.push(enc.encode(`--${boundary}\r\nContent-Disposition: form-data; name="${safeName}"; filename="file"\r\nContent-Type: application/octet-stream\r\n\r\n`));
        chunks.push(new Uint8Array(v.buffer,v.byteOffset,v.byteLength));
        chunks.push(enc.encode('\r\n'));
      }else{
        chunks.push(enc.encode(`--${boundary}\r\nContent-Disposition: form-data; name="${safeName}"\r\n\r\n${String(v??'')}\r\n`));
      }
    }
    chunks.push(enc.encode(`--${boundary}--\r\n`));
    const total=chunks.reduce((n,c)=>n+c.length,0), out=new Uint8Array(total);
    let pos=0; for(const c of chunks){out.set(c,pos);pos+=c.length;}
    body=out;
    headers['Content-Type']=`multipart/form-data; boundary=${boundary}`;
  }
  if(body && typeof body==='object' && !ArrayBuffer.isView(body) && !(body instanceof ArrayBuffer)){body=JSON.stringify(body);headers['Content-Type']=headers['Content-Type']||'application/json';}
  let response;
  fetch(String(url),{method:String(options.method||'GET').toUpperCase(),headers,body,signal:controller.signal}).then(async r=>{
    let value;
    if(options.binary)value=new Uint8Array(await r.arrayBuffer());
    else {value=await r.text();try{value=JSON.parse(value);}catch{}}
    response={statusCode:r.status,statusMessage:r.statusText,headers:Object.fromEntries(r.headers),body:value};
    return response;
  }).then(r=>callback(null,r,r.body),error=>callback(error,null,null)).catch(console.error).finally(()=>clearTimeout(timer));
  return ()=>{controller.abort();};
}

function inputBytes(input){
  if(input instanceof ArrayBuffer)return new Uint8Array(input);
  if(ArrayBuffer.isView(input))return new Uint8Array(input.buffer,input.byteOffset,input.byteLength);
  return new TextEncoder().encode(String(input));
}
function prepare(metadata) {
  const EVENT_NAMES={request:'request',inited:'inited',updateAlert:'updateAlert'};
  globalThis.lx={
    EVENT_NAMES,env:'mobile',version:'2.0.0',currentScriptInfo:{...metadata,rawScript:''},request,
    on(event,fn){if(event!=='request'||typeof fn!=='function')return Promise.reject(new Error('不支持的洛雪事件'));handlers.push(fn);return Promise.resolve();},
    send(event,data){
      if(event==='updateAlert'){console.info('音源有更新，请在音源管理中手动检查');return Promise.resolve();}
      if(event!=='inited'||initialized)return Promise.reject(new Error('无效或重复的洛雪初始化事件'));
      try {
        const sources=normalize(data?.sources);
        if(!Object.keys(sources).length)throw new Error('音源未声明可用的播放渠道');
        sourceInfo={sources};initialized=true;resolveInit(sourceInfo);return Promise.resolve();
      }catch(error){rejectInit(error);return Promise.reject(error);}
    },
    utils:{buffer:{
      from(input,encoding='utf8'){if(globalThis.Buffer)return globalThis.Buffer.from(input,encoding);if(typeof input!=='string')return Uint8Array.from(input);if(encoding==='base64')return Uint8Array.from(atob(input),c=>c.charCodeAt(0));if(encoding==='hex')return Uint8Array.from(input.match(/../g)||[],v=>parseInt(v,16));if(encoding==='latin1'||encoding==='binary')return Uint8Array.from(input,c=>c.charCodeAt(0));return new TextEncoder().encode(input);},
      bufToString(input,encoding='utf8'){if(globalThis.Buffer)return globalThis.Buffer.from(input).toString(encoding);const bytes=new Uint8Array(input.buffer||input,input.byteOffset||0,input.byteLength);if(encoding==='hex')return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');if(encoding==='base64')return btoa(Array.from(bytes,b=>String.fromCharCode(b)).join(''));if(encoding==='latin1'||encoding==='binary')return Array.from(bytes,b=>String.fromCharCode(b)).join('');return new TextDecoder().decode(bytes);},
      alloc(size,fill=0){if(globalThis.Buffer)return globalThis.Buffer.alloc(size,fill);return new Uint8Array(Math.max(0,Number(size)||0));},
      concat(list,totalLength){if(globalThis.Buffer)return globalThis.Buffer.concat(list,totalLength);const parts=(list||[]).map(x=>x instanceof Uint8Array?x:Uint8Array.from(x));const size=totalLength===undefined?parts.reduce((n,b)=>n+b.length,0):totalLength;const out=new Uint8Array(size);let offset=0;for(const part of parts){out.set(part.subarray(0,Math.min(part.length,size-offset)),offset);offset+=part.length;if(offset>=size)break;}return out;},
      isBuffer(value){return globalThis.Buffer?globalThis.Buffer.isBuffer(value):value instanceof Uint8Array;},
    },crypto:{
      md5:host.crypto.md5,
      aesEncrypt:(buffer,mode,key,iv)=>{
        const normalized=String(mode||'ecb').toLowerCase();
        const kind=normalized.includes('cbc')?'cbc':(normalized.includes('ecb')?'ecb':'');
        if(!kind)throw new Error(`iOS 适配层暂不支持 AES 模式：${mode}`);
        const hex=host.crypto.aesEncrypt(inputBytes(buffer),kind,inputBytes(key),kind==='cbc'?inputBytes(iv):[]);
        return globalThis.Buffer?globalThis.Buffer.from(hex,'hex'):Uint8Array.from(hex.match(/../g)||[],v=>parseInt(v,16));
      },
      rsaEncrypt:(buffer,key,padding='nopadding')=>{
        const hex=host.crypto.rsaEncrypt(inputBytes(buffer),typeof key==='string'?key:new TextDecoder().decode(inputBytes(key)),padding);
        return globalThis.Buffer?globalThis.Buffer.from(hex,'hex'):Uint8Array.from(hex.match(/../g)||[],v=>parseInt(v,16));
      },
      randomBytes:size=>globalThis.Buffer?globalThis.Buffer.from(host.crypto.randomBytes(size)):Uint8Array.from(host.crypto.randomBytes(size))
    }},
  };
  console.group=console.log;console.groupEnd=()=>{};
}
async function channel(id){const info=await ready;if(!info.sources[id])throw new Error('音源不支持此渠道，请重新选择音源');return info.sources[id];}
function music(args){const info=args.track?._lx;if(!info||String(info.songmid)!==String(args.id)||info.source!==args.channel)throw new Error('歌曲缺少原渠道信息，请重新搜索后添加');return info;}
async function action(args,type,quality){
  const info=await channel(args.channel);if(!info.actions.includes(type))throw new Error('音源未声明此能力');
  const request={source:args.channel,action:type,info:{type:quality,musicInfo:music(args)}};
  if(handlers.length){
    let lastError;
    for(const fn of handlers){try{const result=await fn.call(globalThis.lx,request);if(result!==undefined&&result!==null)return result;}catch(error){lastError=error;}}
    throw lastError||new Error('音源请求处理器未返回结果');
  }
  const source=moduleSources?.[args.channel];
  if(source&&typeof source[type]==='function'){
    const result=await source[type].call(source,request.info.musicInfo,quality);
    if(result!==undefined&&result!==null)return result;
  }
  throw new Error('音源未提供可用的请求处理器');
}
const api={
  _lxInfo:()=>ready,
  home:async args=>{await channel(args.channel);return {description:`当前渠道：${names[args.channel]}。搜索、排行榜与歌单浏览由 App 自带的曲库适配提供；洛雪模式提供独立界面。喜欢、歌单和最近播放保存在 App 资料库中。`,sections:[{title:'洛雪模式',description:'在设置中开启洛雪模式后，可浏览排行榜和歌单。此脚本只负责解析播放地址，不提供曲库浏览数据。'}]};},
  search:async args=>{
    await channel(args.channel);
    if(args.kind==='playlists'){
      const data=await catalog.searchPlaylists(args);
      return {playlists:(data.playlists||[]).map(p=>({id:p.id,name:p.name,subtitle:p.author||'',image:p.img||''})),more:Boolean(data.more),nextOffset:data.nextOffset||0};
    }
    if(args.kind&&args.kind!=='tracks')throw new Error('洛雪渠道当前支持歌曲和歌单搜索');
    return catalog.search(args);
  },
  playlist:async args=>{
    await channel(args.channel);
    const data=await catalog.playlistDetail(args);
    const info=data.playlist||{};
    return {id:info.id||args.id,name:info.name||'',owner:info.author||'',description:info.description||'',image:info.img||'',trackCount:data.total||0,tracks:data.tracks||[],more:Boolean(data.more),nextOffset:data.nextOffset||0};
  },
  leaderboards:async args=>{await channel(args.channel);return catalog.leaderboards(args);},
  boardTracks:async args=>{await channel(args.channel);return catalog.boardTracks(args);},
  tags:async args=>{await channel(args.channel);return catalog.tags(args);},
  playlists:async args=>{await channel(args.channel);return catalog.playlists(args);},
  playlistDetail:async args=>{await channel(args.channel);return catalog.playlistDetail(args);},
  searchPlaylists:async args=>{await channel(args.channel);return catalog.searchPlaylists(args);},
  hotSearch:async args=>{await channel(args.channel);return catalog.hotSearch(args);},
  stream:async args=>{
    const info=await channel(args.channel), requested={standard:'128k',high:'320k',lossless:'flac'}[args.quality]||'320k';
    const chains={standard:['128k'],high:['320k','128k'],lossless:['flac','flac24bit','hires','320k','128k']};
    const chain=chains[args.quality]||['320k','128k'];
    const selected=args.allowQualityFallback===true?chain.find(q=>info.qualitys.includes(q)):(info.qualitys.includes(requested)?requested:undefined);
    if(!selected)throw new Error(`此渠道不支持所选音质，请在设置中选择 ${info.qualitys.join(' / ')}，或允许自动降质`);
    const url=await action(args,'musicUrl',selected);
    let parsed;
    try { parsed = new URL(url); } catch { throw new Error('洛雪音源未返回有效的 HTTP 音频地址'); }
    if(typeof url!=='string'||url.length>8192||!['https:','http:'].includes(parsed.protocol)||parsed.username||parsed.password)throw new Error('洛雪音源未返回有效的 HTTP 音频地址');
    return {url,quality:'unknown',resolvedQuality:selected,requestedQuality:requested,downgraded:selected!==requested};
  },
  lyrics:async args=>{
    const info=await channel(args.channel);
    if(info.actions.includes('lyric')){const result=await action(args,'lyric');if(typeof result?.lyric!=='string')throw new Error('音源返回的歌词格式无效');return {lrc:result.lyric,translation:result.tlyric||''};}
    return catalog.lyrics(args,music(args));
  },
};
module.exports={prepare,accept,api};

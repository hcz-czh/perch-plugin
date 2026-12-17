// Channel catalog adapted from lyswhut/lx-music-mobile musicSdk (Apache-2.0).
// Provides read-only search, leaderboards, playlist plaza and lyrics data.
// Playback URLs still come from the separately imported LX source script.
const e = encodeURIComponent;
const webUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';

function decode(text) {
  return String(text ?? '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, code) => String.fromCharCode(parseInt(code, 16)))
    .replace(/<\/?em>/g, '');
}
function base64UTF8(input) {
  if (!input) return '';
  try {
    const raw = atob(String(input).replace(/\s+/g, ''));
    const bytes = new Uint8Array(raw.length);
    for (let index = 0; index < raw.length; index++) bytes[index] = raw.charCodeAt(index);
    return new TextDecoder().decode(bytes);
  } catch {
    return '';
  }
}
function cleanLrc(input) {
  return decode(input).replace(/\r\n?/g, '\n').trim();
}
function cleanTranslation(input) {
  return cleanLrc(input)
    .split('\n')
    .filter(line => !/^\[\d+:\d+(?:\.\d+)?\]\s*\/\/\s*$/.test(line.trim()))
    .join('\n')
    .trim();
}
function mmss(value) {
  const seconds = Math.max(0, Math.round(Number(value) || 0));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
function intervalSeconds(value) {
  return String(value || '').split(':').reduce((total, part) => total * 60 + (Number(part) || 0), 0);
}
function formatCount(value) {
  const count = Number(value) || 0;
  if (count >= 100000000) return `${Math.floor(count / 10000000) / 10}亿`;
  if (count >= 10000) return `${Math.floor(count / 1000) / 10}万`;
  return String(count);
}
function hexToBase64(hex) {
  let text = '';
  for (let index = 0; index < hex.length; index += 2) text += String.fromCharCode(parseInt(hex.slice(index, index + 2), 16));
  return btoa(text);
}
function objStr2JSON(text) {
  try {
    return JSON.parse(String(text).replace(/('(?=(,\s*')))|('(?=:))|((?<=([:,]\s*))')|((?<={)')|('(?=}))/g, '"'));
  } catch {
    throw new Error('渠道接口返回格式无效');
  }
}

const cache = new Map();
async function cached(key, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.value;
  const value = await load();
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 40) cache.delete(cache.keys().next().value);
  return value;
}

async function text(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(String(url), { ...options, headers: { 'User-Agent': webUA, ...options.headers }, signal: controller.signal });
    if (!response.ok) throw new Error(`渠道接口返回 HTTP ${response.status}`);
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}
async function json(url, options = {}) {
  const body = await text(url, options);
  try { return JSON.parse(body); } catch { throw new Error('渠道接口返回格式无效'); }
}
function postJSON(url, body, headers = {}) {
  return json(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
}
function postForm(url, form, headers = {}) {
  return json(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(form).toString() });
}

function types(entries) {
  const result = {};
  for (const [key, enabled, extra] of entries) if (enabled) result[key] = extra || {};
  return result;
}
function track(raw) {
  const singer = decode(raw.singer), name = decode(raw.name), id = String(raw.songmid ?? '');
  if (!id || !name) return null;
  const totalSeconds = intervalSeconds(raw.interval);
  return {
    id,
    name,
    artists: singer.split('、').filter(Boolean).map(value => ({ id: '', name: value })),
    album: { id: String(raw.albumId || ''), name: decode(raw.albumName), imageUrl: raw.img || '' },
    duration: totalSeconds * 1000,
    _lx: { ...raw, name, singer },
  };
}
function finish(raw) {
  raw.types = Object.entries(raw._types || {}).map(([type, info]) => ({ type, ...info }));
  return track(raw);
}
function dedupe(items) {
  const seen = new Set(), output = [];
  for (const item of items) if (item && !seen.has(item.id)) { seen.add(item.id); output.push(item); }
  return output;
}
function pageTracks(rows, total, offset, limit) {
  const tracks = dedupe(rows.map(finish));
  const known = Math.max(Number(total) || 0, offset + tracks.length);
  return { tracks, more: rows.length >= limit && offset + tracks.length < known, nextOffset: offset + limit, total: known };
}
function listTracks(rows, total, offset, limit) {
  const start = Math.min(offset, rows.length), known = Math.min(Math.max(Number(total) || rows.length, 0), rows.length);
  const tracks = dedupe(rows.slice(start, start + limit).map(finish));
  return { tracks, more: start + limit < known, nextOffset: offset + limit, total: known };
}
function pagePlaylists(rows, total, offset, limit) {
  const known = Math.max(Number(total) || 0, offset + rows.length);
  return { playlists: rows, more: rows.length >= limit && offset + rows.length < known, nextOffset: offset + limit, total: known };
}

function result(raw, total, offset, limit) {
  return pageTracks(raw, total, offset, limit);
}

// ---------------------------------------------------------------------------
// 酷我
// ---------------------------------------------------------------------------
const KW_KEY = 'cFcnPcf6Kb85RC1y3V6M5A==', KW_APP = 'y67sprxhhpws';
const KW_BOARDS = [['93','飙升榜'],['17','新歌榜'],['16','热歌榜'],['158','抖音热歌榜'],['292','铃声榜'],['284','热评榜'],['290','ACG新歌榜'],['286','台湾KKBOX榜'],['279','冬日暖心榜'],['281','巴士随身听榜'],['255','KTV点唱榜'],['280','家务进行曲榜'],['282','熬夜修仙榜'],['283','枕边轻音乐榜'],['278','古风音乐榜'],['264','Vlog音乐榜'],['242','电音榜'],['187','流行趋势榜'],['204','现场音乐榜'],['186','ACG神曲榜'],['185','最强翻唱榜'],['26','经典怀旧榜'],['104','华语榜'],['182','粤语榜'],['22','欧美榜'],['184','韩语榜'],['183','日语榜'],['145','会员畅听榜'],['153','网红新歌榜'],['64','影视金曲榜'],['176','DJ嗨歌榜'],['106','真声音'],['12','Billboard榜'],['49','iTunes音乐榜'],['180','beatport电音榜'],['13','英国UK榜'],['164','百大DJ榜'],['246','YouTube音乐排行榜'],['265','韩国Genie榜'],['14','韩国M-net榜'],['8','香港电台榜'],['15','日本公信榜'],['151','腾讯音乐人原创榜']];

function kwQualities(minfo) {
  const output = {};
  for (const part of String(minfo || '').split(';')) {
    const match = part.match(/bitrate:(\d+),format:(\w+)/);
    if (!match) continue;
    const bitrate = Number(match[1]);
    let type = '';
    if (bitrate >= 4000) type = 'flac24bit';
    else if (bitrate >= 2000) type = 'flac';
    else if (bitrate >= 320 && bitrate < 1000) type = '320k';
    else if (bitrate >= 128 && bitrate < 200) type = '128k';
    if (type && !output[type]) output[type] = {};
  }
  return output;
}
function kwImage(url) {
  const value = String(url || '').trim();
  if (!value) return '';
  return value.replace(/^http:\/\//i, 'https://').replace(/\/star\/albumcover\/\d+\//, '/star/albumcover/500/');
}
function kwRaw(item) {
  const shortPath = item.web_albumpic_short ? `https://img4.kuwo.cn/star/albumcover/${item.web_albumpic_short}` : '';
  const image = kwImage(item.pic || item.albumpic || item.musicPic || shortPath || item.artistPic || '');
  return {
    name: decode(item.name), singer: decode(item.artist || '').replace(/&/g, '、'), source: 'kw',
    songmid: String(item.id || item.MUSICRID || '').replace('MUSIC_', ''),
    albumName: decode(item.album || ''), albumId: String(item.albumid || item.albumId || ''),
    interval: mmss(Number(item.duration) || 0), img: image,
    _types: kwQualities(item.minfo || item.MINFO || item.N_MINFO),
  };
}
function kwPlaylistRaw(item) {
  return {
    id: String(item.id || item.DC_TARGETID || ''), name: decode(item.name || ''),
    img: item.img || item.hts_pic || '', author: decode(item.uname || item.nickname || ''),
    playCount: formatCount(item.listencnt || item.playcnt || 0),
    description: decode(item.desc || item.intro || ''), total: Number(item.total || item.songnum || 0),
  };
}
const kwBoards = async () => KW_BOARDS.map(([id, name]) => ({ id, name }));
async function kwBoardTracks(args) {
  const offset = Math.max(0, Number(args.offset) || 0), limit = Math.min(100, Math.max(1, Number(args.limit) || 30));
  const payload = { uid: '', devId: '', sFrom: 'kuwo_sdk', user_type: 'AP', carSource: 'kwplayercar_ar_6.0.1.0_apk_keluze.apk', id: String(args.boardId), pn: Math.floor(offset / limit), rn: limit };
  const encrypted = hexToBase64(host.crypto.aesEcbEncryptB64(KW_KEY, JSON.stringify(payload)));
  const time = Date.now(), sign = host.crypto.md5(KW_APP + encrypted + time).toUpperCase();
  const raw = await text(`https://wbd.kuwo.cn/api/bd/bang/bang_info?data=${e(encrypted)}&time=${time}&appId=${KW_APP}&sign=${sign}`);
  let body;
  try { body = JSON.parse(host.crypto.aesEcbDecryptB64(KW_KEY, decodeURIComponent(raw))); }
  catch { throw new Error('酷我榜单数据解密失败'); }
  if (Number(body.code) !== 200 || !body.data) throw new Error('酷我榜单接口返回异常');
  const rows = (body.data.musiclist || []).map(item => kwRaw(item));
  return pageTracks(rows, Number(body.data.total) || rows.length, offset, limit);
}
async function kwTags() {
  const base = 'https://wapi.kuwo.cn/api/pc/classify/playlist/';
  const [list, hot] = await Promise.all([
    json(`${base}getTagList?cmd=rcm_keyword_playlist&user=0&prod=kwplayer_pc_9.0.5.0&vipver=9.0.5.0&source=kwplayer_pc_9.0.5.0&loginUid=0&loginSid=0&appUid=76039576`),
    json(`${base}getRcmTagList?loginUid=0&loginSid=0&appUid=76039576`),
  ]);
  const groups = (list.data || []).map(group => ({
    name: group.name,
    tags: (group.data || []).filter(item => String(item.digest) === '10000').map(item => ({ id: `${item.id}-10000`, name: item.name })),
  })).filter(group => group.tags.length);
  const hotTags = (((hot.data || [])[0] || {}).data || []).filter(item => String(item.digest) === '10000').map(item => ({ id: `${item.id}-10000`, name: item.name }));
  return { groups, hot: hotTags };
}
async function kwPlaylists(args) {
  const offset = Math.max(0, Number(args.offset) || 0), limit = Math.min(100, Math.max(1, Number(args.limit) || 30));
  const sortId = args.sortId === 'new' ? 'new' : 'hot', tagId = String(args.tagId || ''), id = tagId ? tagId.split('-')[0] : '';
  const page = Math.floor(offset / limit) + 1;
  const base = 'https://wapi.kuwo.cn/api/pc/classify/playlist/';
  const query = `loginUid=0&loginSid=0&appUid=76039576&pn=${page}&rn=${limit}`;
  const body = await json(id ? `${base}getTagPlayList?${query}&id=${e(id)}` : `${base}getRcmPlayList?${query}&order=${sortId}`);
  if (body.code !== 200 || !body.data) throw new Error('酷我歌单接口返回异常');
  const rows = (body.data.data || []).map(kwPlaylistRaw);
  return pagePlaylists(rows, Number(body.data.total) || rows.length, offset, limit);
}
async function kwPlaylistDetail(args) {
  const offset = Math.max(0, Number(args.offset) || 0), limit = Math.min(100, Math.max(1, Number(args.limit) || 50));
  const id = String(args.id || '').replace(/^digest-\d+__/, '');
  if (!/^\d+$/.test(id)) throw new Error('酷我歌单 ID 无效');
  const page = Math.floor(offset / limit) + 1;
  const body = await json(`http://nplserver.kuwo.cn/pl.svc?op=getlistinfo&pid=${e(id)}&pn=${page - 1}&rn=${limit}&encode=utf8&keyset=pl2012&identity=kuwo&pcmp4=1&vipver=MUSIC_9.0.5.0_W1&newver=1`);
  if (body.result !== 'ok') throw new Error('酷我歌单详情返回异常');
  const info = { id, name: decode(body.title || ''), img: body.pic || '', author: decode(body.uname || ''), description: decode(body.info || ''), playCount: formatCount(body.playnum), total: Number(body.total) || 0 };
  const rows = (body.musiclist || []).map(item => kwRaw(item));
  return { playlist: info, ...pageTracks(rows, info.total || rows.length, offset, limit) };
}
async function kwSearchPlaylists(args) {
  const offset = Math.max(0, Number(args.offset) || 0), limit = Math.min(50, Math.max(1, Number(args.limit) || 20));
  const raw = await text(`http://search.kuwo.cn/r.s?all=${e(args.query || '')}&pn=${Math.floor(offset / limit)}&rn=${limit}&rformat=json&encoding=utf8&ver=mbox&vipver=MUSIC_8.7.7.0_BCS37&plat=pc&devid=28156413&ft=playlist&pay=0&needliveshow=0`);
  const body = objStr2JSON(raw);
  const rows = (body.abslist || []).map(kwPlaylistRaw);
  return pagePlaylists(rows, Number(body.TOTAL) || rows.length, offset, limit);
}
async function kwHotSearch() {
  const body = await json('http://hotword.kuwo.cn/hotword.s?prod=kwplayer_ar_9.3.0.1&corp=kuwo&newver=2&vipver=9.3.0.1&source=kwplayer_ar_9.3.0.1_40.apk&p2p=1&notrace=0&uid=0&plat=kwplayer_ar&rformat=json&encoding=utf8&tabid=1', { headers: { 'User-Agent': 'Dalvik/2.1.0 (Linux; U; Android 9;)' } });
  return { words: (body.tagvalue || []).map(item => item.key).filter(Boolean).slice(0, 20) };
}

// ---------------------------------------------------------------------------
// 网易云
// ---------------------------------------------------------------------------
const WY_HEADERS = { Referer: 'https://music.163.com/', Cookie: 'os=pc' };
function wyRaw(item) {
  const album = item.al || item.album || {}, artists = item.ar || item.artists || [];
  return {
    name: item.name, singer: artists.map(artist => artist.name).join('、'), source: 'wy',
    songmid: String(item.id), albumName: album.name || '', albumId: String(album.id || ''),
    interval: mmss(Math.round((Number(item.duration || item.dt) || 0) / 1000)),
    img: album.picUrl || album.blurPicUrl || '', _types: {},
  };
}
async function wySongs(ids) {
  const output = [];
  for (let index = 0; index < ids.length; index += 100) {
    const chunk = ids.slice(index, index + 100);
    const body = await json(`https://music.163.com/api/song/detail?ids=${e(`[${chunk.join(',')}]`)}`, { headers: WY_HEADERS });
    output.push(...(body.songs || []).map(wyRaw));
  }
  return output;
}
async function wyDetail(id) {
  return cached(`wy-detail-${id}`, async () => {
    const body = await json(`https://music.163.com/api/playlist/detail?id=${e(id)}`, { headers: WY_HEADERS });
    const detail = body.result || body.playlist;
    if (!detail) throw new Error('网易云歌单详情返回异常');
    let rows = (detail.tracks || []).map(wyRaw);
    if (!rows.length && Array.isArray(detail.trackIds) && detail.trackIds.length) rows = await wySongs(detail.trackIds.slice(0, 200).map(item => item.id));
    const info = {
      id: String(detail.id || id), name: detail.name || '', img: detail.coverImgUrl || '',
      author: (detail.creator || {}).nickname || '', description: detail.description || '',
      playCount: formatCount(detail.playCount), total: rows.length,
    };
    return { info, rows };
  });
}
const wyBoards = async () => {
  const body = await json('https://music.163.com/api/toplist', { headers: WY_HEADERS });
  return (body.list || []).map(item => ({ id: String(item.id), name: item.name }));
};
async function wyBoardTracks(args) {
  const offset = Math.max(0, Number(args.offset) || 0), limit = Math.min(100, Math.max(1, Number(args.limit) || 50));
  const { rows } = await wyDetail(args.boardId);
  return listTracks(rows, rows.length, offset, limit);
}
async function wyTags() {
  const body = await json('https://music.163.com/api/playlist/catalogue', { headers: WY_HEADERS });
  const tags = (body.sub || []).map(item => ({ id: item.name, name: item.name }));
  return { groups: tags.length ? [{ name: '分类', tags }] : [], hot: tags.slice(0, 8) };
}
async function wyPlaylists(args) {
  const offset = Math.max(0, Number(args.offset) || 0), limit = Math.min(100, Math.max(1, Number(args.limit) || 30));
  const cat = args.tagId || '全部', order = args.sortId === 'new' ? 'new' : 'hot';
  const body = await json(`https://music.163.com/api/playlist/list?cat=${e(cat)}&order=${order}&offset=${offset}&limit=${limit}&total=true`, { headers: WY_HEADERS });
  const rows = (body.playlists || []).map(item => ({
    id: String(item.id), name: item.name || '', img: item.coverImgUrl || '',
    author: (item.creator || {}).nickname || '', playCount: formatCount(item.playCount),
    description: item.description || '', total: Number(item.trackCount) || 0,
  }));
  const total = Number(body.total ?? body.playlistCount) || offset + rows.length;
  return { playlists: rows, more: body.more ?? (offset + rows.length < total), nextOffset: offset + rows.length, total };
}
async function wyPlaylistDetail(args) {
  const offset = Math.max(0, Number(args.offset) || 0), limit = Math.min(100, Math.max(1, Number(args.limit) || 50));
  const { info, rows } = await wyDetail(args.id);
  return { playlist: info, ...listTracks(rows, rows.length, offset, limit) };
}
async function wySearchPlaylists(args) {
  const offset = Math.max(0, Number(args.offset) || 0), limit = Math.min(50, Math.max(1, Number(args.limit) || 20));
  const body = await json(`https://music.163.com/api/search/get?type=1000&s=${e(args.query || '')}&limit=${limit}&offset=${offset}`, { headers: WY_HEADERS });
  const rows = (((body.result || {}).playlists) || []).map(item => ({
    id: String(item.id), name: item.name || '', img: item.coverImgUrl || '',
    author: (item.creator || {}).nickname || '', playCount: formatCount(item.playCount),
    description: item.description || '', total: Number(item.trackCount) || 0,
  }));
  const total = Number((body.result || {}).playlistCount) || offset + rows.length;
  return { playlists: rows, more: offset + rows.length < total, nextOffset: offset + rows.length, total };
}

// ---------------------------------------------------------------------------
// QQ 音乐
// ---------------------------------------------------------------------------
const TX_BOARDS = [['4','流行指数榜'],['26','热歌榜'],['27','新歌榜'],['62','飙升榜'],['58','说唱榜'],['57','喜力电音榜'],['28','网络歌曲榜'],['5','内地榜'],['3','欧美榜'],['59','香港地区榜'],['16','韩国榜'],['60','抖快榜'],['29','影视金曲榜'],['17','日本榜'],['52','腾讯音乐人原创榜'],['36','K歌金曲榜'],['61','台湾地区榜'],['63','DJ舞曲榜'],['64','综艺新歌榜'],['65','国风热歌榜'],['67','听歌识曲榜'],['72','动漫音乐榜'],['73','游戏音乐榜'],['75','有声榜'],['131','校园音乐人排行榜']];
function txQualities(file = {}) {
  const output = {};
  if (file.size_128mp3) output['128k'] = {};
  if (file.size_320mp3) output['320k'] = {};
  if (file.size_flac) output.flac = {};
  if (file.size_hires) output.flac24bit = {};
  return output;
}
function txRaw(item) {
  const album = item.album || {}, file = item.file || {};
  let cover = '';
  if (album.name === '' || album.name === '空') {
    if (item.singer && item.singer.length) cover = `https://y.gtimg.cn/music/photo_new/T001R500x500M000${item.singer[0].mid}.jpg`;
  } else if (album.mid) {
    cover = `https://y.gtimg.cn/music/photo_new/T002R500x500M000${album.mid}.jpg`;
  }
  return {
    name: item.title || item.name || '', singer: (item.singer || []).map(artist => artist.name).join('、'), source: 'tx',
    songmid: item.mid || '', songId: item.id, strMediaMid: file.media_mid || item.mid, albumMid: album.mid || '',
    albumName: album.name || '', albumId: album.mid || '', interval: mmss(Number(item.interval) || 0), img: cover,
    _types: txQualities(file),
  };
}
const txBoards = async () => TX_BOARDS.map(([id, name]) => ({ id, name }));
async function txBoardTracks(args) {
  const offset = Math.max(0, Number(args.offset) || 0), limit = Math.min(100, Math.max(1, Number(args.limit) || 50));
  const payload = {
    toplist: { module: 'musicToplist.ToplistInfoServer', method: 'GetDetail', param: { topid: Number(args.boardId), num: 300, period: '' } },
    comm: { uin: 0, format: 'json', ct: 20, cv: 1859 },
  };
  const body = await postJSON('https://u.y.qq.com/cgi-bin/musicu.fcg', payload);
  if (body.code !== 0 || !body.toplist || body.toplist.code !== 0) throw new Error('QQ 音乐榜单返回异常');
  const data = body.toplist.data || {}, rows = (data.songInfoList || []).map(txRaw);
  return listTracks(rows, Number(data.totalNum) || rows.length, offset, limit);
}
async function txTags() {
  const body = await json('https://u.y.qq.com/cgi-bin/musicu.fcg?loginUin=0&hostUin=0&format=json&inCharset=utf-8&outCharset=utf-8&notice=0&platform=wk_v15.json&needNewCode=0&data=%7B%22tags%22%3A%7B%22method%22%3A%22get_all_categories%22%2C%22param%22%3A%7B%22qq%22%3A%22%22%7D%2C%22module%22%3A%22playlist.PlaylistAllCategoriesServer%22%7D%7D');
  const groups = ((body.tags || {}).data || {}).v_group || [];
  return {
    groups: groups.map(group => ({ name: group.group_name, tags: (group.v_item || []).map(item => ({ id: String(item.id), name: item.name })) })).filter(group => group.tags.length),
    hot: [],
  };
}
async function txPlaylists(args) {
  const offset = Math.max(0, Number(args.offset) || 0), limit = Math.min(50, Math.max(1, Number(args.limit) || 30));
  const tagId = String(args.tagId || '');
  if (!tagId && args.sortId === 'recommend') {
    const page = Math.floor(offset / limit) + 1;
    const payload = { comm: { cv: 1602, ct: 20 }, playlist: { module: 'music.playlist.PlaylistSquare', method: 'GetRecommendWhole', param: { IsReqFeed: true, FeedReq: { From: (page - 1) * limit, Size: limit } } } };
    const body = await json(`https://u.y.qq.com/cgi-bin/musicu.fcg?loginUin=0&hostUin=0&format=json&inCharset=utf-8&outCharset=utf-8&notice=0&platform=wk_v15.json&needNewCode=0&data=${e(JSON.stringify(payload))}`);
    if (body.code !== 0 || !body.playlist || body.playlist.code !== 0) throw new Error('QQ 音乐推荐歌单返回异常');
    const feed = ((body.playlist.data || {}).FeedRsp || {});
    const rows = (feed.List || []).map(entry => entry.Playlist || {}).map(item => {
      const basic = item.basic || {}, cover = basic.cover || {};
      return { id: String(basic.tid), name: basic.title || '', img: cover.medium_url || cover.default_url || '', author: (basic.creator || {}).nick || '', playCount: formatCount(basic.play_cnt), description: basic.desc || '', total: Number(basic.song_cnt) || 0 };
    });
    return pagePlaylists(rows, Number(feed.FromLimit) || offset + rows.length, offset, limit);
  }
  const id = tagId || (args.sortId === 'new' ? '2' : '3'), page = Math.floor(offset / limit) + 1;
  const payload = { comm: { cv: 1602, ct: 20 }, playlist: { method: 'get_category_content', param: { titleid: Number(id), caller: '0', category_id: Number(id), size: limit, page: page - 1, use_page: 1 }, module: 'playlist.PlayListCategoryServer' } };
  const body = await json(`https://u.y.qq.com/cgi-bin/musicu.fcg?loginUin=0&hostUin=0&format=json&inCharset=utf-8&outCharset=utf-8&notice=0&platform=wk_v15.json&needNewCode=0&data=${e(JSON.stringify(payload))}`);
  if (body.code !== 0 || !body.playlist || body.playlist.code !== 0) throw new Error('QQ 音乐歌单分类返回异常');
  const content = body.playlist.data.content || {};
  const rows = (content.v_item || []).map(entry => entry.basic || {}).map(item => {
    const cover = item.cover || {};
    return { id: String(item.tid), name: item.title || '', img: cover.medium_url || cover.default_url || '', author: (item.creator || {}).nick || '', playCount: formatCount(item.play_cnt), description: item.desc || '', total: Number(item.song_cnt) || 0 };
  });
  return pagePlaylists(rows, Number(content.total_cnt) || offset + rows.length, offset, limit);
}
async function txPlaylistDetail(args) {
  const offset = Math.max(0, Number(args.offset) || 0), limit = Math.min(100, Math.max(1, Number(args.limit) || 50));
  const id = String(args.id || '');
  const body = await json(`https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg?type=1&json=1&utf8=1&onlysong=0&new_format=1&disstid=${e(id)}&loginUin=0&hostUin=0&format=json&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq.json&needNewCode=0`, { headers: { Origin: 'https://y.qq.com', Referer: `https://y.qq.com/n/yqq/playsquare/${id}.html` } });
  const list = (body.cdlist || [])[0];
  if (body.code !== 0 || body.subcode !== 0 || !list) throw new Error('QQ 音乐歌单详情返回异常');
  const info = { id, name: list.dissname || '', img: list.logo || '', author: list.nickname || '', description: list.desc || '', playCount: formatCount(list.visitnum), total: Number(list.songnum) || 0 };
  const rows = (list.songlist || []).map(txRaw);
  return { playlist: info, ...listTracks(rows, rows.length, offset, limit) };
}
async function txSearchPlaylists(args) {
  const offset = Math.max(0, Number(args.offset) || 0), limit = Math.min(50, Math.max(1, Number(args.limit) || 20));
  const body = await json(`http://c.y.qq.com/soso/fcgi-bin/client_music_search_songlist?page_no=${Math.floor(offset / limit)}&num_per_page=${limit}&format=json&query=${e(args.query || '')}&remoteplace=txt.yqq.playlist&inCharset=utf8&outCharset=utf-8`, { headers: { Referer: 'http://y.qq.com/portal/search.html' } });
  if (body.code !== 0) throw new Error('QQ 音乐歌单搜索返回异常');
  const data = body.data || {};
  const rows = (data.list || []).map(item => ({ id: String(item.dissid), name: item.dissname || '', img: item.imgurl || '', author: (item.creator || {}).name || '', playCount: formatCount(item.listennum), description: item.introduction || '', total: Number(item.song_count) || 0 }));
  return pagePlaylists(rows, Number(data.sum) || offset + rows.length, offset, limit);
}
async function txHotSearch() {
  const payload = { comm: { ct: 24, cv: 0 }, hotkey: { module: 'music.musicsearch.HotkeyService', method: 'GetHotkeyForQQMusicPC', param: { searchid: '', remoteplace: 'txt.yqq.top', from: 'web', guid: '', uin: 0 } } };
  const body = await postJSON('https://u.y.qq.com/cgi-bin/musicu.fcg', payload);
  return { words: (((body.hotkey || {}).data || {}).vec_hotkey || []).map(item => item.query).filter(Boolean).slice(0, 20) };
}

// ---------------------------------------------------------------------------
// 酷狗
// ---------------------------------------------------------------------------
const KG_BOARDS = [['8888','TOP500'],['6666','飙升榜'],['59703','蜂鸟流行音乐榜'],['52144','抖音热歌榜'],['52767','快手热歌榜'],['24971','DJ热歌榜'],['23784','网络红歌榜'],['44412','说唱先锋榜'],['31308','内地榜'],['33160','电音榜'],['31313','香港地区榜'],['51341','民谣榜'],['54848','台湾地区榜'],['31310','欧美榜'],['33162','ACG新歌榜'],['31311','韩国榜'],['31312','日本榜'],['49225','80后热歌榜'],['49223','90后热歌榜'],['49224','00后热歌榜'],['33165','粤语金曲榜'],['33166','欧美金曲榜'],['33163','影视金曲榜'],['51340','伤感榜'],['35811','会员专享榜'],['37361','雷达榜'],['21101','分享榜'],['46910','综艺新歌榜'],['30972','酷狗音乐人原创榜'],['60170','闽南语榜'],['65234','儿歌榜'],['4681','美国BillBoard榜'],['25028','Beatport电子舞曲榜'],['4680','英国单曲榜'],['38623','韩国Melon音乐榜'],['42807','joox本地热歌榜'],['36107','小语种热歌榜'],['4673','日本公信榜'],['46868','日本SPACE SHOWER榜'],['42808','KKBOX风云榜'],['60171','越南语榜'],['60172','泰语榜'],['59895','R&B榜'],['59896','摇滚榜'],['59897','爵士榜'],['59898','乡村音乐榜'],['59900','纯音乐榜'],['59899','古典榜'],['22603','5sing音乐榜'],['21335','繁星音乐榜'],['33161','古风新歌榜']];
function kgQualities(audio = {}) {
  const output = {};
  if (audio.filesize && audio.filesize !== '0') output['128k'] = { hash: audio.hash };
  if (audio.filesize_320 && audio.filesize_320 !== '0') output['320k'] = { hash: audio.hash_320 };
  if (audio.filesize_flac && audio.filesize_flac !== '0') output.flac = { hash: audio.hash_flac };
  if (audio.filesize_high && audio.filesize_high !== '0') output.flac24bit = { hash: audio.hash_high };
  return output;
}
function kgCover(url) {
  const value = String(url || '').trim();
  if (!value) return '';
  return value.replace('{size}', '480');
}
function kgRaw(item, fallbackItem) {
  const audio = item.audio_info || {}, album = item.album_info || {};
  const rawCover = album.sizable_cover
    || item.trans_param?.union_cover
    || fallbackItem?.trans_param?.union_cover
    || fallbackItem?.sizable_cover
    || (Array.isArray(fallbackItem?.authors) && fallbackItem.authors[0]?.avatar)
    || '';
  return {
    name: item.songname || item.ori_audio_name || '', singer: decode(item.author_name || '').replace(/、/g, '、'), source: 'kg',
    songmid: String(audio.audio_id || ''), hash: audio.hash || '', albumName: album.album_name || '', albumId: String(album.album_id || ''),
    interval: mmss(Math.round((Number(audio.timelength) || 0) / 1000)),
    img: kgCover(rawCover), _types: kgQualities(audio),
  };
}
function kgFallback(item) {
  const filename = String(item.filename || ''), split = filename.indexOf(' - ');
  const singer = decode(item.singername || (split > 0 ? filename.slice(0, split) : '')).replace(/、/g, '、');
  const name = decode(item.songname || (split > 0 ? filename.slice(split + 3) : filename));
  const audio = {
    hash: item.hash, audio_id: item.audio_id, filesize: item.filesize,
    filesize_320: item['320filesize'] || item.filesize_320, hash_320: item['320hash'] || item.hash_320,
    filesize_flac: item.sqfilesize || item.filesize_flac, hash_flac: item.sqhash || item.hash_flac,
    filesize_high: item.filesize_high, hash_high: item.hash_high, timelength: (Number(item.duration) || 0) * 1000,
  };
  const rawCover = item.trans_param?.union_cover || item.sizable_cover || (Array.isArray(item.authors) && item.authors[0]?.avatar) || '';
  return { name, singer, source: 'kg', songmid: String(item.audio_id || ''), hash: item.hash || '', albumName: item.album_name || '', albumId: String(item.album_id || ''), interval: mmss(Number(item.duration) || 0), img: kgCover(rawCover), _types: kgQualities(audio) };
}
async function kgAudio(items) {
  const valid = items.filter(item => item && item.hash);
  if (!valid.length) return items.map(kgFallback);
  const output = [];
  for (let index = 0; index < valid.length; index += 100) {
    const batch = valid.slice(index, index + 100);
    const payload = { area_code: '1', show_privilege: 1, show_album_info: '1', is_publish: '', appid: 1005, clientver: 11451, mid: '1', dfid: '-', clienttime: Date.now(), key: 'OIlwieks28dk2k092lksi2UIkp', fields: 'album_info,author_name,audio_info,ori_audio_name,base,songname,classification,trans_param', data: batch.map(item => ({ hash: item.hash })) };
    try {
      const body = await postJSON('http://gateway.kugou.com/v3/album_audio/audio', payload, { 'KG-THash': '13a3164', 'KG-RC': '1', 'KG-Fake': '0', 'KG-RF': '00869891', 'User-Agent': 'Android712-AndroidPhone-11451-376-0-FeeCacheUpdate-wifi', 'x-router': 'kmr.service.kugou.com' });
      if (body.status === 1 && Array.isArray(body.data)) {
        for (let i = 0; i < batch.length; i++) {
          const entry = body.data[i];
          const matched = Array.isArray(entry) ? entry[0] : entry;
          if (matched && matched.audio_info && matched.audio_info.audio_id) {
            output.push(kgRaw(matched, batch[i]));
          } else {
            output.push(kgFallback(batch[i]));
          }
        }
        continue;
      }
    } catch {
      // Fall through to the raw special fields below.
    }
    output.push(...batch.map(kgFallback));
  }
  return output;
}
function kgArray(html, prefix) {
  const start = html.indexOf(prefix);
  if (start < 0) return null;
  let index = html.indexOf('[', start + prefix.length);
  if (index < 0) return null;
  const begin = index;
  let depth = 0;
  for (; index < html.length; index++) {
    const char = html[index];
    if (char === '[') depth++;
    else if (char === ']') {
      depth--;
      if (depth === 0) {
        try { return JSON.parse(html.slice(begin, index + 1)); } catch { return null; }
      }
    }
  }
  return null;
}
const kgBoards = async () => KG_BOARDS.map(([id, name]) => ({ id, name }));
async function kgBoardTracks(args) {
  const offset = Math.max(0, Number(args.offset) || 0), limit = Math.min(100, Math.max(1, Number(args.limit) || 50));
  const body = await json(`http://mobilecdnbj.kugou.com/api/v3/rank/song?version=9108&ranktype=1&plat=0&pagesize=${limit}&area_code=1&page=${Math.floor(offset / limit) + 1}&rankid=${e(args.boardId)}&with_res_tag=0&show_portrait_mv=1`);
  if (body.errcode !== 0 || !body.data) throw new Error('酷狗榜单接口返回异常');
  const rows = await kgAudio(body.data.info || []);
  return pageTracks(rows, Number(body.data.total) || rows.length, offset, limit);
}
const kgTags = async () => ({ groups: [], hot: [] });
async function kgPlaylists(args) {
  const offset = Math.max(0, Number(args.offset) || 0), limit = 30;
  const page = Math.floor(offset / limit) + 1;
  const body = await json(`https://m.kugou.com/plist/index&json=true&page=${page}`);
  const list = ((body.plist || {}).list) || {};
  const rows = (list.info || []).map(item => ({
    id: String(item.specialid), name: item.specialname || '', img: item.imgurl || '',
    author: item.nickname || '', playCount: formatCount(item.playcount), description: item.intro || '', total: Number(item.songcount) || 0,
  }));
  return { playlists: rows, more: rows.length >= limit, nextOffset: offset + rows.length, total: Number(list.total) || offset + rows.length };
}
async function kgPlaylistDetail(args) {
  const offset = Math.max(0, Number(args.offset) || 0), limit = Math.min(100, Math.max(1, Number(args.limit) || 50));
  const id = String(args.id || '').replace(/^id_/, '');
  const { info, rows } = await cached(`kg-detail-${id}`, async () => {
    const [detail, html] = await Promise.all([
      json(`http://mobilecdnbj.kugou.com/api/v5/special/info?specialid=${e(id)}`),
      text(`http://www2.kugou.kugou.com/yueku/v9/special/single/${e(id)}-5-9999.html`, { headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 9_1 like Mac OS X) AppleWebKit/601.1.46 (KHTML, like Gecko) Version/9.0 Mobile/13B143 Safari/601.1' } }),
    ]);
    if (!detail.data) throw new Error('酷狗歌单详情返回异常');
    const raw = kgArray(html, 'global.data = ') || [];
    const tracks = await kgAudio(raw);
    const info = { id, name: detail.data.specialname || '', img: (detail.data.imgurl || '').replace('{size}', '480'), author: detail.data.nickname || '', description: detail.data.intro || '', playCount: formatCount(detail.data.playcount), total: Number(detail.data.songcount) || tracks.length };
    return { info, rows: tracks };
  });
  return { playlist: info, ...listTracks(rows, rows.length, offset, limit) };
}
async function kgSearchPlaylists(args) {
  const offset = Math.max(0, Number(args.offset) || 0), limit = Math.min(50, Math.max(1, Number(args.limit) || 20));
  const body = await json(`http://msearchretry.kugou.com/api/v3/search/special?keyword=${e(args.query || '')}&page=${Math.floor(offset / limit) + 1}&pagesize=${limit}&showtype=10&filter=0&version=7910&sver=2`);
  if (body.errcode !== 0 || !body.data) throw new Error('酷狗歌单搜索返回异常');
  const rows = (body.data.info || []).map(item => ({ id: `id_${item.specialid}`, name: item.specialname || '', img: item.imgurl || '', author: item.nickname || '', playCount: formatCount(item.playcount), description: item.intro || '', total: Number(item.songcount) || 0 }));
  return pagePlaylists(rows, Number(body.data.total) || offset + rows.length, offset, limit);
}

// ---------------------------------------------------------------------------
// 咪咕
// ---------------------------------------------------------------------------
const MG_BOARDS = [['27553319','咪咕尖叫新歌榜'],['27186466','咪咕尖叫热歌榜'],['27553408','咪咕尖叫原创榜'],['23189800','咪咕港台榜'],['23189399','咪咕内地榜'],['19190036','咪咕欧美榜'],['23189813','咪咕日韩榜'],['23190126','咪咕彩铃榜'],['15140045','咪咕KTV榜'],['15140034','咪咕网络榜'],['23217754','MV榜'],['23218151','新专辑榜'],['21958042','iTunes榜'],['21975570','billboard榜'],['22272815','台湾Hito中文榜'],['22272904','中国TOP排行榜'],['22272943','韩国Melon榜'],['22273437','英国UK榜']];
const MG_HEADERS = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36', Referer: 'https://m.music.migu.cn/' };
function mgQualities(formats) {
  const output = {};
  for (const format of formats || []) {
    const type = { PQ: '128k', HQ: '320k', SQ: 'flac', ZQ: 'flac24bit', ZQ24: 'flac24bit' }[format.formatType];
    if (type) output[type] = {};
  }
  return output;
}
function mgImage(url) {
  const value = String(url || '').trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith('//')) return `https:${value}`;
  return `https://d.musicapp.migu.cn${value.startsWith('/') ? '' : '/'}${value}`;
}
function mgRaw(item) {
  const rawImg = (item.albumImgs || []).length
    ? (item.albumImgs[item.albumImgs.length - 1]?.img || item.albumImgs[0]?.img || '')
    : (item.img3 || item.img2 || item.img1 || '');
  return {
    name: item.songName || item.name || '', singer: (item.singerList || item.artists || []).map(artist => artist.name).filter(Boolean).join('、'),
    source: 'mg', songmid: String(item.songId || ''), copyrightId: String(item.copyrightId || ''),
    albumName: item.album || '', albumId: String(item.albumId || ''),
    interval: /^\d\d:\d\d$/.test(String(item.length || '')) ? item.length : mmss(Number(item.duration) || 0),
    img: mgImage(rawImg),
    lrcUrl: item.lrcUrl || '', mrcUrl: item.mrcUrl || '', trcUrl: item.trcUrl || '',
    _types: mgQualities(item.newRateFormats || item.audioFormats),
  };
}
async function mgResources(ids) {
  if (!ids.length) return [];
  const output = [];
  for (let index = 0; index < ids.length; index += 100) {
    const body = await postForm('https://c.musicapp.migu.cn/MIGUM2.0/v1.0/content/resourceinfo.do?resourceType=2', { resourceId: ids.slice(index, index + 100).join('|') }, MG_HEADERS);
    if (body.code !== '000000') throw new Error('咪咕歌曲信息返回异常');
    output.push(...(body.resource || []).map(mgRaw));
  }
  return output;
}
const mgBoards = async () => MG_BOARDS.map(([id, name]) => ({ id, name }));
async function mgBoardTracks(args) {
  const offset = Math.max(0, Number(args.offset) || 0), limit = Math.min(100, Math.max(1, Number(args.limit) || 50));
  const body = await json(`https://app.c.nf.migu.cn/MIGUM2.0/v1.0/content/querycontentbyId.do?columnId=${e(args.boardId)}&needAll=0`, { headers: MG_HEADERS });
  if (body.code !== '000000') throw new Error('咪咕榜单接口返回异常');
  const contents = ((body.columnInfo || {}).contents) || [];
  const ids = contents.map(entry => (entry.objectInfo || {}).songId).filter(Boolean);
  let rows = await mgResources(ids);
  if (!rows.length) rows = contents.map(entry => mgRaw(entry.objectInfo || {})).filter(item => item.songmid);
  return listTracks(rows, rows.length, offset, limit);
}
async function mgTags() {
  const body = await json('https://app.c.nf.migu.cn/pc/v1.0/template/musiclistplaza-taglist/release', { headers: MG_HEADERS });
  if (body.code !== '000000' || !Array.isArray(body.data)) throw new Error('咪咕标签返回异常');
  const data = body.data || [];
  const hot = ((data[0] || {}).content || []).map(entry => ({ id: (entry.texts || [])[1], name: (entry.texts || [])[0] })).filter(tag => tag.id);
  const groups = data.slice(1).map(group => ({ name: ((group.header || {}).title) || '分类', tags: (group.content || []).map(entry => ({ id: (entry.texts || [])[1], name: (entry.texts || [])[0] })).filter(tag => tag.id) })).filter(group => group.tags.length);
  return { groups, hot };
}
function mgPlaylistRows(node) {
  const rows = [], seen = new Set();
  const walk = value => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) { value.forEach(walk); return; }
    const log = value.logEvent || {}, isPlaylist = (value.resType === '2021' && value.resId) || (log.contentType === '2021' && log.contentId);
    if (isPlaylist) {
      const id = String(value.resId || log.contentId), name = value.txt || value.title || log.contentName || '';
      if (id && name && !seen.has(id)) {
        seen.add(id);
        rows.push({ id, name, img: value.img || value.imageUrl || '', author: '', playCount: (value.barList && value.barList[0] && value.barList[0].title) || '', description: value.txt2 || '', total: Number(value.contentCount) || 0 });
      }
      return;
    }
    Object.values(value).forEach(walk);
  };
  walk(node);
  return rows;
}
async function mgPlaylists(args) {
  const offset = Math.max(0, Number(args.offset) || 0), limit = Math.min(50, Math.max(1, Number(args.limit) || 30));
  const page = Math.floor(offset / limit) + 1;
  const tagId = String(args.tagId || '');
  const url = tagId
    ? `https://app.c.nf.migu.cn/pc/v1.0/template/musiclistplaza-listbytag/release?pageNumber=${page}&templateVersion=2&tagId=${e(tagId)}`
    : `https://app.c.nf.migu.cn/pc/bmw/page-data/playlist-square-recommend/v1.0?templateVersion=2&pageNo=${page}`;
  const body = await json(url, { headers: MG_HEADERS });
  if (body.code !== '000000') throw new Error('咪咕歌单接口返回异常');
  const rows = mgPlaylistRows(body.data || {});
  return { playlists: rows.slice(0, limit), more: rows.length >= limit, nextOffset: offset + limit, total: offset + rows.length };
}
async function mgPlaylistDetail(args) {
  const offset = Math.max(0, Number(args.offset) || 0), limit = Math.min(100, Math.max(1, Number(args.limit) || 50));
  const id = String(args.id || '');
  const [info, songs] = await Promise.all([
    json(`https://c.musicapp.migu.cn/MIGUM3.0/resource/playlist/v2.0?playlistId=${e(id)}`, { headers: MG_HEADERS }),
    json(`https://app.c.nf.migu.cn/MIGUM3.0/resource/playlist/song/v2.0?pageNo=${Math.floor(offset / limit) + 1}&pageSize=${limit}&playlistId=${e(id)}`, { headers: MG_HEADERS }),
  ]);
  if (info.code !== '000000' || songs.code !== '000000') throw new Error('咪咕歌单详情返回异常');
  const data = info.data || {};
  const playlist = { id, name: data.title || '', img: mgImage(((data.imgItem || {}).img) || ''), author: data.ownerName || '', description: data.summary || '', playCount: formatCount(((data.opNumItem || {}).playNum) || 0), total: Number((songs.data || {}).totalCount) || 0 };
  const rows = ((songs.data || {}).songList || []).map(mgRaw);
  return { playlist, ...pageTracks(rows, playlist.total || rows.length, offset, limit) };
}
async function mgSearchPlaylists(args) {
  const offset = Math.max(0, Number(args.offset) || 0), limit = Math.min(50, Math.max(1, Number(args.limit) || 20));
  const query = String(args.query || ''), time = String(Date.now()), deviceId = '963B7AA0D21511ED807EE5846EC87D20';
  const sign = host.crypto.md5(`${query}6cdc72a439cef99a3418d2a78aa28c73yyapp2d16148780a1dcc7408e06336b98cfd50${deviceId}${time}`);
  const switchValue = e(JSON.stringify({ song: 0, album: 0, singer: 0, tagSong: 0, mvSong: 0, bestShow: 0, songlist: 1, lyricSong: 0 }));
  const body = await json(`https://jadeite.migu.cn/music_search/v3/search/searchAll?isCorrect=1&isCopyright=1&searchSwitch=${switchValue}&pageSize=${limit}&text=${e(query)}&pageNo=${Math.floor(offset / limit) + 1}&sort=0&sid=USS`, { headers: { uiVersion: 'A_music_3.6.1', deviceId, timestamp: time, sign, channel: '0146921', 'User-Agent': webUA } });
  if (body.code !== '000000' || !body.songListResultData) throw new Error('咪咕歌单搜索返回异常');
  const result = body.songListResultData || {};
  const rows = (result.result || []).filter(item => item.id).map(item => ({ id: String(item.id), name: item.name || '', img: item.musicListPicUrl || '', author: item.userName || '', playCount: formatCount(item.playNum), description: '', total: Number(item.musicNum) || 0 }));
  const total = Number(result.totalCount) || offset + rows.length;
  return { playlists: rows, more: offset + rows.length < total, nextOffset: offset + rows.length, total };
}
async function mgHotSearch() {
  const body = await json('http://jadeite.migu.cn:7090/music_search/v3/search/hotword', { headers: { 'User-Agent': webUA } });
  const words = ((((body.data || {}).hotwords) || [])[0] || {}).hotwordList || [];
  return { words: words.filter(item => item.resourceType === 'song').map(item => item.word).filter(Boolean).slice(0, 20) };
}

// ---------------------------------------------------------------------------
// 歌曲搜索（保持既有五渠道行为）
// ---------------------------------------------------------------------------
async function wy(query, offset, limit) {
  let body = null;
  let lastError = null;
  try {
    const path = '/api/cloudsearch/pc', params = { s: query, type: 1, limit, offset, total: offset === 0 };
    const bodyText = JSON.stringify(params), digest = host.crypto.md5(`nobody${path}use${bodyText}md5forencrypt`);
    const encrypted = host.crypto.aesEcbEncrypt('e82ckenh8dichen8', `${path}-36cd479b6b5-${bodyText}-36cd479b6b5-${digest}`);
    const res = await json('https://interface.music.163.com/eapi/cloudsearch/pc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://music.163.com', Referer: 'https://music.163.com/', 'User-Agent': 'NeteaseMusic 9.0.90/5038 (iPhone; iOS 16.2; zh_CN)' },
      body: `params=${encrypted.toUpperCase()}`,
    });
    if (res && res.code === 200 && res.result) body = res;
    else lastError = new Error(`网易云搜索失败：${String(res?.code ?? '响应格式无效')}`);
  } catch (err) {
    lastError = err;
  }
  if (!body) {
    const res = await json('https://music.163.com/api/cloudsearch/pc', {
      method: 'POST',
      headers: { ...WY_HEADERS, 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': webUA },
      body: `s=${e(query)}&type=1&limit=${limit}&offset=${offset}&total=${offset === 0 ? 'true' : 'false'}`,
    });
    if (res && res.code === 200 && res.result) body = res;
    else throw lastError || new Error(`网易云搜索失败：${String(res?.code ?? '响应格式无效')}`);
  }
  const songs = Array.isArray(body.result.songs) ? body.result.songs : [];
  const rows = songs.map(song => ({
    name: song.name, singer: (song.ar || []).map(artist => artist.name).join('、'), source: 'wy', songmid: String(song.id),
    albumName: song.al?.name, albumId: song.al?.id, img: String(song.al?.picUrl || '').replace(/^http:\/\//, 'https://'), interval: mmss(song.dt / 1000),
    _types: types([['128k', song.l], ['320k', song.h], ['flac', song.sq], ['flac24bit', song.hr]]),
  }));
  return result(rows, body.result.songCount ?? rows.length, offset, limit);
}
function qqSign(text) {
  const hash = host.crypto.sha1(text), pick = indexes => indexes.map(index => hash[index]).join('');
  const scramble = [89,39,179,150,218,82,58,252,177,52,186,123,120,64,242,133,143,161,121,179];
  const middle = btoa(scramble.map((value, index) => String.fromCharCode(value ^ parseInt(hash.slice(index * 2, index * 2 + 2), 16))).join('')).replace(/[\\/+=]/g, '');
  return `zzc${pick([23,14,6,36,16,40,7,19])}${middle}${pick([16,1,32,12,19,27,8,5])}`.toLowerCase();
}
async function tx(query, offset, limit) {
  const payload = { comm: { ct: '19', cv: '2151', uin: '0', tmeAppID: 'qqmusic', tmeLoginType: 0 }, 'music.search.SearchCgiService': { module: 'music.search.SearchCgiService', method: 'DoSearchForQQMusicDesktop', param: { grp: 1, num_per_page: limit, page_num: Math.floor(offset / limit) + 1, query, remoteplace: 'txt.newclient.top', search_type: 0, searchid: `${Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('').toUpperCase()}00000` } } };
  const body = await postJSON(`https://u.y.qq.com/cgi-bin/musics.fcg?sign=${qqSign(JSON.stringify(payload))}`, payload, { 'User-Agent': 'QQMusic 14090508(android 12)' });
  const response = body['music.search.SearchCgiService'] || body.req;
  if (body.code !== 0 || response?.code !== 0 || !Array.isArray(response.data?.body?.song?.list)) throw new Error(`QQ 音乐搜索失败：${String(response?.code ?? body.code ?? '响应格式无效')}`);
  const songs = response.data.body.song.list;
  const rows = songs.map(song => ({
    name: song.title || song.name, singer: (song.singer || []).map(artist => artist.name).join('、'), source: 'tx',
    songmid: song.mid, songId: song.id, strMediaMid: song.file?.media_mid, albumMid: song.album?.mid, albumId: song.album?.mid,
    albumName: song.album?.name, interval: mmss(song.interval), img: song.album?.mid ? `https://y.gtimg.cn/music/photo_new/T002R500x500M000${song.album.mid}.jpg` : '',
    _types: types([['128k', song.file?.size_128mp3], ['320k', song.file?.size_320mp3], ['flac', song.file?.size_flac], ['flac24bit', song.file?.size_hires]]),
  }));
  return result(rows, response.data.meta?.sum, offset, limit);
}
async function kw(query, offset, limit) {
  const body = await json(`https://search.kuwo.cn/r.s?client=kt&all=${e(query)}&pn=${Math.floor(offset / limit)}&rn=${limit}&uid=794762570&ver=kwplayer_ar_9.2.2.1&vipver=1&show_copyright_off=1&newver=1&ft=music&cluster=0&strategy=2012&encoding=utf8&rformat=json&vermerge=1&mobi=1&issubtitle=1`);
  if (!Array.isArray(body.abslist)) throw new Error('酷我搜索返回格式无效');
  const rows = body.abslist.map(song => ({
    name: song.SONGNAME || song.NAME, singer: song.ARTIST, source: 'kw', songmid: String(song.MUSICRID || '').replace('MUSIC_', ''),
    albumName: song.ALBUM, albumId: song.ALBUMID, interval: mmss(song.DURATION),
    img: song.web_albumpic_short ? `https://img4.kuwo.cn/star/albumcover/${song.web_albumpic_short}` : '',
    _types: types([['128k', /bitrate:128,/.test(song.N_MINFO)], ['320k', /bitrate:320,/.test(song.N_MINFO)], ['flac', /bitrate:2000,/.test(song.N_MINFO)], ['flac24bit', /bitrate:4000,/.test(song.N_MINFO)]]),
  }));
  return result(rows, body.TOTAL, offset, limit);
}
async function kg(query, offset, limit) {
  const body = await json(`https://songsearch.kugou.com/song_search_v2?keyword=${e(query)}&page=${Math.floor(offset / limit) + 1}&pagesize=${limit}&userid=0&clientver=&platform=WebFilter&filter=2&iscorrection=1&privilege_filter=0&area_code=1`);
  if (body.error_code !== 0 || !Array.isArray(body.data?.lists)) throw new Error(`酷狗搜索失败：${String(body.error_code ?? '响应格式无效')}`);
  const rows = body.data.lists.map(song => ({
    name: `${decode(song.OriSongName || song.SongName)}${song.Suffix ? ` ${decode(song.Suffix)}` : ''}`, singer: (song.Singers || []).map(artist => artist.name).join('、') || song.SingerName,
    source: 'kg', songmid: song.Audioid, hash: song.FileHash, albumId: song.AlbumID, albumName: song.AlbumName, interval: mmss(song.Duration),
    img: (song.Image || '').replace('{size}', '500'),
    _types: types([['128k', song.FileSize, { hash: song.FileHash }], ['320k', song.HQFileSize, { hash: song.HQFileHash }], ['flac', song.SQFileSize, { hash: song.SQFileHash }], ['flac24bit', song.ResFileSize, { hash: song.ResFileHash }]]),
  }));
  return result(rows, body.data.total, offset, limit);
}
async function mg(query, offset, limit) {
  const time = String(Date.now()), deviceId = '963B7AA0D21511ED807EE5846EC87D20';
  const sign = host.crypto.md5(`${query}6cdc72a439cef99a3418d2a78aa28c73yyapp2d16148780a1dcc7408e06336b98cfd50${deviceId}${time}`);
  const body = await json(`https://jadeite.migu.cn/music_search/v3/search/searchAll?isCorrect=0&isCopyright=1&searchSwitch=${e(JSON.stringify({ song: 1, album: 0, singer: 0, tagSong: 1, mvSong: 0, bestShow: 1, songlist: 0, lyricSong: 0 }))}&pageSize=${limit}&text=${e(query)}&pageNo=${Math.floor(offset / limit) + 1}&sort=0&sid=USS`, { headers: { uiVersion: 'A_music_3.6.1', deviceId, timestamp: time, sign, channel: '0146921' } });
  if (String(body.code) !== '000000' || !Array.isArray(body.songResultData?.resultList)) throw new Error(`咪咕搜索失败：${String(body.info || body.code || '响应格式无效')}`);
  const songs = body.songResultData.resultList.flat().filter(song => song.songId && song.copyrightId);
  const rows = songs.map(song => {
    let img = song.img3 || song.img2 || song.img1 || '';
    if (img && !/^https?:/.test(img)) img = `https://d.musicapp.migu.cn${img}`;
    return {
      name: song.name, singer: (song.singerList || []).map(artist => artist.name).join('、'), source: 'mg', songmid: song.songId,
      copyrightId: song.copyrightId, albumName: song.album, albumId: song.albumId, interval: mmss(song.duration), img,
      lrcUrl: song.lrcUrl, mrcUrl: song.mrcurl, trcUrl: song.trcUrl, _types: mgQualities(song.audioFormats),
    };
  });
  return result(rows, body.songResultData.totalCount, offset, limit);
}
async function search(args) {
  const query = String(args.query || '').trim(), offset = Math.max(0, Number(args.offset) || 0), limit = 20;
  if (!query) return { tracks: [], more: false };
  const reader = { wy, tx, kw, kg, mg }[args.channel];
  if (!reader) throw new Error('暂不支持此渠道的曲库');
  return reader(query, offset, limit);
}

async function wyHotSearch() {
  const body = await json('https://music.163.com/api/search/hot?type=1111', { headers: { Referer: 'https://music.163.com/' } });
  const words = ((body.result || {}).hots || []).map(item => item.first).filter(Boolean).slice(0, 20);
  return { words };
}
async function kgHotSearch() {
  const body = await json('http://msearchcdn.kugou.com/api/v3/search/hot?format=json&plat=0&count=20');
  const words = ((body.data || {}).info || []).map(item => item.keyword).filter(Boolean).slice(0, 20);
  return { words };
}

async function txLyrics(info) {
  const mid = String(info.songmid || '').trim();
  if (!mid) return { lrc: '' };
  try {
    const payload = {
      comm: { ct: '19', cv: '1859', uin: '0' },
      req: {
        method: 'GetPlayLyricInfo',
        module: 'music.musichallSong.PlayLyricInfo',
        param: { songMID: mid, trans: 1, roma: 0, crypt: 0, lrc_t: 0, qrc: 0 },
      },
    };
    const body = await postJSON('https://u.y.qq.com/cgi-bin/musicu.fcg', payload, { Referer: 'https://y.qq.com/' });
    const data = (body.req || {}).data || {};
    const lrc = cleanLrc(base64UTF8(data.lyric));
    if (lrc) return { lrc, translation: cleanTranslation(base64UTF8(data.trans)) };
  } catch { /* Fall back to legacy fcg_query_lyric_new endpoint below. */ }
  try {
    const body = await json(`https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=${e(mid)}&g_tk=5381&format=json&inCharset=utf8&outCharset=utf-8&nobase64=1`, { headers: { Referer: 'https://y.qq.com/' } });
    const lrc = cleanLrc(body.lyric || '');
    if (lrc) return { lrc, translation: cleanTranslation(body.trans || '') };
  } catch { /* Ignore and let upper fallback layers try. */ }
  return { lrc: '' };
}

function kwParseLines(rawList) {
  const lines = [];
  for (const row of rawList || []) {
    const sec = Number(row.time);
    if (!Number.isFinite(sec)) continue;
    const start = Math.max(0, sec * 1000);
    const lineText = decode(row.lineLyric).trim();
    if (lines.length && Math.abs(lines[lines.length - 1].start - start) < 10 && !lines[lines.length - 1].translation && lineText && lineText !== '//') {
      lines[lines.length - 1].translation = lineText;
    } else {
      lines.push({ start, text: lineText, translation: '' });
    }
  }
  return lines;
}

async function kwLyrics(info) {
  const id = String(info.songmid || '').trim();
  if (!id) return { lrc: '' };
  try {
    const body = await json(`https://kuwo.cn/openapi/v1/www/lyric/getlyric?musicId=${e(id)}`, { headers: { Referer: 'https://kuwo.cn/' } });
    const lines = kwParseLines(body.data?.lrclist);
    if (lines.length) return { lines };
  } catch { /* Fall back to mobile endpoint below. */ }
  try {
    const body = await json(`https://m.kuwo.cn/newh5/singles/songinfoandlrc?musicId=${e(id)}`);
    const lines = kwParseLines(body.data?.lrclist);
    if (lines.length) return { lines };
  } catch { /* Ignore and let upper fallback layers try. */ }
  return { lrc: '' };
}

async function kgLyrics(info) {
  const types = info._types || {};
  const hash = String(info.hash || types['128k']?.hash || types['320k']?.hash || types.flac?.hash || types.flac24bit?.hash || '').trim();
  const duration = Math.max(0, Math.round(intervalSeconds(info.interval) * 1000));
  const keyword = [info.singer, info.name].filter(Boolean).join(' - ').trim();
  let candidates = [];
  if (hash) {
    try {
      const body = await json(`https://krcs.kugou.com/search?ver=1&man=yes&client=mobi&keyword=&duration=${duration}&hash=${e(hash)}`);
      candidates = body.candidates || [];
    } catch { /* Retry with keyword below. */ }
  }
  if (!candidates.length && keyword) {
    try {
      const body = await json(`https://krcs.kugou.com/search?ver=1&man=yes&client=mobi&keyword=${e(keyword)}&duration=${duration}&hash=`);
      candidates = body.candidates || [];
    } catch { /* Ignore and let upper fallback layers try. */ }
  }
  const top = candidates.find(item => item.id && item.accesskey);
  if (!top) return { lrc: '' };
  try {
    const body = await json(`https://lyrics.kugou.com/download?ver=1&client=pc&id=${e(top.id)}&accesskey=${e(top.accesskey)}&fmt=lrc&charset=utf8`);
    const lrc = cleanLrc(base64UTF8(body.content));
    if (lrc) return { lrc };
  } catch { /* Ignore and let upper fallback layers try. */ }
  return { lrc: '' };
}

async function mgLyrics(info) {
  let lrcUrl = String(info.lrcUrl || '').trim();
  let trcUrl = String(info.trcUrl || '').trim();
  if (!lrcUrl && info.songmid) {
    try {
      const refreshed = await mgResources([String(info.songmid)]);
      if (refreshed.length) {
        lrcUrl = String(refreshed[0].lrcUrl || '').trim();
        trcUrl = trcUrl || String(refreshed[0].trcUrl || '').trim();
      }
    } catch { /* Ignore lookup error. */ }
  }
  if (!lrcUrl) return { lrc: '' };
  const lrc = cleanLrc(await text(lrcUrl));
  let translation = '';
  if (trcUrl) {
    try { translation = cleanTranslation(await text(trcUrl)); } catch { /* Translation is optional. */ }
  }
  return { lrc, translation };
}

async function lyrics(args, info) {
  if (args.channel === 'wy') {
    if (!info.songmid) return { lrc: '' };
    const body = await json(`https://music.163.com/api/song/lyric?id=${e(info.songmid)}&lv=1&tv=-1`);
    return { lrc: cleanLrc(body.lrc?.lyric || ''), translation: cleanTranslation(body.tlyric?.lyric || '') };
  }
  if (args.channel === 'tx') return txLyrics(info);
  if (args.channel === 'kw') return kwLyrics(info);
  if (args.channel === 'kg') return kgLyrics(info);
  if (args.channel === 'mg') return mgLyrics(info);
  return { lrc: '' };
}

// ---------------------------------------------------------------------------
// 导出
// ---------------------------------------------------------------------------
const handlers = {
  kw: { boards: kwBoards, boardTracks: kwBoardTracks, tags: kwTags, playlists: kwPlaylists, playlistDetail: kwPlaylistDetail, searchPlaylists: kwSearchPlaylists, hotSearch: kwHotSearch },
  wy: { boards: wyBoards, boardTracks: wyBoardTracks, tags: wyTags, playlists: wyPlaylists, playlistDetail: wyPlaylistDetail, searchPlaylists: wySearchPlaylists, hotSearch: wyHotSearch },
  tx: { boards: txBoards, boardTracks: txBoardTracks, tags: txTags, playlists: txPlaylists, playlistDetail: txPlaylistDetail, searchPlaylists: txSearchPlaylists, hotSearch: txHotSearch },
  kg: { boards: kgBoards, boardTracks: kgBoardTracks, tags: kgTags, playlists: kgPlaylists, playlistDetail: kgPlaylistDetail, searchPlaylists: kgSearchPlaylists, hotSearch: kgHotSearch },
  mg: { boards: mgBoards, boardTracks: mgBoardTracks, tags: mgTags, playlists: mgPlaylists, playlistDetail: mgPlaylistDetail, searchPlaylists: mgSearchPlaylists, hotSearch: mgHotSearch },
};
function handler(channel) {
  const value = handlers[channel];
  if (!value) throw new Error('暂不支持此渠道的曲库');
  return value;
}
const leaderboards = async args => ({ boards: await handler(args.channel).boards(), source: args.channel });
const boardTracks = async args => handler(args.channel).boardTracks(args);
const playlistTags = async args => handler(args.channel).tags();
const playlists = async args => handler(args.channel).playlists(args);
const playlistDetail = async args => handler(args.channel).playlistDetail(args);
const searchPlaylists = async args => handler(args.channel).searchPlaylists(args);
const hotSearch = async args => handler(args.channel).hotSearch();

module.exports = { search, lyrics, leaderboards, boardTracks, tags: playlistTags, playlists, playlistDetail, searchPlaylists, hotSearch };

'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const on = (channel) => (cb) => {
  const h = (_e, data) => cb(data);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
};

contextBridge.exposeInMainWorld('hx', {
  win: {
    minimize: () => ipcRenderer.invoke('win:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('win:toggleMaximize'),
    close: () => ipcRenderer.invoke('win:close'),
    onState: on('win:state')
  },
  weather: () => ipcRenderer.invoke('weather:get'),
  imgw: () => ipcRenderer.invoke('imgw:get'),
  rates: () => ipcRenderer.invoke('rates:get'),
  cve: (force, days) => ipcRenderer.invoke('cve:get', !!force, days),
  onQuake: on('quake:state'),
  quakeToggle: () => ipcRenderer.invoke('quake:toggle'),
  ip: () => ipcRenderer.invoke('ip:get'),
  rss: {
    get: (force) => ipcRenderer.invoke('rss:get', !!force),
    editFeeds: () => ipcRenderer.invoke('rss:editFeeds'),
    onUpdate: on('rss:update'),
    onStatus: on('rss:status')
  },
  notes: {
    list: () => ipcRenderer.invoke('notes:list'),
    save: (id, body) => ipcRenderer.invoke('notes:save', id, body),
    create: (folder) => ipcRenderer.invoke('notes:create', folder || ''),
    importNotes: (src) => ipcRenderer.invoke('notes:import', src || null),
    saveImage: (id, bytes, mime) => ipcRenderer.invoke('notes:saveImage', id, bytes, mime),
    remove: (id) => ipcRenderer.invoke('notes:delete', id),
    openDir: () => ipcRenderer.invoke('notes:openDir')
  },
  speed: {
    start: () => ipcRenderer.invoke('speed:start'),
    cancel: () => ipcRenderer.invoke('speed:cancel'),
    onProgress: on('speed:progress'),
    onTrigger: on('speed:trigger')
  },
  sys: { onStats: on('sys:stats') },
  launcher: {
    list: () => ipcRenderer.invoke('launcher:list'),
    launch: (id) => ipcRenderer.invoke('launcher:launch', id),
    save: (item) => ipcRenderer.invoke('launcher:save', item),
    pick: () => ipcRenderer.invoke('launcher:pick'),
    menu: (id) => ipcRenderer.invoke('launcher:menu', id),
    move: (id, d) => ipcRenderer.invoke('launcher:move', id, d),
    remove: (id) => ipcRenderer.invoke('launcher:remove', id),
    reorder: (ids) => ipcRenderer.invoke('launcher:reorder', ids),
    onEdit: on('launcher:edit'),
    onChanged: on('launcher:changed'),
    pathForFile: (file) => { try { return webUtils.getPathForFile(file); } catch { return ''; } }
  },
  ssh: {
    sessions: () => ipcRenderer.invoke('ssh:sessions'),
    save: (s, secret) => ipcRenderer.invoke('ssh:save', s, secret),
    remove: (id) => ipcRenderer.invoke('ssh:delete', id),
    duplicate: (id) => ipcRenderer.invoke('ssh:duplicate', id),
    forget: (id) => ipcRenderer.invoke('ssh:forget', id),
    pickKey: () => ipcRenderer.invoke('ssh:pickKey'),
    encryption: () => ipcRenderer.invoke('ssh:encryption'),
    connect: (id, opts) => ipcRenderer.invoke('ssh:connect', id, opts),
    write: (connId, data) => ipcRenderer.send('ssh:write', connId, data),
    resize: (connId, cols, rows) => ipcRenderer.send('ssh:resize', connId, cols, rows),
    close: (connId) => ipcRenderer.invoke('ssh:close', connId),
    stats: (connId) => ipcRenderer.invoke('ssh:stats', connId),
    importSessions: (kind) => ipcRenderer.invoke('ssh:import', kind),
    onTunnels: on('ssh:tunnels'),
    onData: on('ssh:data'),
    onStatus: on('ssh:status'),
    onOpen: on('ssh:open')
  },
  sftp: {
    list: (c, d) => ipcRenderer.invoke('sftp:list', c, d),
    mkdir: (c, t) => ipcRenderer.invoke('sftp:mkdir', c, t),
    touch: (c, t) => ipcRenderer.invoke('sftp:touch', c, t),
    rename: (c, a, b) => ipcRenderer.invoke('sftp:rename', c, a, b),
    remove: (c, ts) => ipcRenderer.invoke('sftp:delete', c, ts),
    chmod: (c, ts, m) => ipcRenderer.invoke('sftp:chmod', c, ts, m),
    readText: (c, t) => ipcRenderer.invoke('sftp:readText', c, t),
    writeText: (c, t, x) => ipcRenderer.invoke('sftp:writeText', c, t, x),
    download: (c, rs, dir) => ipcRenderer.invoke('sftp:download', c, rs, dir),
    upload: (c, ls, dir) => ipcRenderer.invoke('sftp:upload', c, ls, dir),
    pickUpload: (folders) => ipcRenderer.invoke('sftp:pickUpload', !!folders),
    openExternal: (c, t) => ipcRenderer.invoke('sftp:openExternal', c, t),
    showLocal: (dir) => ipcRenderer.invoke('sftp:showLocal', dir),
    menu: (token, items) => ipcRenderer.invoke('sftp:menu', token, items),
    onProgress: on('sftp:progress'),
    onSynced: on('sftp:synced'),
    onMenu: on('sftp:menu-action')
  },
  pty: {
    shells: () => ipcRenderer.invoke('pty:shells'),
    spawn: (shellId, cols, rows) => ipcRenderer.invoke('pty:spawn', shellId, cols, rows),
    write: (id, data) => ipcRenderer.send('pty:write', id, data),
    resize: (id, cols, rows) => ipcRenderer.send('pty:resize', id, cols, rows),
    kill: (id) => ipcRenderer.invoke('pty:kill', id),
    onData: on('pty:data'),
    onExit: on('pty:exit')
  },
  snippets: {
    list: () => ipcRenderer.invoke('snippets:list'),
    save: (list) => ipcRenderer.invoke('snippets:save', list)
  },
  update: {
    get: () => ipcRenderer.invoke('update:get'),
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    config: (patch) => ipcRenderer.invoke('update:config', patch),
    onStatus: on('update:status')
  },
  cfg: {
    full: () => ipcRenderer.invoke('settings:full'),
    apply: (patch) => ipcRenderer.invoke('settings:apply', patch),
    geocode: (q) => ipcRenderer.invoke('settings:geocode', q),
    pickNotesDir: () => ipcRenderer.invoke('settings:pickNotesDir'),
    feeds: () => ipcRenderer.invoke('feeds:get'),
    saveFeeds: (c) => ipcRenderer.invoke('feeds:save', c),
    exportAll: () => ipcRenderer.invoke('config:export'),
    importAll: () => ipcRenderer.invoke('config:import'),
    onOpen: on('settings:open')
  },
  zoom: { set: (z) => ipcRenderer.invoke('zoom:set', z), onChanged: on('zoom:changed') },
  openExternal: (url) => ipcRenderer.invoke('open:external', url),
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (patch) => ipcRenderer.invoke('settings:set', patch),
    onChanged: on('settings:changed')
  }
});

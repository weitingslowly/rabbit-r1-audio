// Real Spotify on the R1: the official Spotify app plays, we drive it through
// the App Remote SDK (native SpotifyLink.java). This plugs into Antigravity's
// existing views (spotify_connecting → spotify_hub → track_list[source=spotify]
// → now_playing) without changing src/.

const SP_ART = { style: 'wave', bg: '#0b1912', fg: '#1db954', accent: '#86efac' };

const shorten = (t, n = 48) => {
  if (!t) return '';
  const one = String(t).replace(/\s+/g, ' ').trim();
  return one.length > n ? one.slice(0, n - 1) + '…' : one;
};

export function installSpotify({ os, audio, N, wake }) {
  if (!N || !N.spConnect) return;

  let status = 'idle'; // idle | connecting | connected | not_installed | error
  let reqSeq = 0;
  const pending = new Map(); // reqId -> view
  const artByImage = new Map(); // spotify image uri -> file:// path

  const artFor = (image, label) => {
    const a = { ...SP_ART, label: (label || 'SP').slice(0, 5).toUpperCase() };
    if (image && artByImage.has(image)) a.src = artByImage.get(image);
    else if (image && /^https?:/.test(image)) a.src = image;
    return a;
  };

  function browse(view, id, web) {
    if (web) return webBrowse(view, web);
    const req = `r${++reqSeq}`;
    pending.set(req, view);
    view.meta.loading = true;
    N.spBrowse(req, id || '');
  }

  const sectionCovers = new Map(); // section id -> image (cached for the session)
  const sectionSubs = new Map(); // section id -> "child · child · child"
  function fetchSectionCovers(items) {
    let delay = 0;
    for (const it of items) {
      if (it.image || !it.hasChildren) continue;
      if (sectionCovers.has(it.id)) {
        it.image = sectionCovers.get(it.id);
        if (!it.subtitle && sectionSubs.has(it.id)) it.subtitle = sectionSubs.get(it.id);
        continue;
      }
      const req = `c${++reqSeq}`;
      const holder = { coverFor: it };
      pending.set(req, holder);
      setTimeout(() => N.spBrowse(req, it.id), delay); // stagger to keep the UI smooth
      delay += 120;
    }
  }

  function openHub() {
    // replace the connecting screen with the hub
    if (os.currentView().id === 'spotify_connecting') os.viewStack.pop();
    const view = { id: 'spotify_hub', title: 'SPOTIFY', selectedIndex: 0, scrollOffset: 0, meta: { spItems: [] } };
    os.viewStack.push(view);
    browse(view, '');
    os._evaluateWifiPolicy();
    os._notify();
  }

  // ---- entering Spotify ----
  os.enterSpotify = () => {
    os.wifiCountdown = 0;
    if (os.wifiState !== 'ON') {
      os.wifiState = 'ON';
      N.setWifi(true);
      os.log('WIFI', 'Wi-Fi enable (entering Spotify)');
    }
    if (status === 'connected') return openHub();
    os.pushView({ id: 'spotify_connecting', title: 'SPOTIFY', meta: { startedAt: performance.now() } });
    status = 'connecting';
    N.spConnect();
  };

  // ---- list contents for Spotify views ----
  const HUB_EXTRA = [
    { id: 'sp_library', title: 'Your Library', subtitle: 'Playlists · Liked Songs · Artists', special: 'library' },
    { id: 'sp_search', title: 'Search', subtitle: 'Wheel · Keyboard · 注音', special: 'search' },
  ];
  const isSpView = (v) =>
    v.id === 'spotify_hub' ||
    (v.id === 'spotify_library' && v.meta?.spItems) ||
    (v.id === 'track_list' && v.meta?.source === 'spotify' && v.meta.spItems);
  const origItems = os.getViewItems.bind(os);
  os.getViewItems = (view = os.currentView()) => {
    if (!isSpView(view)) return origItems(view);
    let list = view.meta.spItems || [];
    if (view.id === 'spotify_hub') list = [...HUB_EXTRA, ...list];
    if (!list.length) {
      return [{
        id: 'sp_empty',
        label: view.meta.loading ? 'Loading…' : status === 'connected' ? 'Nothing here' : 'Spotify not connected',
        sub: view.meta.loading ? 'Spotify' : 'Long-press to go back',
        rightTag: 'SPOTIFY',
        badge: '',
      }];
    }
    const cur = os.currentTrack;
    return list.map((it, i) => ({
      id: it.id,
      label: it.title,
      sub: shorten(it.subtitle) || (it.hasChildren ? 'Open' : 'Track'),
      rightTag: it.tag || (it.special ? it.special.toUpperCase() : it.hasChildren ? 'LIST' : 'SPOTIFY'),
      badge: '',
      duration: it.dur,
      art: it.special ? undefined : artFor(it.image, it.title),
      isCurrent: Boolean(cur && cur.id === it.uri),
      isPlaying: Boolean(cur && cur.id === it.uri && audio.isPlaying),
      sp: it,
      spIndex: i,
    }));
  };

  const origActivate = os.activateItem.bind(os);
  os.activateItem = (item) => {
    const view = os.currentView();
    if (!isSpView(view)) return origActivate(item);
    const it = item.sp;
    if (!it) return;
    if (it.special === 'search') return os.openSpotifySearch();
    if (it.special === 'library') return os.openSpotifyLibrary();
    if (it.addTo) return addToPlaylist(it, view.meta.addTrack);
    // Playlists / albums / artists / shows are flagged "playable" by Spotify's
    // recommendations — open their track list first instead of playing at once.
    if (!it.hasChildren && !it.web && isContainerUri(it.uri)) openContainer({ ...it, hasChildren: true });
    else if (it.hasChildren) openContainer(it);
    else if (it.playable && status !== 'connected') os.showToast('Spotify 尚未連線', 1600);
    else if (it.playable) playItem(it, view.meta.parent, item.spIndex - (view.id === 'spotify_hub' ? HUB_EXTRA.length : 0));
  };

  function isContainerUri(uri) {
    return /^spotify:(playlist|album|artist|show):|^spotify:user:[^:]+:(collection|playlist)/.test(uri || '');
  }

  function openContainer(it) {
    {
      const child = {
        id: 'track_list',
        title: 'SPOTIFY',
        selectedIndex: 0,
        scrollOffset: 0,
        meta: {
          source: 'spotify',
          tracks: [],
          spItems: [],
          parent: it,
          header: { title: it.title, subtitle: shorten(it.subtitle || 'SPOTIFY', 36).toUpperCase(), art: artFor(it.image, it.title) },
        },
      };
      os.pushView(child);
      browse(child, it.id, it.web);
    }
  }

  function playItem(it, parent, idx) {
    if (it.ctx && it.ctxIndex != null) N.spPlayIndex(it.ctx, it.ctxIndex);
    else if (parent && parent.playable && parent.uri && idx >= 0) N.spPlayIndex(parent.uri, idx);
    else N.spPlay(it.uri);
    os.showToast('Spotify 播放中…', 1400);
    if (os.currentView().id !== 'now_playing') os.pushView({ id: 'now_playing', title: 'R1 AUDIO' });
  }

  // ================= Web API: search + library =================
  const webPending = new Map(); // req -> {cb, path}
  let afterLogin = [];
  let loginOpen = false;
  let userId = null;

  function webGet(path, cb, body) {
    const req = `w${++reqSeq}`;
    webPending.set(req, { cb, path });
    if (body != null) N.spWebPost(req, path, JSON.stringify(body));
    else N.spWebGet(req, path);
  }

  function needLogin(retry) {
    afterLogin.push(retry);
    if (loginOpen) return;
    loginOpen = true;
    os.showToast('請登入 Spotify 一次（搜尋/音樂庫用）', 2600);
    N.spWebLogin();
  }

  // GET with automatic login handling; cb(json|null)
  function api(path, cb, postBody) {
    webGet(path, (status, body) => {
      if (status === 401 || status === 400 && /login_required/.test(body)) return needLogin(() => api(path, cb, postBody));
      if (status === 403 && /scope/i.test(body)) return needLogin(() => api(path, cb, postBody));
      if (status < 200 || status >= 300) {
        os.log('WIFI', `Spotify API ${status} ${path}`);
        if (status === 429) os.showToast('Spotify 請求太頻繁，稍後再試', 2000);
        else if (status === 0) os.showToast('網路錯誤', 1600);
        return cb(null);
      }
      try { cb(JSON.parse(body || '{}')); } catch (e) { cb({}); }
    }, postBody);
  }

  const pickImg = (imgs) => {
    if (!imgs || !imgs.length) return null;
    let best = imgs[0];
    for (const im of imgs) if ((im.width || 300) >= 160) best = im;
    return best.url;
  };
  const names = (arr) => (arr || []).map((a) => a.name).join(', ');
  const enc = encodeURIComponent;

  // Spotify web objects -> our spItems
  const W = {
    track: (t, extra = {}) => t && t.uri && {
      id: t.uri, uri: t.uri, title: t.name, subtitle: names(t.artists),
      image: pickImg(t.album?.images) || extra.image, playable: true, dur: Math.round((t.duration_ms || 0) / 1000), ...extra,
    },
    album: (a) => a && {
      id: a.uri, uri: a.uri, title: a.name, subtitle: `${names(a.artists)} · ${(a.release_date || '').slice(0, 4)}`,
      image: pickImg(a.images), hasChildren: true, playable: true, tag: 'ALBUM',
      web: { kind: 'album', path: `/v1/albums/${a.id}/tracks?limit=50` },
    },
    playlist: (p) => p && {
      id: p.uri, uri: p.uri, title: p.name, subtitle: `${p.owner?.display_name || ''} · Playlist`,
      image: pickImg(p.images), hasChildren: true, playable: true, tag: 'PLAYLIST',
      web: { kind: 'playlist', path: `/v1/playlists/${p.id}/items?limit=50` },
    },
    artist: (a) => a && {
      id: a.uri, uri: a.uri, title: a.name, subtitle: 'Artist', image: pickImg(a.images), hasChildren: true, playable: true, tag: 'ARTIST',
      web: { kind: 'artist', path: `/v1/artists/${a.id}/albums?include_groups=album,single&limit=30`, artistUri: a.uri },
    },
  };

  // Load a web-backed container's children into view.meta.spItems
  function webBrowse(view, web) {
    view.meta.loading = true;
    const parent = view.meta.parent;
    const done = (items) => {
      items = items.filter(Boolean);
      // Spotify-owned playlists are 404 for new Web API apps → let App Remote list them
      if (!items.length && parent?.uri && /^spotify:(playlist|album):/.test(parent.uri) && status === 'connected') {
        return browse(view, parent.uri);
      }
      if (items.length && parent?.uri && (web.kind === 'album' || web.kind === 'playlist')) {
        items.unshift({
          id: `${parent.uri}:all`, uri: parent.uri, title: '▶ 播放全部', subtitle: parent.title,
          image: parent.image, playable: true, tag: 'PLAY',
        });
      }
      view.meta.spItems = items;
      view.meta.loading = false;
      wake();
    };
    const parentImg = parent?.image;
    switch (web.kind) {
      case 'album':
        return api(web.path, (j) => done((j?.items || []).map((t, i) =>
          W.track(t, { image: parentImg, ctx: view.meta.parent.uri, ctxIndex: i }))));
      case 'playlist':
        return api(web.path, (j) => done((j?.items || []).map((x, i) =>
          W.track(x.item || x.track, { ctx: view.meta.parent.uri, ctxIndex: i }))));
      case 'artist':
        return api(web.path, (j) => done([
          { id: `${web.artistUri}:play`, uri: web.artistUri, title: '▶ Play Artist', subtitle: 'Shuffle this artist on Spotify', image: parentImg, playable: true },
          ...(j?.items || []).map(W.album),
        ]));
      case 'liked':
        return api(web.path, (j) => done((j?.items || []).map((x, i) => W.track(x.track,
          userId ? { ctx: `spotify:user:${userId}:collection`, ctxIndex: i } : {}))));
      case 'my_playlists':
        return api(web.path, (j) => done((j?.items || []).map(W.playlist)));
      case 'my_albums':
        return api(web.path, (j) => done((j?.items || []).map((x) => W.album(x.album))));
      case 'my_artists':
        return api(web.path, (j) => done((j?.artists?.items || []).map(W.artist)));
      default:
        return done([]);
    }
  }

  // ---- Your Library (real data) ----
  os.openSpotifyLibrary = () => {
    const view = {
      id: 'spotify_library', title: 'YOUR LIBRARY', selectedIndex: 0, scrollOffset: 0,
      meta: { source: 'spotify', spItems: [], loading: true },
    };
    os.pushView(view);
    const fixed = (liked, nPl) => [
      { id: 'sp_liked', title: 'Liked Songs', subtitle: liked != null ? `${liked} saved tracks` : 'Saved tracks',
        hasChildren: true, tag: 'LIKED', image: null, web: { kind: 'liked', path: '/v1/me/tracks?limit=50' } },
      { id: 'sp_my_artists', title: 'Followed Artists', subtitle: 'Artists you follow', hasChildren: true, tag: 'ARTISTS',
        web: { kind: 'my_artists', path: '/v1/me/following?type=artist&limit=50' } },
      { id: 'sp_my_albums', title: 'Saved Albums', subtitle: 'Albums in your library', hasChildren: true, tag: 'ALBUMS',
        web: { kind: 'my_albums', path: '/v1/me/albums?limit=50' } },
    ];
    view.meta.spItems = fixed();
    api('/v1/me', (me) => {
      if (me && me.id) userId = me.id;
      api('/v1/me/tracks?limit=1', (lk) => {
        api('/v1/me/playlists?limit=50', (pl) => {
          view.meta.spItems = [...fixed(lk?.total), ...((pl?.items || []).map(W.playlist).filter(Boolean))];
          view.meta.loading = false;
          wake();
        });
      });
    });
  };

  // ---- Now Playing: ♥ Liked Songs + add to playlist ----
  os.onToggleLike = (track) => {
    if (!track || track.source !== 'spotify') return;
    if (status !== 'connected') return os.showToast('Spotify 尚未連線', 1600);
    const want = !track.liked;
    track.liked = want; // optimistic; corrected by onSpotifyLib
    N.spSetLiked(track.id, want);
    os.showToast(want ? '♥ 已加入「已按讚的歌曲」' : '已從「已按讚的歌曲」移除', 1600);
    wake();
  };

  os.onAddToPlaylist = (track) => {
    if (!track || track.source !== 'spotify') return;
    const open = () => {
      const view = {
        id: 'track_list', title: 'ADD TO PLAYLIST', selectedIndex: 0, scrollOffset: 0,
        meta: {
          source: 'spotify', spItems: [], loading: true, addTrack: track,
          header: { title: '加入歌單', subtitle: shorten(`${track.title} · ${track.artist}`, 36).toUpperCase(), art: track.art },
        },
      };
      os.pushView(view);
      api('/v1/me', (me) => {
        if (me && me.id) userId = me.id;
        api('/v1/me/playlists?limit=50', (pl) => {
          view.meta.spItems = (pl?.items || [])
            .filter((p) => p && (p.owner?.id === userId || p.collaborative))
            .map((p) => ({
              id: p.uri, uri: p.uri, title: p.name, image: pickImg(p.images), tag: 'ADD',
              subtitle: p.collaborative ? '共同編輯歌單' : (p.public ? '公開歌單' : '私人歌單'),
              addTo: p.id,
            }));
          view.meta.loading = false;
          wake();
        });
      });
    };
    // older logins lack playlist-modify scopes → re-consent once
    if (N.spWebHasAllScopes && !N.spWebHasAllScopes()) return needLogin(open);
    open();
  };

  function addToPlaylist(it, track) {
    if (!track) return;
    const body = { uris: [track.id] };
    const done = (ok) => {
      os.showToast(ok ? `已加入「${shorten(it.title, 16)}」` : '加入失敗', 1800);
      if (ok && os.currentView().meta?.addTrack) os.popView();
      wake();
    };
    webGet(`/v1/playlists/${it.addTo}/items`, (st, resp) => {
      if (st >= 200 && st < 300) return done(true);
      if (st === 401 || st === 403) return needLogin(() => addToPlaylist(it, track));
      os.log('WIFI', `add to playlist ${st} ${resp}`);
      // fallback for the legacy endpoint
      webGet(`/v1/playlists/${it.addTo}/tracks`, (st2) => done(st2 >= 200 && st2 < 300), body);
    }, body);
  }

  // ---- Search (Antigravity's dual-input search UI) ----
  const toEntry = (it, type) => it && {
    id: it.id, uri: it.uri, title: it.title, label: it.title, sub: it.subtitle,
    duration: it.dur, art: artFor(it.image, it.title), sp: it, type,
  };
  os.onSpotifySearch = (q, resolve) => {
    api(`/v1/search?q=${enc(q)}&type=track,artist,album,playlist&limit=10`, (j) => {
      if (!j) return resolve({ tracks: [], artists: [], albums: [], playlists: [] });
      resolve({
        tracks: (j.tracks?.items || []).map((t) => toEntry(W.track(t), 'track')).filter(Boolean),
        artists: (j.artists?.items || []).map((a) => toEntry(W.artist(a), 'artist')).filter(Boolean),
        albums: (j.albums?.items || []).map((a) => toEntry(W.album(a), 'album')).filter(Boolean),
        playlists: (j.playlists?.items || []).map((p) => toEntry(W.playlist(p), 'playlist')).filter(Boolean),
      });
    });
  };
  os.onSpotifySearchSelect = (entry) => {
    const it = entry && entry.sp;
    if (!it) return;
    if (it.hasChildren) return openContainer(it);
    if (status !== 'connected') return os.showToast('Spotify 尚未連線', 1600);
    playItem(it, null, -1);
  };

  // ---- transport while a Spotify track is current ----
  const isSp = () => os.currentTrack && os.currentTrack.source === 'spotify';
  const origNext = os.nextTrack.bind(os);
  os.nextTrack = () => (isSp() ? N.spNext() : origNext());
  const origPrev = os.prevTrack.bind(os);
  os.prevTrack = () => (isSp() ? N.spPrev() : origPrev());

  audio.spotifyHooks = {
    toggle(playing) { playing ? N.spResume() : N.spPause(); },
    seek(ms) { N.spSeek(ms); },
  };

  // ---- native callbacks ----
  Object.assign(window.R1, {
    onSpotifyLib(uri, added) {
      const cur = os.currentTrack;
      if (cur && cur.id === uri) cur.liked = Boolean(added);
      wake();
    },
    onSpotifyWeb(req, status, body) {
      const p = webPending.get(req);
      webPending.delete(req);
      if (p) p.cb(status, body);
      wake();
    },
    onSpotifyWebLogin(ok) {
      loginOpen = false;
      const q = afterLogin;
      afterLogin = [];
      if (ok) {
        os.showToast('Spotify 登入成功', 1400);
        q.forEach((f) => f());
      } else {
        os.showToast('Spotify 登入取消', 1600);
        // unblock any spinner
        const v = os.currentView();
        if (v.meta) v.meta.loading = false;
      }
      wake();
    },
    onSpotifyStatus(s) {
      if (s === 'connected') {
        status = 'connected';
        if (os.currentView().id === 'spotify_connecting') openHub();
      } else if (s === 'premium' || s === 'free') {
        if (s === 'free') os.showToast('Spotify 免費帳號：只能隨機播放', 3000);
      } else if (s === 'not_installed') {
        status = 'not_installed';
        if (os.currentView().id === 'spotify_connecting') os.popView();
        os.showToast('R1 尚未安裝 Spotify', 2600);
      } else if (s.startsWith('error')) {
        status = 'error';
        if (os.currentView().id === 'spotify_connecting') os.popView();
        os.showToast('Spotify 連線失敗', 2600);
        os.log('WIFI', `Spotify ${s}`);
      }
      wake();
    },
    onSpotifyItems(req, json) {
      const view = pending.get(req);
      pending.delete(req);
      if (!view) return;
      if (view.coverFor) {
        // section cover = artwork of its first child
        let kids = [];
        try { kids = JSON.parse(json); } catch (e) { /* ignore */ }
        const withImg = kids.find((k) => k.image);
        if (withImg) {
          view.coverFor.image = withImg.image;
          sectionCovers.set(view.coverFor.id, withImg.image);
          if (withImg.art) artByImage.set(withImg.image, withImg.art);
        }
        const names = kids.slice(0, 3).map((k) => k.title).filter(Boolean);
        if (names.length && !view.coverFor.subtitle) {
          view.coverFor.subtitle = names.join(' · ');
          sectionSubs.set(view.coverFor.id, view.coverFor.subtitle);
        }
        wake();
        return;
      }
      try { view.meta.spItems = JSON.parse(json); } catch (e) { view.meta.spItems = []; }
      const parent = view.meta.parent;
      if (parent && parent.uri && isContainerUri(parent.uri) && view.meta.spItems.length) {
        view.meta.spItems.forEach((c, i) => {
          if (c.playable && !c.hasChildren) { c.ctx = parent.uri; c.ctxIndex = i; }
        });
        view.meta.spItems.unshift({
          id: `${parent.uri}:all`, uri: parent.uri, title: '▶ 播放全部', subtitle: parent.title,
          image: parent.image, playable: true, tag: 'PLAY',
        });
      }
      for (const it of view.meta.spItems) if (it.art) artByImage.set(it.image, it.art);
      view.meta.loading = false;
      // Hub sections (Good afternoon, Your top mixes…) have no artwork of their own
      if (view.id === 'spotify_hub') fetchSectionCovers(view.meta.spItems);
      wake();
    },
    onSpotifyArt(image, path) {
      artByImage.set(image, path);
      if (os.currentTrack && os.currentTrack.source === 'spotify' && os.currentTrack.image === image) {
        os.currentTrack.art = artFor(image, os.currentTrack.album);
      }
      wake();
    },
    onSpotifyState(json) {
      let s;
      try { s = JSON.parse(json); } catch (e) { return; }
      if (!s.uri) return;
      const cur = os.currentTrack;
      if (!cur || cur.id !== s.uri) {
        os.currentTrack = {
          id: s.uri,
          title: s.title,
          artist: s.artist,
          album: s.album,
          duration: Math.round((s.dur || 0) / 1000),
          format: 'SPOTIFY',
          source: 'spotify',
          image: s.image,
          art: artFor(s.image, s.album),
        };
        os.log('WIFI', `Spotify: ${s.title} — ${s.artist}`);
        if (N.spLibState) N.spLibState(s.uri);
      }
      audio._spotifyState(s);
      os._evaluateWifiPolicy();
      wake();
    },
  });
}

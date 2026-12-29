package com.r1.audio;

import android.graphics.Bitmap;
import android.util.Log;

import com.spotify.android.appremote.api.ConnectionParams;
import com.spotify.android.appremote.api.Connector;
import com.spotify.android.appremote.api.ContentApi;
import com.spotify.android.appremote.api.SpotifyAppRemote;
import com.spotify.protocol.types.Image;
import com.spotify.protocol.types.ImageUri;
import com.spotify.protocol.types.ListItem;
import com.spotify.protocol.types.ListItems;
import com.spotify.protocol.types.PlayerState;
import com.spotify.protocol.types.Track;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Bridges the official Spotify app (App Remote SDK) to the R1 player UI.
 * All results go to JS through window.R1.onSpotify* callbacks.
 */
class SpotifyLink {
    static final String TAG = "R1Spotify";
    // From device/spotify.json at build time (see build.sh); never hard-code it here.
    static final String CLIENT_ID = SpotifyConfig.CLIENT_ID;
    static final String REDIRECT = SpotifyConfig.REDIRECT;

    final MainActivity a;
    SpotifyAppRemote remote;
    boolean connecting = false;
    final Map<String, ListItem> items = new HashMap<>();
    String lastImage = null;

    SpotifyLink(MainActivity a) { this.a = a; }

    boolean installed() {
        try {
            a.getPackageManager().getPackageInfo("com.spotify.music", 0);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    void connect() {
        if (remote != null && remote.isConnected()) { a.js("R1.onSpotifyStatus('connected')"); return; }
        if (!installed()) { a.js("R1.onSpotifyStatus('not_installed')"); return; }
        if (connecting) return;
        connecting = true;
        ConnectionParams p = new ConnectionParams.Builder(CLIENT_ID)
                .setRedirectUri(REDIRECT).showAuthView(true).build();
        SpotifyAppRemote.connect(a, p, new Connector.ConnectionListener() {
            @Override
            public void onConnected(SpotifyAppRemote r) {
                connecting = false;
                remote = r;
                a.js("R1.onSpotifyStatus('connected')");
                r.getPlayerApi().subscribeToPlayerState().setEventCallback(SpotifyLink.this::onState);
                r.getUserApi().getCapabilities().setResultCallback(c ->
                        a.js("R1.onSpotifyStatus('" + (c.canPlayOnDemand ? "premium" : "free") + "')"));
            }

            @Override
            public void onFailure(Throwable t) {
                connecting = false;
                remote = null;
                Log.w(TAG, "connect failed", t);
                a.js("R1.onSpotifyStatus(" + JSONObject.quote("error:" + t.getClass().getSimpleName() + ":" + t.getMessage()) + ")");
            }
        });
    }

    void disconnect() {
        if (remote != null) SpotifyAppRemote.disconnect(remote);
        remote = null;
    }

    boolean ok() { return remote != null && remote.isConnected(); }

    // ---------- player ----------
    void onState(PlayerState s) {
        try {
            JSONObject o = new JSONObject();
            Track t = s.track;
            o.put("paused", s.isPaused);
            o.put("pos", s.playbackPosition);
            if (t != null) {
                o.put("uri", t.uri);
                o.put("title", t.name);
                o.put("artist", t.artist != null ? t.artist.name : "");
                o.put("album", t.album != null ? t.album.name : "");
                o.put("dur", t.duration);
                String img = t.imageUri != null ? t.imageUri.raw : null;
                o.put("image", img);
                if (img != null && !img.equals(lastImage)) {
                    lastImage = img;
                    fetchImage(img, t.imageUri);
                }
            }
            a.js("R1.onSpotifyState(" + JSONObject.quote(o.toString()) + ")");
        } catch (Exception e) {
            Log.w(TAG, "state", e);
        }
    }

    File artFile(String raw) {
        File d = new File(a.getCacheDir(), "sp_art");
        d.mkdirs();
        return new File(d, Integer.toHexString(raw.hashCode()) + ".jpg");
    }

    void fetchImage(String raw, ImageUri uri) {
        File f = artFile(raw);
        if (f.exists()) { a.js("R1.onSpotifyArt(" + JSONObject.quote(raw) + "," + JSONObject.quote("file://" + f.getPath()) + ")"); return; }
        if (!ok()) return;
        remote.getImagesApi().getImage(uri, Image.Dimension.LARGE).setResultCallback((Bitmap b) -> {
            try (FileOutputStream fo = new FileOutputStream(f)) {
                b.compress(Bitmap.CompressFormat.JPEG, 88, fo);
                a.js("R1.onSpotifyArt(" + JSONObject.quote(raw) + "," + JSONObject.quote("file://" + f.getPath()) + ")");
            } catch (Exception e) {
                Log.w(TAG, "art", e);
            }
        });
    }

    void play(String uri) { if (ok()) remote.getPlayerApi().play(uri); }
    void playIndex(String contextUri, int index) { if (ok()) remote.getPlayerApi().skipToIndex(contextUri, index); }
    void pause() { if (ok()) remote.getPlayerApi().pause(); }
    void resume() { if (ok()) remote.getPlayerApi().resume(); }
    void next() { if (ok()) remote.getPlayerApi().skipNext(); }
    void prev() { if (ok()) remote.getPlayerApi().skipPrevious(); }
    void seek(long ms) { if (ok()) remote.getPlayerApi().seekTo(ms); }

    // ---- Liked Songs (library) ----
    void libState(String uri) {
        if (!ok()) return;
        remote.getUserApi().getLibraryState(uri).setResultCallback(st ->
                a.js("R1.onSpotifyLib(" + JSONObject.quote(st.uri) + "," + st.isAdded + "," + st.canAdd + ")"));
    }

    void setLiked(String uri, boolean liked) {
        if (!ok()) return;
        (liked ? remote.getUserApi().addToLibrary(uri) : remote.getUserApi().removeFromLibrary(uri))
                .setResultCallback(e -> libState(uri))
                .setErrorCallback(t -> {
                    Log.w(TAG, "setLiked", t);
                    libState(uri);
                });
    }

    // ---------- browsing ----------
    /** id == "" -> root recommended items, else children of a previously returned item. */
    void browse(String reqId, String id) {
        if (!ok()) { a.js("R1.onSpotifyItems(" + JSONObject.quote(reqId) + ",'[]')"); return; }
        ContentApi c = remote.getContentApi();
        if (id == null || id.isEmpty()) {
            c.getRecommendedContentItems(ContentApi.ContentType.DEFAULT).setResultCallback(r -> deliver(reqId, r));
        } else {
            ListItem parent = items.get(id);
            // Not seen via ContentApi (e.g. from Web API search): synthesize a container item
            if (parent == null && id.startsWith("spotify:")) parent = new ListItem(id, id, null, "", "", true, true);
            if (parent == null) { a.js("R1.onSpotifyItems(" + JSONObject.quote(reqId) + ",'[]')"); return; }
            c.getChildrenOfItem(parent, 50, 0).setResultCallback(r -> deliver(reqId, r));
        }
    }

    void deliver(String reqId, ListItems r) {
        JSONArray arr = new JSONArray();
        try {
            if (r != null && r.items != null) {
                for (ListItem li : r.items) {
                    items.put(li.id, li);
                    JSONObject o = new JSONObject();
                    o.put("id", li.id);
                    o.put("uri", li.uri);
                    o.put("title", li.title);
                    o.put("subtitle", li.subtitle);
                    o.put("playable", li.playable);
                    o.put("hasChildren", li.hasChildren);
                    if (li.imageUri != null && li.imageUri.raw != null) {
                        o.put("image", li.imageUri.raw);
                        File f = artFile(li.imageUri.raw);
                        if (f.exists()) o.put("art", "file://" + f.getPath());
                        else fetchImage(li.imageUri.raw, li.imageUri);
                    }
                    arr.put(o);
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "items", e);
        }
        a.js("R1.onSpotifyItems(" + JSONObject.quote(reqId) + "," + JSONObject.quote(arr.toString()) + ")");
    }
}

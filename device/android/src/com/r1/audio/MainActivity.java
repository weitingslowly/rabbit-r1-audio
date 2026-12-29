package com.r1.audio;

import android.app.Activity;
import android.app.admin.DevicePolicyManager;
import android.bluetooth.BluetoothA2dp;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.MediaMetadataRetriever;
import android.media.MediaPlayer;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.wifi.WifiManager;
import android.os.BatteryManager;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Log;
import android.view.KeyEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

public class MainActivity extends Activity {
    static final String TAG = "R1Audio";
    static final Set<String> EXTS = new java.util.HashSet<>(Arrays.asList(
            "mp3", "flac", "m4a", "aac", "ogg", "opus", "wav"));

    WebView web;
    final Handler main = new Handler(Looper.getMainLooper());
    AudioManager am;
    MediaPlayer player;
    final Object playerLock = new Object();
    volatile boolean playing = false;
    volatile int durationMs = 0;
    volatile int battery = 100;
    volatile String libraryJson = "[]";
    BluetoothA2dp a2dp;
    MediaSession session;
    PowerManager.WakeLock gapLock;
    boolean pocket = false;
    SpotifyLink sp;
    SpotifyWeb spWeb;
    WifiSetup wifi;
    EqEngine eq;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        am = (AudioManager) getSystemService(AUDIO_SERVICE);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        Window w = getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        gapLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "r1audio:gap");

        WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        web.setBackgroundColor(0xff000000);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowFileAccessFromFileURLs(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(android.webkit.ConsoleMessage m) {
                Log.i(TAG, "js: " + m.message() + " @" + m.sourceId() + ":" + m.lineNumber());
                return true;
            }
        });
        web.setFocusable(false); // keys go to the activity, not the WebView
        web.addJavascriptInterface(new Bridge(), "R1Native");
        setContentView(web);
        hideBars();

        libraryJson = readCache();
        web.loadUrl("file:///android_asset/index.html");

        sp = new SpotifyLink(this);
        spWeb = new SpotifyWeb(this);
        wifi = new WifiSetup(this);
        eq = new EqEngine(this);
        setupKiosk();
        setupSession();
        setupReceivers();
        setupBluetooth();
        setupBtReceiver();
        new Thread(this::scanLibrary, "scan").start();
    }

    void hideBars() {
        WindowInsetsController c = getWindow().getInsetsController();
        if (c != null) {
            c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean f) {
        super.onWindowFocusChanged(f);
        if (f) hideBars();
    }

    @Override
    public void onBackPressed() {
        js("R1.long()");
    }

    void js(String code) {
        main.post(() -> web.evaluateJavascript("window.R1&&(" + code + ")", null));
    }

    // ---------------- Keys ----------------
    static boolean isPtt(int k) {
        return k == KeyEvent.KEYCODE_ENTER || k == KeyEvent.KEYCODE_DPAD_CENTER
                || k == KeyEvent.KEYCODE_F12 || k == KeyEvent.KEYCODE_CAMERA
                || k == KeyEvent.KEYCODE_BUTTON_A || k == KeyEvent.KEYCODE_SPACE
                || k == KeyEvent.KEYCODE_NUMPAD_ENTER;
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        boolean down = e.getAction() == KeyEvent.ACTION_DOWN;
        switch (k) {
            case KeyEvent.KEYCODE_DPAD_UP:
            case KeyEvent.KEYCODE_VOLUME_UP:
                if (down) js("R1.wheel(-1)");
                return true;
            case KeyEvent.KEYCODE_DPAD_DOWN:
            case KeyEvent.KEYCODE_VOLUME_DOWN:
                if (down) js("R1.wheel(1)");
                return true;
            case KeyEvent.KEYCODE_ESCAPE:
            case KeyEvent.KEYCODE_DEL:
                if (down && e.getRepeatCount() == 0) js("R1.long()");
                return true;
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
            case KeyEvent.KEYCODE_MEDIA_PLAY:
            case KeyEvent.KEYCODE_MEDIA_PAUSE:
            case KeyEvent.KEYCODE_HEADSETHOOK:
                if (down && e.getRepeatCount() == 0) js("R1.playPause()");
                return true;
            case KeyEvent.KEYCODE_MEDIA_NEXT:
                if (down && e.getRepeatCount() == 0) js("R1.next()");
                return true;
            case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
                if (down && e.getRepeatCount() == 0) js("R1.prev()");
                return true;
        }
        if (isPtt(k)) {
            if (e.getRepeatCount() == 0) js(down ? "R1.pttDown()" : "R1.pttUp()");
            return true;
        }
        return super.dispatchKeyEvent(e);
    }

    // ---------------- Playback ----------------
    void play(String path) {
        if (sp != null) sp.pause();
        synchronized (playerLock) {
            releasePlayer();
            MediaPlayer mp = new MediaPlayer();
            try {
                mp.setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
                mp.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK);
                mp.setDataSource(path);
                final int sid = mp.getAudioSessionId();
                main.post(() -> { if (eq != null) eq.attach(sid); }); // no-op when global EQ works
                mp.setOnCompletionListener(p -> {
                    gapLock.acquire(10000);
                    playing = false;
                    updateSession();
                    js("R1.onEnded()");
                });
                mp.setOnErrorListener((p, what, extra) -> {
                    Log.w(TAG, "player error " + what + "/" + extra + " " + path);
                    playing = false;
                    js("R1.onEnded()");
                    return true;
                });
                mp.prepare();
                durationMs = mp.getDuration();
                mp.start();
                player = mp;
                playing = true;
                session.setActive(true);
                setMeta(path);
            } catch (Exception ex) {
                Log.w(TAG, "play failed " + path, ex);
                mp.release();
                playing = false;
            }
        }
        updateSession();
    }

    void releasePlayer() {
        if (player != null) {
            try { player.stop(); } catch (Exception ignored) {}
            player.release();
            player = null;
        }
        playing = false;
        durationMs = 0;
    }

    void setPlaying(boolean p) {
        synchronized (playerLock) {
            if (player == null) return;
            if (p) player.start(); else player.pause();
            playing = p;
        }
        updateSession();
    }

    void setMeta(String path) {
        try {
            MediaMetadataRetriever r = new MediaMetadataRetriever();
            r.setDataSource(path);
            String title = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE);
            String artist = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST);
            String album = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM);
            r.release();
            if (title == null) title = new File(path).getName();
            session.setMetadata(new MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                    .putString(MediaMetadata.METADATA_KEY_ARTIST, artist == null ? "" : artist)
                    .putString(MediaMetadata.METADATA_KEY_ALBUM, album == null ? "" : album)
                    .putLong(MediaMetadata.METADATA_KEY_DURATION, durationMs).build());
        } catch (Exception ignored) {}
    }

    void setupSession() {
        session = new MediaSession(this, "R1Audio");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { js("R1.playPause()"); }
            @Override public void onPause() { js("R1.playPause()"); }
            @Override public void onSkipToNext() { js("R1.next()"); }
            @Override public void onSkipToPrevious() { js("R1.prev()"); }
        });
        updateSession();
        session.setActive(true);
    }

    void updateSession() {
        int pos = 0;
        synchronized (playerLock) {
            if (player != null) try { pos = player.getCurrentPosition(); } catch (Exception ignored) {}
        }
        session.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE
                        | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT
                        | PlaybackState.ACTION_SKIP_TO_PREVIOUS)
                .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                        pos, playing ? 1f : 0f).build());
    }

    // ---------------- Receivers ----------------
    void setupReceivers() {
        IntentFilter f = new IntentFilter();
        f.addAction(Intent.ACTION_BATTERY_CHANGED);
        f.addAction("android.media.VOLUME_CHANGED_ACTION");
        f.addAction(Intent.ACTION_SCREEN_ON);
        f.addAction(Intent.ACTION_SCREEN_OFF);
        f.addAction(BluetoothA2dp.ACTION_CONNECTION_STATE_CHANGED);
        f.addAction(BluetoothDevice.ACTION_BOND_STATE_CHANGED);
        f.addAction(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        registerReceiver(new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) {
                String a = i.getAction();
                if (a == null) return;
                switch (a) {
                    case Intent.ACTION_BATTERY_CHANGED: {
                        int l = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                        int sc = i.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
                        if (l >= 0) battery = Math.round(l * 100f / sc);
                        break;
                    }
                    case "android.media.VOLUME_CHANGED_ACTION":
                        if (i.getIntExtra("android.media.EXTRA_VOLUME_STREAM_TYPE", -1) == AudioManager.STREAM_MUSIC)
                            js("R1.onVolume(" + volume() + ")");
                        break;
                    case Intent.ACTION_SCREEN_ON:
                        js("R1.onScreen(true)");
                        break;
                    case Intent.ACTION_SCREEN_OFF:
                        js("R1.onScreen(false)");
                        break;
                    case AudioManager.ACTION_AUDIO_BECOMING_NOISY:
                        // headphones dropped: pause instead of blasting the speaker
                        if (playing) js("R1.playPause()");
                        break;
                    case BluetoothDevice.ACTION_BOND_STATE_CHANGED: {
                        BluetoothDevice d = i.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
                        int st = i.getIntExtra(BluetoothDevice.EXTRA_BOND_STATE, -1);
                        if (d != null && st == BluetoothDevice.BOND_BONDED && d.getAddress().equals(pendingConnect)) {
                            synchronized (found) { found.remove(d.getAddress()); }
                            final String addr = d.getAddress();
                            main.postDelayed(() -> btConnect(addr), 1500);
                        } else if (d != null && st == BluetoothDevice.BOND_NONE && d.getAddress().equals(pendingConnect)) {
                            pendingConnect = null;
                        }
                        main.postDelayed(MainActivity.this::pushBt, 300);
                        break;
                    }
                    default:
                        main.postDelayed(MainActivity.this::pushBt, 300);
                }
            }
        }, f);
    }

    float volume() {
        int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
        return max > 0 ? am.getStreamVolume(AudioManager.STREAM_MUSIC) / (float) max : 0f;
    }

    // ---------------- Bluetooth ----------------
    void setupBluetooth() {
        try {
            BluetoothManager bm = (BluetoothManager) getSystemService(BLUETOOTH_SERVICE);
            BluetoothAdapter ad = bm.getAdapter();
            if (ad == null) return;
            ad.getProfileProxy(this, new BluetoothProfile.ServiceListener() {
                @Override
                public void onServiceConnected(int p, BluetoothProfile proxy) {
                    a2dp = (BluetoothA2dp) proxy;
                    js("R1.onBt(" + JSONObject.quote(btJson()) + ")");
                }
                @Override
                public void onServiceDisconnected(int p) { a2dp = null; }
            }, BluetoothProfile.A2DP);
        } catch (Exception ex) {
            Log.w(TAG, "bt setup", ex);
        }
    }

    // Devices found by discovery that are not bonded yet (addr -> device)
    final Map<String, BluetoothDevice> found = new java.util.LinkedHashMap<>();
    String pendingConnect = null;

    BluetoothAdapter adapter() {
        BluetoothManager bm = (BluetoothManager) getSystemService(BLUETOOTH_SERVICE);
        return bm.getAdapter();
    }

    String btJson() {
        JSONArray arr = new JSONArray();
        try {
            BluetoothAdapter ad = adapter();
            if (ad == null || !ad.isEnabled()) return "[]";
            List<BluetoothDevice> conn = a2dp != null ? a2dp.getConnectedDevices() : new ArrayList<>();
            Set<BluetoothDevice> bonded = ad.getBondedDevices();
            List<BluetoothDevice> all = new ArrayList<>(bonded);
            synchronized (found) {
                for (BluetoothDevice d : found.values()) if (!bonded.contains(d)) all.add(d);
            }
            for (BluetoothDevice d : all) {
                JSONObject o = new JSONObject();
                String name = d.getAlias() != null ? d.getAlias() : d.getName();
                if (name == null) continue;
                o.put("addr", d.getAddress());
                o.put("name", name);
                o.put("bonded", bonded.contains(d));
                o.put("connected", conn.contains(d));
                o.put("busy", d.getAddress().equals(pendingConnect) || d.getBondState() == BluetoothDevice.BOND_BONDING);
                int bat = -1;
                try {
                    bat = (Integer) BluetoothDevice.class.getMethod("getBatteryLevel").invoke(d);
                } catch (Throwable ignored) {}
                o.put("battery", bat);
                o.put("codec", conn.contains(d) ? codecName(d) : "A2DP");
                arr.put(o);
            }
        } catch (Exception ex) {
            Log.w(TAG, "bt json", ex);
        }
        return arr.toString();
    }

    String codecName(BluetoothDevice d) {
        try {
            Object st = a2dp.getClass().getMethod("getCodecStatus", BluetoothDevice.class).invoke(a2dp, d);
            Object cfg = st.getClass().getMethod("getCodecConfig").invoke(st);
            int type = (Integer) cfg.getClass().getMethod("getCodecType").invoke(cfg);
            switch (type) {
                case 0: return "SBC";
                case 1: return "AAC";
                case 2: return "aptX";
                case 3: return "aptX HD";
                case 4: return "LDAC";
            }
        } catch (Throwable ignored) {}
        return "A2DP";
    }

    void pushBt() {
        main.post(() -> js("R1.onBt(" + JSONObject.quote(btJson()) + ")"));
    }

    BluetoothDevice dev(String addr) {
        BluetoothAdapter ad = adapter();
        return ad == null ? null : ad.getRemoteDevice(addr);
    }

    void btScan(boolean on) {
        try {
            BluetoothAdapter ad = adapter();
            if (ad == null) return;
            if (on) {
                if (!ad.isEnabled()) ad.enable();
                synchronized (found) { found.clear(); }
                if (ad.isDiscovering()) ad.cancelDiscovery();
                ad.startDiscovery();
            } else if (ad.isDiscovering()) {
                ad.cancelDiscovery();
            }
        } catch (Exception ex) {
            Log.w(TAG, "scan", ex);
        }
    }

    void btConnect(String addr) {
        BluetoothDevice d = dev(addr);
        if (d == null) return;
        try { adapter().cancelDiscovery(); } catch (Exception ignored) {}
        if (d.getBondState() != BluetoothDevice.BOND_BONDED) {
            if (a2dp != null) for (BluetoothDevice c : a2dp.getDevicesMatchingConnectionStates(
                    new int[]{BluetoothProfile.STATE_CONNECTING})) btDisconnect(c.getAddress());
            pendingConnect = addr;
            d.createBond();
            pushBt();
            return;
        }
        pendingConnect = addr;
        boolean ok = false;
        try {
            // only one headphone at a time
            // also cancel pending auto-reconnects (e.g. AirPods left at home) that block the radio
            if (a2dp != null) for (BluetoothDevice c : a2dp.getDevicesMatchingConnectionStates(
                    new int[]{BluetoothProfile.STATE_CONNECTED, BluetoothProfile.STATE_CONNECTING}))
                if (!c.equals(d)) btDisconnect(c.getAddress());
            Object r = BluetoothDevice.class.getMethod("connect").invoke(d);
            ok = r instanceof Integer && (Integer) r == 0;
        } catch (Throwable t) {
            Log.w(TAG, "device.connect", t);
        }
        if (!ok && a2dp != null) {
            try {
                BluetoothA2dp.class.getMethod("setConnectionPolicy", BluetoothDevice.class, int.class).invoke(a2dp, d, 100);
                BluetoothA2dp.class.getMethod("connect", BluetoothDevice.class).invoke(a2dp, d);
            } catch (Throwable t) {
                Log.w(TAG, "a2dp.connect", t);
            }
        }
        pushBt();
        main.postDelayed(() -> { if (addr.equals(pendingConnect)) { pendingConnect = null; pushBt(); } }, 15000);
    }

    void btDisconnect(String addr) {
        BluetoothDevice d = dev(addr);
        if (d == null) return;
        try {
            BluetoothDevice.class.getMethod("disconnect").invoke(d);
        } catch (Throwable t) {
            try {
                BluetoothA2dp.class.getMethod("disconnect", BluetoothDevice.class).invoke(a2dp, d);
            } catch (Throwable t2) {
                Log.w(TAG, "disconnect", t2);
            }
        }
        pushBt();
    }

    void btForget(String addr) {
        BluetoothDevice d = dev(addr);
        if (d == null) return;
        try { BluetoothDevice.class.getMethod("removeBond").invoke(d); } catch (Throwable t) { Log.w(TAG, "removeBond", t); }
        pushBt();
    }

    void setupBtReceiver() {
        IntentFilter f = new IntentFilter();
        f.addAction(BluetoothDevice.ACTION_FOUND);
        f.addAction(BluetoothDevice.ACTION_NAME_CHANGED);
        f.addAction(BluetoothDevice.ACTION_ACL_CONNECTED);
        f.addAction(BluetoothDevice.ACTION_ACL_DISCONNECTED);
        f.addAction(BluetoothAdapter.ACTION_DISCOVERY_FINISHED);
        f.addAction(BluetoothDevice.ACTION_PAIRING_REQUEST);
        f.addAction("android.bluetooth.a2dp.profile.action.CODEC_CONFIG_CHANGED");
        f.setPriority(IntentFilter.SYSTEM_HIGH_PRIORITY - 1);
        registerReceiver(new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) {
                String a = i.getAction();
                BluetoothDevice d = i.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
                if ((BluetoothDevice.ACTION_FOUND.equals(a) || BluetoothDevice.ACTION_NAME_CHANGED.equals(a)) && d != null) {
                    android.bluetooth.BluetoothClass bc = d.getBluetoothClass();
                    int major = bc == null ? -1 : bc.getMajorDeviceClass();
                    // Skip things that are clearly not headphones (phones, computers, etc.); keep audio + unknown.
                    boolean notAudio = major == android.bluetooth.BluetoothClass.Device.Major.PHONE
                            || major == android.bluetooth.BluetoothClass.Device.Major.COMPUTER
                            || major == android.bluetooth.BluetoothClass.Device.Major.IMAGING
                            || major == android.bluetooth.BluetoothClass.Device.Major.NETWORKING;
                    String nm = i.getStringExtra(BluetoothDevice.EXTRA_NAME);
                    if (nm == null) nm = d.getName();
                    Log.i(TAG, "bt found " + d.getAddress() + " name=" + nm + " class=" + (bc == null ? "?" : Integer.toHexString(bc.getDeviceClass())) + " type=" + d.getType());
                    if (!notAudio) synchronized (found) { found.put(d.getAddress(), d); }
                } else if (BluetoothDevice.ACTION_PAIRING_REQUEST.equals(a) && d != null) {
                    // auto-accept "just works"/numeric comparison pairing we started (needs BLUETOOTH_PRIVILEGED)
                    try {
                        d.setPairingConfirmation(true);
                        abortBroadcast();
                    } catch (Throwable t) {
                        Log.w(TAG, "auto-confirm pairing", t);
                    }
                }
                if ((BluetoothDevice.ACTION_ACL_CONNECTED.equals(a) || "android.bluetooth.a2dp.profile.action.CODEC_CONFIG_CHANGED".equals(a))
                        && d != null && d.getAddress().equals(pendingConnect)) {
                    main.postDelayed(() -> { pendingConnect = null; pushBt(); }, 1500);
                }
                pushBt();
            }
        }, f, Context.RECEIVER_EXPORTED);
    }

    // ---------------- Library ----------------
    File cacheFile() { return new File(getFilesDir(), "library.json"); }

    String readCache() {
        try {
            return new String(Files.readAllBytes(cacheFile().toPath()), StandardCharsets.UTF_8);
        } catch (Exception e) {
            return "[]";
        }
    }

    void scanLibrary() {
        File root = new File(Environment.getExternalStorageDirectory(), "Music");
        List<File> files = new ArrayList<>();
        walk(root, files, 0);
        files.sort((a, b) -> a.getPath().compareToIgnoreCase(b.getPath()));

        Map<String, JSONObject> old = new HashMap<>();
        try {
            JSONArray prev = new JSONArray(libraryJson);
            for (int i = 0; i < prev.length(); i++) {
                JSONObject o = prev.getJSONObject(i);
                old.put(o.getString("path") + "|" + o.optLong("mtime"), o);
            }
        } catch (Exception ignored) {}

        File artDir = new File(getFilesDir(), "art");
        artDir.mkdirs();
        JSONArray out = new JSONArray();
        for (File f : files) {
            try {
                JSONObject cached = old.get(f.getPath() + "|" + f.lastModified());
                if (cached != null) { out.put(cached); continue; }
                JSONObject o = new JSONObject();
                o.put("path", f.getPath());
                o.put("mtime", f.lastModified());
                String rel = f.getParent().substring(root.getPath().length());
                o.put("folder", "/Music" + rel);
                MediaMetadataRetriever r = new MediaMetadataRetriever();
                try {
                    r.setDataSource(f.getPath());
                    String title = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE);
                    String name = f.getName().replaceAll("\\.[^.]+$", "");
                    String artist = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST);
                    if (title == null || title.isEmpty()) {
                        int dash = name.indexOf(" - ");
                        if (dash > 0 && artist == null) { artist = name.substring(0, dash); title = name.substring(dash + 3); }
                        else title = name;
                    }
                    o.put("title", title);
                    o.put("artist", artist == null ? "" : artist);
                    String album = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM);
                    o.put("album", album == null ? "" : album);
                    String year = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_YEAR);
                    o.put("year", year == null ? "" : year);
                    String dur = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
                    o.put("duration", dur == null ? 0 : Long.parseLong(dur));
                    byte[] pic = r.getEmbeddedPicture();
                    if (pic != null) {
                        String key = Integer.toHexString((album + "|" + artist).hashCode());
                        File af = new File(artDir, key + ".img");
                        if (!af.exists()) try (FileOutputStream fo = new FileOutputStream(af)) { fo.write(pic); }
                        o.put("art", "file://" + af.getPath());
                    }
                } finally {
                    r.release();
                }
                out.put(o);
            } catch (Exception ex) {
                Log.w(TAG, "scan " + f, ex);
            }
        }
        String json = out.toString();
        if (!json.equals(libraryJson)) {
            libraryJson = json;
            try (FileOutputStream fo = new FileOutputStream(cacheFile())) {
                fo.write(json.getBytes(StandardCharsets.UTF_8));
            } catch (Exception ignored) {}
            js("R1.onLibrary(" + JSONObject.quote(json) + ")");
        }
        Log.i(TAG, "library: " + out.length() + " tracks");
    }

    void walk(File dir, List<File> out, int depth) {
        File[] list = dir.listFiles();
        if (list == null || depth > 6) return;
        for (File f : list) {
            if (f.getName().startsWith(".")) continue;
            if (f.isDirectory()) walk(f, out, depth + 1);
            else {
                String n = f.getName();
                int dot = n.lastIndexOf('.');
                if (dot > 0 && EXTS.contains(n.substring(dot + 1).toLowerCase(Locale.ROOT))) out.add(f);
            }
        }
    }

    // ---------------- Kiosk (device owner + lock task) ----------------
    // Unlock from the Mac:  adb shell am broadcast -a com.r1.audio.UNLOCK -p com.r1.audio
    // Remove completely:    adb shell dpm remove-active-admin com.r1.audio/.AdminReceiver
    boolean kiosk = false;

    void setupKiosk() {
        DevicePolicyManager dpm = (DevicePolicyManager) getSystemService(DEVICE_POLICY_SERVICE);
        if (!dpm.isDeviceOwnerApp(getPackageName())) return;
        ComponentName admin = new ComponentName(this, AdminReceiver.class);
        boolean unlocked = getSharedPreferences("kiosk", MODE_PRIVATE).getBoolean("unlocked", false);
        try {
            IntentFilter home = new IntentFilter(Intent.ACTION_MAIN);
            home.addCategory(Intent.CATEGORY_HOME);
            home.addCategory(Intent.CATEGORY_DEFAULT);
            dpm.addPersistentPreferredActivity(admin, home, new ComponentName(this, MainActivity.class));
            if (unlocked) {
                dpm.setLockTaskPackages(admin, new String[0]);
                dpm.setStatusBarDisabled(admin, false);
                return;
            }
            // Settings is allowed only so the Bluetooth pairing page can open.
            dpm.setLockTaskPackages(admin, new String[]{getPackageName(), "com.android.settings", "com.spotify.music",
                    "com.google.android.inputmethod.latin"});
            dpm.setLockTaskFeatures(admin, DevicePolicyManager.LOCK_TASK_FEATURE_NONE);
            dpm.setKeyguardDisabled(admin, true);
            dpm.setSystemSetting(admin, Settings.System.SCREEN_OFF_TIMEOUT, "30000");
            dpm.setStatusBarDisabled(admin, true);
            kiosk = true;
        } catch (Exception ex) {
            Log.w(TAG, "kiosk setup", ex);
        }
        registerReceiver(new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) {
                boolean lock = "com.r1.audio.LOCK".equals(i.getAction());
                getSharedPreferences("kiosk", MODE_PRIVATE).edit().putBoolean("unlocked", !lock).apply();
                if (lock) { setupKiosk(); startLockTask(); }
                else {
                    kiosk = false;
                    try { stopLockTask(); } catch (Exception ignored) {}
                    dpm.setLockTaskPackages(admin, new String[0]);
                    dpm.setStatusBarDisabled(admin, false);
                }
                Log.i(TAG, "kiosk " + (lock ? "locked" : "unlocked"));
            }
        }, kioskFilter(), KIOSK_SENDER_PERMISSION, null, Context.RECEIVER_EXPORTED);
    }

    // Only the adb shell may lock/unlock: it holds android.permission.DUMP, which
    // normal apps can never be granted (signature|privileged|development).
    static final String KIOSK_SENDER_PERMISSION = "android.permission.DUMP";

    static IntentFilter kioskFilter() {
        IntentFilter f = new IntentFilter("com.r1.audio.UNLOCK");
        f.addAction("com.r1.audio.LOCK");
        return f;
    }

    // Kiosk watchdog: other apps (Spotify UI, Settings) may only cover the player
    // while we deliberately allow it (Spotify sign-in/authorization, BT settings).
    boolean resumed = false;
    long allowExternalUntil = 0;
    final Runnable watchdog = new Runnable() {
        @Override
        public void run() {
            if (resumed || !kiosk) return;
            boolean allowed = (sp != null && sp.connecting) || System.currentTimeMillis() < allowExternalUntil;
            if (!allowed) {
                try {
                    startActivity(new Intent(MainActivity.this, MainActivity.class)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT));
                } catch (Exception ex) {
                    Log.w(TAG, "watchdog", ex);
                }
            }
            main.postDelayed(this, 1500);
        }
    };

    @Override
    protected void onPause() {
        super.onPause();
        resumed = false;
        main.removeCallbacks(watchdog);
        main.postDelayed(watchdog, 1500);
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        main.removeCallbacks(watchdog);
        if (kiosk) {
            try { startLockTask(); } catch (Exception ex) { Log.w(TAG, "lock task", ex); }
        }
    }

    // ---------------- Pocket mode ----------------
    void setPocket(boolean on) {
        pocket = on;
        DevicePolicyManager dpm = (DevicePolicyManager) getSystemService(DEVICE_POLICY_SERVICE);
        ComponentName admin = new ComponentName(this, AdminReceiver.class);
        if (on && dpm.isAdminActive(admin)) {
            dpm.lockNow();
            return;
        }
        WindowManager.LayoutParams lp = getWindow().getAttributes();
        lp.screenBrightness = on ? 0.0f : WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
        getWindow().setAttributes(lp);
    }

    // ---------------- JS bridge ----------------
    class Bridge {
        @JavascriptInterface public void play(String path) { main.post(() -> MainActivity.this.play(path)); }
        @JavascriptInterface public void pause() { main.post(() -> setPlaying(false)); }
        @JavascriptInterface public void resume() { main.post(() -> setPlaying(true)); }
        @JavascriptInterface public void stop() {
            main.post(() -> { synchronized (playerLock) { releasePlayer(); } updateSession(); });
        }
        @JavascriptInterface public void seek(int ms) {
            main.post(() -> { synchronized (playerLock) { if (player != null) player.seekTo(ms); } updateSession(); });
        }
        @JavascriptInterface public String state() {
            int pos = 0;
            synchronized (playerLock) {
                if (player != null) try { pos = player.getCurrentPosition(); } catch (Exception ignored) {}
            }
            return pos + "," + durationMs + "," + (playing ? "1" : "0");
        }
        @JavascriptInterface public float getVolume() { return volume(); }
        @JavascriptInterface public float setVolume(float v) {
            int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
            int idx = Math.round(Math.max(0f, Math.min(1f, v)) * max);
            am.setStreamVolume(AudioManager.STREAM_MUSIC, idx, 0);
            return max > 0 ? idx / (float) max : v;
        }
        @JavascriptInterface public int battery() { return battery; }
        @JavascriptInterface public String bluetooth() { return btJson(); }
        @JavascriptInterface public String library() { return libraryJson; }
        @JavascriptInterface public void rescan() { new Thread(MainActivity.this::scanLibrary, "scan").start(); }
        @JavascriptInterface public void tick() {}
        @JavascriptInterface public void click() {}
        @JavascriptInterface public void setPocket(boolean on) { main.post(() -> MainActivity.this.setPocket(on)); }
        // Real backlight via the device-owner system setting (persists, no extra permission).
        @JavascriptInterface public void setBrightness(float level) {
            main.post(() -> {
                int v = Math.round(Math.max(0.04f, Math.min(1f, level)) * 255);
                try {
                    DevicePolicyManager dpm = (DevicePolicyManager) getSystemService(DEVICE_POLICY_SERVICE);
                    ComponentName admin = new ComponentName(MainActivity.this, AdminReceiver.class);
                    dpm.setSystemSetting(admin, Settings.System.SCREEN_BRIGHTNESS_MODE, "0");
                    dpm.setSystemSetting(admin, Settings.System.SCREEN_BRIGHTNESS, String.valueOf(v));
                } catch (Throwable t) {
                    // not device owner: fall back to this window only
                    WindowManager.LayoutParams lp = getWindow().getAttributes();
                    lp.screenBrightness = v / 255f;
                    getWindow().setAttributes(lp);
                }
            });
        }
        @JavascriptInterface public float getBrightness() {
            try {
                return Settings.System.getInt(getContentResolver(), Settings.System.SCREEN_BRIGHTNESS) / 255f;
            } catch (Exception e) {
                return 0.8f;
            }
        }
        // Display density (wm density). Needs WRITE_SECURE_SETTINGS (granted via adb).
        @JavascriptInterface public int getDensity() {
            return getResources().getConfiguration().densityDpi;
        }
        @JavascriptInterface public void setDensity(int dpi) {
            new Thread(() -> {
                try {
                    Class<?> wmg = Class.forName("android.view.WindowManagerGlobal");
                    Object wms = wmg.getMethod("getWindowManagerService").invoke(null);
                    wms.getClass().getMethod("setForcedDisplayDensityForUser", int.class, int.class, int.class)
                            .invoke(wms, 0, dpi, 0 /* user 0 */);
                } catch (Throwable t) {
                    Log.w(TAG, "setDensity", t);
                }
            }).start();
        }
        @JavascriptInterface public void screenOff() {
            main.post(() -> {
                DevicePolicyManager dpm = (DevicePolicyManager) getSystemService(DEVICE_POLICY_SERVICE);
                try { dpm.lockNow(); } catch (Exception e) { Log.w(TAG, "lockNow", e); }
            });
        }
        @JavascriptInterface public void power(String action) {
            main.post(() -> {
                PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
                try {
                    synchronized (playerLock) { releasePlayer(); }
                    if ("reboot".equals(action)) {
                        pm.reboot(null);
                    } else if ("shutdown".equals(action)) {
                        PowerManager.class.getMethod("shutdown", boolean.class, String.class, boolean.class)
                                .invoke(pm, false, "userrequested", false);
                    }
                } catch (Throwable t) {
                    Log.w(TAG, "power " + action, t);
                }
            });
        }
        // ---- Spotify (App Remote) ----
        @JavascriptInterface public boolean spInstalled() { return sp.installed(); }
        @JavascriptInterface public void spConnect() {
            main.post(() -> { synchronized (playerLock) { releasePlayer(); } sp.connect(); });
        }
        @JavascriptInterface public void spBrowse(String req, String id) { main.post(() -> sp.browse(req, id)); }
        @JavascriptInterface public void spPlay(String uri) {
            main.post(() -> { synchronized (playerLock) { releasePlayer(); } sp.play(uri); });
        }
        @JavascriptInterface public void spPlayIndex(String ctx, int i) {
            main.post(() -> { synchronized (playerLock) { releasePlayer(); } sp.playIndex(ctx, i); });
        }
        @JavascriptInterface public void spPause() { main.post(sp::pause); }
        @JavascriptInterface public void spResume() { main.post(sp::resume); }
        @JavascriptInterface public void spNext() { main.post(sp::next); }
        @JavascriptInterface public void spPrev() { main.post(sp::prev); }
        @JavascriptInterface public void spSeek(int ms) { main.post(() -> sp.seek(ms)); }
        // ---- Spotify Web API (search / library) ----
        @JavascriptInterface public boolean spWebHasLogin() { return spWeb.hasLogin(); }
        @JavascriptInterface public void spWebLogin() { main.post(spWeb::login); }
        @JavascriptInterface public void spWebGet(String req, String path) { spWeb.get(req, path); }
        @JavascriptInterface public void spWebPost(String req, String path, String body) { spWeb.request(req, "POST", path, body); }
        @JavascriptInterface public boolean spWebHasAllScopes() { return spWeb.hasAllScopes(); }
        // ---- Wi-Fi networks (Settings → Wi-Fi Network) ----
        @JavascriptInterface public void wifiScan() { main.post(wifi::scan); }
        @JavascriptInterface public void wifiConnect(String ssid, String pass) { main.post(() -> wifi.connect(ssid, pass)); }
        @JavascriptInterface public void wifiForget(String ssid) { main.post(() -> wifi.forget(ssid)); }
        @JavascriptInterface public String wifiCurrent() { return wifi.current(); }
        // ---- Equalizer ----
        @JavascriptInterface public void setEq(String json) { main.post(() -> eq.set(json)); }
        @JavascriptInterface public String eqStatus() { return eq.status(); }
        @JavascriptInterface public void spLibState(String uri) { main.post(() -> sp.libState(uri)); }
        @JavascriptInterface public void spSetLiked(String uri, boolean liked) { main.post(() -> sp.setLiked(uri, liked)); }
        @JavascriptInterface public void btScan(boolean on) { main.post(() -> MainActivity.this.btScan(on)); }
        @JavascriptInterface public void btConnect(String a) { main.post(() -> MainActivity.this.btConnect(a)); }
        @JavascriptInterface public void btDisconnect(String a) { main.post(() -> MainActivity.this.btDisconnect(a)); }
        @JavascriptInterface public void btForget(String a) { main.post(() -> MainActivity.this.btForget(a)); }
        @JavascriptInterface public void openImeSettings() {
            allowExternalUntil = System.currentTimeMillis() + 180000;
            main.post(() -> {
                Intent i = getPackageManager().getLaunchIntentForPackage("com.google.android.inputmethod.latin");
                if (i == null) i = new Intent(Settings.ACTION_INPUT_METHOD_SETTINGS);
                startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            });
        }
        @JavascriptInterface public void openBluetoothSettings() {
            allowExternalUntil = System.currentTimeMillis() + 120000;
            main.post(() -> startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)));
        }
        @JavascriptInterface public boolean setWifi(boolean on) {
            try {
                WifiManager wm = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
                return wm.setWifiEnabled(on); // works when app is device owner
            } catch (Exception e) {
                return false;
            }
        }
    }
}

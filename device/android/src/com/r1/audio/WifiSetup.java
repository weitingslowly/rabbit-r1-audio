package com.r1.audio;

import android.app.admin.DevicePolicyManager;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.NetworkInfo;
import android.net.wifi.ScanResult;
import android.net.wifi.SupplicantState;
import android.net.wifi.WifiConfiguration;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Wi-Fi network scan / connect for the player's own Settings → Wi-Fi screen.
 * As Device Owner the app may still use WifiManager.addNetwork/enableNetwork.
 * JS callbacks: R1.onWifiList(json), R1.onWifiStatus(state, ssid)
 *   state = connected | auth_failed | failed | disconnected
 */
@SuppressWarnings("deprecation")
class WifiSetup {
    static final String TAG = "R1Wifi";
    final MainActivity a;
    final WifiManager wm;
    final Handler h = new Handler(Looper.getMainLooper());
    String pending; // SSID we are trying to join
    String lastConnected = "";
    final Runnable timeout = this::onTimeout;

    void onTimeout() {
        if (pending != null) {
            String s = pending;
            pending = null;
            a.js("R1.onWifiStatus('failed'," + JSONObject.quote(s) + ")");
        }
    }

    WifiSetup(MainActivity a) {
        this.a = a;
        this.wm = (WifiManager) a.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        IntentFilter f = new IntentFilter();
        f.addAction(WifiManager.SCAN_RESULTS_AVAILABLE_ACTION);
        f.addAction(WifiManager.NETWORK_STATE_CHANGED_ACTION);
        f.addAction(WifiManager.SUPPLICANT_STATE_CHANGED_ACTION);
        a.registerReceiver(new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) {
                String act = i.getAction();
                if (WifiManager.SCAN_RESULTS_AVAILABLE_ACTION.equals(act)) {
                    deliverList();
                } else if (WifiManager.NETWORK_STATE_CHANGED_ACTION.equals(act)) {
                    NetworkInfo ni = i.getParcelableExtra(WifiManager.EXTRA_NETWORK_INFO);
                    if (ni == null) return;
                    if (ni.isConnected()) {
                        String s = current();
                        if (s.isEmpty() || s.equals(lastConnected)) return;
                        lastConnected = s;
                        if (s.equals(pending)) { pending = null; h.removeCallbacks(timeout); }
                        a.js("R1.onWifiStatus('connected'," + JSONObject.quote(s) + ")");
                    } else if (ni.getState() == NetworkInfo.State.DISCONNECTED && !lastConnected.isEmpty()) {
                        String s = lastConnected;
                        lastConnected = "";
                        a.js("R1.onWifiStatus('disconnected'," + JSONObject.quote(s) + ")");
                    }
                } else if (WifiManager.SUPPLICANT_STATE_CHANGED_ACTION.equals(act)) {
                    int err = i.getIntExtra(WifiManager.EXTRA_SUPPLICANT_ERROR, -1);
                    if (err == WifiManager.ERROR_AUTHENTICATING && pending != null) {
                        String s = pending;
                        pending = null;
                        h.removeCallbacks(timeout);
                        WifiConfiguration cfg = find(s);
                        if (cfg != null) wm.removeNetwork(cfg.networkId);
                        a.js("R1.onWifiStatus('auth_failed'," + JSONObject.quote(s) + ")");
                    }
                }
            }
        }, f);
        lastConnected = current();
    }

    void ensureLocation() {
        // Scan results / SSID need location services on (Android 10+)
        try {
            DevicePolicyManager dpm = (DevicePolicyManager) a.getSystemService(Context.DEVICE_POLICY_SERVICE);
            ComponentName admin = new ComponentName(a, AdminReceiver.class);
            if (dpm.isDeviceOwnerApp(a.getPackageName())) dpm.setLocationEnabled(admin, true);
        } catch (Throwable t) {
            Log.w(TAG, "location", t);
        }
    }

    void scan() {
        ensureLocation();
        if (!wm.isWifiEnabled()) wm.setWifiEnabled(true);
        boolean ok = false;
        try { ok = wm.startScan(); } catch (Throwable t) { Log.w(TAG, "scan", t); }
        // Throttled or still enabling: deliver cached results now, retry once later
        deliverList();
        if (!ok) h.postDelayed(() -> { try { wm.startScan(); } catch (Throwable ignored) { } deliverList(); }, 3000);
    }

    String current() {
        try {
            WifiInfo info = wm.getConnectionInfo();
            if (info == null || info.getSupplicantState() != SupplicantState.COMPLETED) return "";
            String s = info.getSSID();
            if (s == null || s.equals(WifiManager.UNKNOWN_SSID)) return "";
            if (s.startsWith("\"") && s.endsWith("\"")) s = s.substring(1, s.length() - 1);
            return s;
        } catch (Throwable t) {
            return "";
        }
    }

    WifiConfiguration find(String ssid) {
        try {
            List<WifiConfiguration> l = wm.getConfiguredNetworks();
            if (l != null) for (WifiConfiguration c : l) if (("\"" + ssid + "\"").equals(c.SSID)) return c;
        } catch (Throwable t) {
            Log.w(TAG, "configured", t);
        }
        return null;
    }

    void deliverList() {
        try {
            Set<String> saved = new HashSet<>();
            List<WifiConfiguration> cl = wm.getConfiguredNetworks();
            if (cl != null) for (WifiConfiguration c : cl) if (c.SSID != null) saved.add(c.SSID.replace("\"", ""));
            String cur = current();
            Map<String, ScanResult> best = new HashMap<>();
            for (ScanResult r : wm.getScanResults()) {
                if (r.SSID == null || r.SSID.isEmpty()) continue;
                ScanResult b = best.get(r.SSID);
                if (b == null || r.level > b.level) best.put(r.SSID, r);
            }
            JSONArray arr = new JSONArray();
            for (ScanResult r : best.values()) {
                String caps = r.capabilities == null ? "" : r.capabilities;
                boolean enterprise = caps.contains("EAP") && !caps.contains("PSK") && !caps.contains("SAE");
                boolean secure = caps.contains("WPA") || caps.contains("WEP") || caps.contains("SAE") || caps.contains("PSK") || caps.contains("RSN");
                JSONObject o = new JSONObject();
                o.put("ssid", r.SSID);
                o.put("level", WifiManager.calculateSignalLevel(r.level, 5));
                o.put("secure", secure);
                o.put("enterprise", enterprise);
                o.put("saved", saved.contains(r.SSID));
                o.put("connected", r.SSID.equals(cur));
                arr.put(o);
            }
            a.js("R1.onWifiList(" + JSONObject.quote(arr.toString()) + ")");
        } catch (Throwable t) {
            Log.w(TAG, "list", t);
            a.js("R1.onWifiList('[]')");
        }
    }

    String capsOf(String ssid) {
        try {
            for (ScanResult r : wm.getScanResults()) if (ssid.equals(r.SSID)) return r.capabilities == null ? "" : r.capabilities;
        } catch (Throwable ignored) { }
        return "";
    }

    void connect(String ssid, String pass) {
        try {
            if (!wm.isWifiEnabled()) wm.setWifiEnabled(true);
            WifiConfiguration existing = find(ssid);
            int id;
            if (pass == null && existing != null) {
                id = existing.networkId;
            } else {
                if (existing != null) wm.removeNetwork(existing.networkId);
                WifiConfiguration c = new WifiConfiguration();
                c.SSID = "\"" + ssid + "\"";
                String caps = capsOf(ssid);
                if (pass == null || pass.isEmpty()) {
                    c.allowedKeyManagement.set(WifiConfiguration.KeyMgmt.NONE);
                } else {
                    if (caps.contains("SAE") && !caps.contains("PSK")) c.setSecurityParams(WifiConfiguration.SECURITY_TYPE_SAE);
                    c.preSharedKey = "\"" + pass + "\"";
                }
                id = wm.addNetwork(c);
            }
            if (id < 0) {
                a.js("R1.onWifiStatus('failed'," + JSONObject.quote(ssid) + ")");
                return;
            }
            pending = ssid;
            lastConnected = "";
            h.removeCallbacks(timeout);
            h.postDelayed(timeout, 25000);
            wm.enableNetwork(id, true);
            wm.reconnect();
        } catch (Throwable t) {
            Log.w(TAG, "connect", t);
            a.js("R1.onWifiStatus('failed'," + JSONObject.quote(ssid) + ")");
        }
    }

    void forget(String ssid) {
        WifiConfiguration c = find(ssid);
        if (c != null) wm.removeNetwork(c.networkId);
        if (ssid.equals(current())) wm.disconnect();
        h.postDelayed(this::deliverList, 800);
    }
}

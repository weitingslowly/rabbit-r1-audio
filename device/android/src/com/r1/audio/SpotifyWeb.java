package com.r1.audio;

import android.app.Dialog;
import android.content.SharedPreferences;
import android.net.Uri;
import android.util.Base64;
import android.util.Log;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;

/**
 * Spotify Web API access for search / library (Authorization Code + PKCE,
 * public client: no client secret on the device). Login happens once in an
 * in-app WebView; the refresh token is kept in app-private storage.
 */
class SpotifyWeb {
    static final String TAG = "R1SpWeb";
    static final String SCOPES = "user-read-private user-library-read playlist-read-private "
            + "playlist-read-collaborative user-follow-read playlist-modify-public playlist-modify-private";

    final MainActivity a;
    final SharedPreferences prefs;
    String verifier;
    Dialog dialog;

    SpotifyWeb(MainActivity a) {
        this.a = a;
        this.prefs = a.getSharedPreferences("spotify_web", 0);
    }

    boolean hasLogin() { return prefs.getString("refresh", null) != null; }

    /** True if every scope in SCOPES was granted (older logins lack playlist-modify). */
    boolean hasAllScopes() {
        String g = " " + prefs.getString("scope", "") + " ";
        for (String sc : SCOPES.split(" ")) if (!g.contains(" " + sc + " ")) return false;
        return true;
    }

    // ---------- login ----------
    void login() {
        if (dialog != null && dialog.isShowing()) return;
        byte[] r = new byte[48];
        new SecureRandom().nextBytes(r);
        verifier = b64(r);
        String challenge;
        try {
            challenge = b64(MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)));
        } catch (Exception e) {
            return;
        }
        String url = "https://accounts.spotify.com/authorize?response_type=code"
                + "&client_id=" + SpotifyLink.CLIENT_ID
                + "&redirect_uri=" + enc(SpotifyLink.REDIRECT)
                + "&code_challenge_method=S256&code_challenge=" + challenge
                + "&scope=" + enc(SCOPES);

        dialog = new Dialog(a, android.R.style.Theme_Black_NoTitleBar_Fullscreen);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        WebView w = new WebView(a);
        w.getSettings().setJavaScriptEnabled(true);
        w.getSettings().setDomStorageEnabled(true);
        CookieManager.getInstance().setAcceptCookie(true);
        w.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (u.toString().startsWith(SpotifyLink.REDIRECT)) {
                    String code = u.getQueryParameter("code");
                    dialog.dismiss();
                    if (code != null) new Thread(() -> exchange(code)).start();
                    else a.js("R1.onSpotifyWebLogin(false)");
                    return true;
                }
                return false;
            }
        });
        // No navigation bar on the R1 → explicit close button
        android.widget.FrameLayout root = new android.widget.FrameLayout(a);
        root.addView(w, new android.widget.FrameLayout.LayoutParams(-1, -1));
        android.widget.TextView close = new android.widget.TextView(a);
        close.setText("✕ 取消");
        close.setTextSize(15);
        close.setTextColor(0xFFFFFFFF);
        close.setBackgroundColor(0xCC000000);
        int p = (int) (10 * a.getResources().getDisplayMetrics().density);
        close.setPadding(p, p / 2, p, p / 2);
        close.setOnClickListener(v -> dialog.cancel());
        root.addView(close, new android.widget.FrameLayout.LayoutParams(-2, -2,
                android.view.Gravity.TOP | android.view.Gravity.END));
        dialog.setContentView(root, new ViewGroup.LayoutParams(-1, -1));
        dialog.setOnCancelListener(d -> a.js("R1.onSpotifyWebLogin(false)"));
        dialog.show();
        w.loadUrl(url);
    }

    void exchange(String code) {
        try {
            JSONObject j = postToken("grant_type=authorization_code&code=" + enc(code)
                    + "&redirect_uri=" + enc(SpotifyLink.REDIRECT)
                    + "&client_id=" + SpotifyLink.CLIENT_ID + "&code_verifier=" + verifier);
            save(j);
            a.js("R1.onSpotifyWebLogin(true)");
        } catch (Exception e) {
            Log.w(TAG, "exchange", e);
            a.js("R1.onSpotifyWebLogin(false)");
        }
    }

    void save(JSONObject j) {
        SharedPreferences.Editor e = prefs.edit();
        e.putString("access", j.optString("access_token"));
        e.putLong("expires", System.currentTimeMillis() + (j.optLong("expires_in", 3600) - 60) * 1000);
        if (j.has("refresh_token")) e.putString("refresh", j.optString("refresh_token"));
        if (j.has("scope")) e.putString("scope", j.optString("scope"));
        e.apply();
    }

    synchronized String token() throws Exception {
        String t = prefs.getString("access", null);
        if (t != null && System.currentTimeMillis() < prefs.getLong("expires", 0)) return t;
        String rt = prefs.getString("refresh", null);
        if (rt == null) return null;
        JSONObject j = postToken("grant_type=refresh_token&refresh_token=" + enc(rt)
                + "&client_id=" + SpotifyLink.CLIENT_ID);
        save(j);
        return j.optString("access_token");
    }

    JSONObject postToken(String body) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL("https://accounts.spotify.com/api/token").openConnection();
        c.setRequestMethod("POST");
        c.setDoOutput(true);
        c.setConnectTimeout(10000);
        c.setReadTimeout(15000);
        c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
        try (OutputStream o = c.getOutputStream()) { o.write(body.getBytes(StandardCharsets.UTF_8)); }
        int code = c.getResponseCode();
        String resp = read(code < 400 ? c.getInputStream() : c.getErrorStream());
        if (code >= 400) throw new Exception("token " + code + " " + resp);
        return new JSONObject(resp);
    }

    // ---------- API ----------
    /** GET https://api.spotify.com{path}; result to R1.onSpotifyWeb(req, status, body). */
    void get(String req, String path) { request(req, "GET", path, null); }

    void request(String req, String method, String path, String jsonBody) {
        new Thread(() -> {
            int status = 0;
            String body = "";
            try {
                String t = token();
                if (t == null) {
                    status = 401;
                    body = "{\"error\":\"login_required\"}";
                } else {
                    HttpURLConnection c = (HttpURLConnection) new URL("https://api.spotify.com" + path).openConnection();
                    c.setConnectTimeout(10000);
                    c.setReadTimeout(15000);
                    c.setRequestProperty("Authorization", "Bearer " + t);
                    if (!"GET".equals(method)) {
                        c.setRequestMethod(method);
                        if (jsonBody != null) {
                            c.setDoOutput(true);
                            c.setRequestProperty("Content-Type", "application/json");
                            try (OutputStream o = c.getOutputStream()) { o.write(jsonBody.getBytes(StandardCharsets.UTF_8)); }
                        }
                    }
                    status = c.getResponseCode();
                    body = read(status < 400 ? c.getInputStream() : c.getErrorStream());
                }
            } catch (Exception e) {
                Log.w(TAG, method + " " + path, e);
                status = 0;
                body = "{\"error\":" + JSONObject.quote(String.valueOf(e.getMessage())) + "}";
            }
            a.js("R1.onSpotifyWeb(" + JSONObject.quote(req) + "," + status + "," + JSONObject.quote(body) + ")");
        }, "spweb").start();
    }

    static String read(InputStream in) throws Exception {
        if (in == null) return "";
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
        in.close();
        return b.toString("UTF-8");
    }

    static String b64(byte[] d) {
        return Base64.encodeToString(d, Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP);
    }

    static String enc(String s) {
        try { return URLEncoder.encode(s, "UTF-8"); } catch (Exception e) { return s; }
    }
}

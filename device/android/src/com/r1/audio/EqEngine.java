package com.r1.audio;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.audiofx.AudioEffect;
import android.media.audiofx.DynamicsProcessing;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashMap;
import java.util.Map;

/**
 * System-wide EQ for the player's Equalizer screen.
 * JS sends the target response sampled on N log-spaced bands (cutoff + gain);
 * applied with DynamicsProcessing pre-EQ + a safety limiter.
 * Primary: global output mix (session 0) so Spotify is covered too.
 * Fallback: per-session effects for sessions announced via
 * ACTION_OPEN_AUDIO_EFFECT_CONTROL_SESSION (Spotify) and our own MediaPlayer.
 */
class EqEngine {
    static final String TAG = "R1Eq";
    final MainActivity a;
    final Map<Integer, DynamicsProcessing> fx = new HashMap<>();
    boolean globalOk = false;
    boolean enabled = false;
    float[] cutoffs = new float[0];
    float[] gains = new float[0];
    float inputGain = 0f;

    EqEngine(MainActivity a) {
        this.a = a;
        IntentFilter f = new IntentFilter();
        f.addAction(AudioEffect.ACTION_OPEN_AUDIO_EFFECT_CONTROL_SESSION);
        f.addAction(AudioEffect.ACTION_CLOSE_AUDIO_EFFECT_CONTROL_SESSION);
        a.registerReceiver(new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) {
                int s = i.getIntExtra(AudioEffect.EXTRA_AUDIO_SESSION, AudioEffect.ERROR_BAD_VALUE);
                if (s <= 0) return;
                Log.i(TAG, i.getAction() + " session=" + s + " pkg=" + i.getStringExtra(AudioEffect.EXTRA_PACKAGE_NAME));
                if (AudioEffect.ACTION_OPEN_AUDIO_EFFECT_CONTROL_SESSION.equals(i.getAction())) attach(s);
                else detach(s);
            }
        }, f, Context.RECEIVER_EXPORTED);
    }

    /** json: {"enabled":bool,"input":dB,"bands":[[cutoffHz,gainDb],...]} */
    void set(String json) {
        try {
            JSONObject o = new JSONObject(json);
            enabled = o.optBoolean("enabled");
            inputGain = (float) o.optDouble("input", 0);
            JSONArray b = o.getJSONArray("bands");
            int n = b.length();
            float[] c = new float[n], g = new float[n];
            for (int i = 0; i < n; i++) {
                c[i] = (float) b.getJSONArray(i).getDouble(0);
                g[i] = (float) b.getJSONArray(i).getDouble(1);
            }
            boolean rebuild = c.length != cutoffs.length;
            cutoffs = c;
            gains = g;
            if (rebuild) {
                for (DynamicsProcessing d : fx.values()) release(d);
                fx.clear();
                globalOk = false;
            }
            if (fx.isEmpty()) attach(0);
            for (DynamicsProcessing d : fx.values()) apply(d);
        } catch (Throwable t) {
            Log.w(TAG, "set", t);
        }
    }

    void attach(int session) {
        if (cutoffs.length == 0 || fx.containsKey(session)) return;
        if (session != 0 && globalOk) return; // global already covers it
        try {
            DynamicsProcessing.Config cfg = new DynamicsProcessing.Config.Builder(
                    DynamicsProcessing.VARIANT_FAVOR_FREQUENCY_RESOLUTION, 2,
                    true, cutoffs.length, false, 0, false, 0, true).build();
            DynamicsProcessing d = new DynamicsProcessing(Integer.MAX_VALUE, session, cfg);
            fx.put(session, d);
            if (session == 0) globalOk = true;
            apply(d);
            Log.i(TAG, "attached session " + session + " bands=" + cutoffs.length);
        } catch (Throwable t) {
            Log.w(TAG, "attach session " + session + " failed: " + t);
        }
    }

    void detach(int session) {
        DynamicsProcessing d = fx.remove(session);
        if (d != null) release(d);
    }

    void release(DynamicsProcessing d) {
        try { d.setEnabled(false); d.release(); } catch (Throwable ignored) { }
    }

    void apply(DynamicsProcessing d) {
        try {
            DynamicsProcessing.Eq eq = new DynamicsProcessing.Eq(true, true, cutoffs.length);
            for (int i = 0; i < cutoffs.length; i++) {
                DynamicsProcessing.EqBand band = eq.getBand(i);
                band.setEnabled(true);
                band.setCutoffFrequency(cutoffs[i]);
                band.setGain(enabled ? gains[i] : 0f);
            }
            d.setPreEqAllChannelsTo(eq);
            d.setInputGainAllChannelsTo(enabled ? inputGain : 0f);
            // safety limiter: attack 1ms, release 60ms, ratio 10, threshold -1 dB
            d.setLimiterAllChannelsTo(new DynamicsProcessing.Limiter(true, true, 0, 1f, 60f, 10f, -1f, 0f));
            d.setEnabled(enabled);
        } catch (Throwable t) {
            Log.w(TAG, "apply", t);
        }
    }

    String status() {
        return "{\"global\":" + globalOk + ",\"sessions\":" + fx.keySet() + ",\"enabled\":" + enabled + "}";
    }
}

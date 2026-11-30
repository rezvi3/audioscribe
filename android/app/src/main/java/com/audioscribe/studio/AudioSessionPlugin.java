package com.audioscribe.studio;

import android.content.Intent;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AudioSession")
public class AudioSessionPlugin extends Plugin {
    private static AudioSessionPlugin instance;

    @Override
    public void load() {
        super.load();
        instance = this;
    }

    public static void dispatchMediaAction(String action) {
        if (instance != null) {
            JSObject payload = new JSObject();
            payload.put("action", action);
            instance.notifyListeners("mediaAction", payload);
        }
    }

    @PluginMethod
    public void updateSession(PluginCall call) {
        String title = call.getString("title", "AudioScribe");
        String chapter = call.getString("chapter", "Playing");
        String author = call.getString("author", "AudioScribe");
        boolean isPlaying = Boolean.TRUE.equals(call.getBoolean("isPlaying", true));

        Intent intent = new Intent(getContext(), AudioForegroundService.class);
        intent.setAction(AudioForegroundService.ACTION_UPDATE);
        intent.putExtra("title", title);
        intent.putExtra("chapter", chapter);
        intent.putExtra("author", author);
        intent.putExtra("isPlaying", isPlaying);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getContext().startForegroundService(intent);
        } else {
            getContext().startService(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void stopSession(PluginCall call) {
        Intent intent = new Intent(getContext(), AudioForegroundService.class);
        getContext().stopService(intent);
        call.resolve();
    }
}

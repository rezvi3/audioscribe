#!/usr/bin/env node
/**
 * AudioScribe Native Android Build Pipeline
 * 1. Builds production PWA web assets (`dist/`)
 * 2. Initializes Capacitor Android platform (`npx cap add android`) if not yet created
 * 3. Installs custom Native Android `AudioForegroundService` + `AudioSessionPlugin`
 *    (WakeLock + Lock-screen Media Notification controls + Headphone Becoming-Noisy pause
 *    + WebView `mediaPlaybackRequiresUserGesture = false` for gapless background chunk transitions)
 * 4. Syncs Capacitor (`npx cap sync android`) & compiles `app-debug.apk` via Gradle + JDK 17
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const androidDir = path.join(root, 'android');
const ANDROID_SDK = process.env.ANDROID_HOME || '/home/rezvi/android-toolchain/android-sdk';
const JDK_DIR = process.env.JAVA_HOME || '/home/rezvi/android-toolchain/jdk-17.0.20.1+1';

if (!fs.existsSync(ANDROID_SDK)) {
  console.error(`[Android Build] ANDROID_HOME not found at ${ANDROID_SDK}`);
  process.exit(1);
}
if (!fs.existsSync(JDK_DIR)) {
  console.error(`[Android Build] JAVA_HOME not found at ${JDK_DIR}`);
  process.exit(1);
}

const env = {
  ...process.env,
  ANDROID_HOME: ANDROID_SDK,
  ANDROID_SDK_ROOT: ANDROID_SDK,
  JAVA_HOME: JDK_DIR,
  PATH: `${path.join(JDK_DIR, 'bin')}:${path.join(ANDROID_SDK, 'platform-tools')}:${process.env.PATH}`
};

console.log('\n======================================================');
console.log(' AUDIOSCRIBE NATIVE ANDROID BUILD PIPELINE');
console.log('======================================================\n');

// 1. Ensure dist/ exists
if (!fs.existsSync(path.join(root, 'dist', 'index.html'))) {
  console.log('[1/5] Building production web bundle...');
  execSync('npm run build:web', { cwd: root, env, stdio: 'inherit' });
} else {
  console.log('[1/5] Using up-to-date dist/ web bundle.');
}

// 2. Add Android platform if missing
if (!fs.existsSync(androidDir)) {
  console.log('[2/5] Scaffolding fresh Capacitor Android project...');
  execSync('npx cap add android', { cwd: root, env, stdio: 'inherit' });
} else {
  console.log('[2/5] Capacitor Android project directory exists.');
}

// 3. Inject Native Foreground Audio Service, Capacitor Plugin, MainActivity & Manifest permissions
console.log('[3/5] Installing native AudioForegroundService & AudioSessionPlugin...');
const javaPkgDir = path.join(androidDir, 'app/src/main/java/com/audioscribe/studio');
fs.mkdirSync(javaPkgDir, { recursive: true });

fs.writeFileSync(
  path.join(javaPkgDir, 'AudioSessionPlugin.java'),
  `package com.audioscribe.studio;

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
`
);

fs.writeFileSync(
  path.join(javaPkgDir, 'AudioForegroundService.java'),
  `package com.audioscribe.studio;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

public class AudioForegroundService extends Service {
    public static final String ACTION_UPDATE = "com.audioscribe.studio.UPDATE";
    public static final String ACTION_CMD = "com.audioscribe.studio.MEDIA_CMD";
    private static final String CHANNEL_ID = "audioscribe_playback_channel";
    private static final int NOTIF_ID = 4201;

    private PowerManager.WakeLock wakeLock;
    private boolean receiversRegistered = false;

    private final BroadcastReceiver noisyReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) {
                AudioSessionPlugin.dispatchMediaAction("pause");
            } else if (ACTION_CMD.equals(intent.getAction())) {
                String cmd = intent.getStringExtra("cmd");
                if (cmd != null) {
                    AudioSessionPlugin.dispatchMediaAction(cmd);
                }
            }
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "AudioScribe::PlaybackWakeLock");
            wakeLock.setReferenceCounted(false);
        }
        IntentFilter filter = new IntentFilter();
        filter.addAction(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        filter.addAction(ACTION_CMD);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(noisyReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(noisyReceiver, filter);
        }
        receiversRegistered = true;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String title = intent != null && intent.getStringExtra("title") != null
                ? intent.getStringExtra("title")
                : "AudioScribe";
        String chapter = intent != null && intent.getStringExtra("chapter") != null
                ? intent.getStringExtra("chapter")
                : "Audiobook Ready";
        boolean isPlaying = intent == null || intent.getBooleanExtra("isPlaying", true);

        if (wakeLock != null) {
            if (isPlaying && !wakeLock.isHeld()) {
                wakeLock.acquire(4 * 60 * 60 * 1000L);
            } else if (!isPlaying && wakeLock.isHeld()) {
                wakeLock.release();
            }
        }

        Notification notification = buildNotification(title, chapter, isPlaying);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(NOTIF_ID, notification);
        }
        return START_STICKY;
    }

    private PendingIntent makeCmdIntent(String cmd, int reqCode) {
        Intent i = new Intent(ACTION_CMD);
        i.setPackage(getPackageName());
        i.putExtra("cmd", cmd);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(this, reqCode, i, flags);
    }

    private Notification buildNotification(String title, String chapter, boolean isPlaying) {
        Intent launchIntent = new Intent(this, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
                this, 0, launchIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        return new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_lock_silent_mode_off)
                .setContentTitle(title)
                .setContentText(chapter)
                .setContentIntent(contentIntent)
                .setOngoing(isPlaying)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .addAction(android.R.drawable.ic_media_previous, "Prev", makeCmdIntent("prev", 101))
                .addAction(
                        isPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                        isPlaying ? "Pause" : "Play",
                        makeCmdIntent(isPlaying ? "pause" : "play", 102)
                )
                .addAction(android.R.drawable.ic_media_next, "Next", makeCmdIntent("next", 103))
                .build();
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "AudioScribe Playback",
                    NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Background audiobook narration controls");
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.createNotificationChannel(channel);
            }
        }
    }

    @Override
    public void onDestroy() {
        if (receiversRegistered) {
            unregisterReceiver(noisyReceiver);
            receiversRegistered = false;
        }
        if (wakeLock != null && wakeLock.isHeld()) {
            wakeLock.release();
        }
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
`
);

fs.writeFileSync(
  path.join(javaPkgDir, 'MainActivity.java'),
  `package com.audioscribe.studio;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.webkit.WebSettings;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AudioSessionPlugin.class);
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        if (window != null) {
            WindowCompat.setDecorFitsSystemWindows(window, false);
            window.setStatusBarColor(Color.parseColor("#0D0D0F"));
            window.setNavigationBarColor(Color.parseColor("#0D0D0F"));
            WindowInsetsControllerCompat controller =
                    WindowCompat.getInsetsController(window, window.getDecorView());
            if (controller != null) {
                controller.setAppearanceLightStatusBars(false);
                controller.setAppearanceLightNavigationBars(false);
            }
        }

        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            contentView.setBackgroundColor(Color.parseColor("#0D0D0F"));
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (v, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
        }

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebSettings settings = getBridge().getWebView().getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
        }
    }
}
`
);

// Patch AndroidManifest.xml idempotently
const manifestPath = path.join(androidDir, 'app/src/main/AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf8');
if (!manifest.includes('AudioForegroundService')) {
  manifest = manifest.replace(
    '</application>',
    `        <service
            android:name=".AudioForegroundService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="mediaPlayback" />
    </application>`
  );
}
const perms = [
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
  'android.permission.WAKE_LOCK',
  'android.permission.POST_NOTIFICATIONS'
];
for (const perm of perms) {
  if (!manifest.includes(perm)) {
    manifest = manifest.replace(
      '<application',
      `<uses-permission android:name="${perm}" />\n    <application`
    );
  }
}
fs.writeFileSync(manifestPath, manifest);

// Write local.properties so Gradle always finds the SDK even if invoked directly
fs.writeFileSync(
  path.join(androidDir, 'local.properties'),
  `sdk.dir=${ANDROID_SDK.replace(/\\/g, '\\\\')}\n`
);

// 4. Sync Capacitor web assets to Android
console.log('[4/5] Syncing web bundle & plugins into Android project...');
execSync('npx cap sync android', { cwd: root, env, stdio: 'inherit' });

// Align Capacitor 7 Gradle modules with local Temurin JDK 17 toolchain
const gradleFilesToAlign = [
  path.join(androidDir, 'app/build.gradle'),
  path.join(androidDir, 'app/capacitor.build.gradle'),
  path.join(androidDir, 'capacitor-cordova-android-plugins/build.gradle'),
  path.join(root, 'node_modules/@capacitor/android/capacitor/build.gradle'),
  path.join(root, 'node_modules/@capacitor/filesystem/android/build.gradle'),
  path.join(root, 'node_modules/@capacitor/share/android/build.gradle')
];
for (const gf of gradleFilesToAlign) {
  if (fs.existsSync(gf)) {
    const orig = fs.readFileSync(gf, 'utf8');
    const updated = orig
      .replace(/JavaVersion\.VERSION_21/g, 'JavaVersion.VERSION_17')
      .replace(/jvmToolchain\s*\(\s*21\s*\)/g, 'jvmToolchain(17)');
    if (updated !== orig) {
      fs.writeFileSync(gf, updated);
    }
  }
}

// 5. Compile APK via Gradle
console.log('[5/5] Compiling app-debug.apk via Gradle...');
execSync('./gradlew assembleDebug --no-daemon', { cwd: androidDir, env, stdio: 'inherit' });

const apkPath = path.join(androidDir, 'app/build/outputs/apk/debug/app-debug.apk');
if (!fs.existsSync(apkPath)) {
  console.error('[Android Build] Expected APK missing after assembleDebug!');
  process.exit(1);
}
const sizeMb = (fs.statSync(apkPath).size / (1024 * 1024)).toFixed(2);
console.log(`\n[Android Build] SUCCESS: ${apkPath} (${sizeMb} MB)\n`);

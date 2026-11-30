package com.audioscribe.studio;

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

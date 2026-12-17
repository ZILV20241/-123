package com.stoneradar.agent;

import android.app.AlarmManager;
import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class AgentService extends Service {
    private static final String TAG = "StoneRadar";
    private static final String CHANNEL = "stone_radar_agent";
    private static final int NOTIFICATION_ID = 20261216;
    private static final int ROUND_ALARM_ID = 20261217;
    private static final String ACTION_ROUND_DUE = "com.stoneradar.agent.ROUND_DUE";
    private static final Pattern NUMERIC = Pattern.compile("^[0-9]+(\\.[0-9]+)?万?$");
    private static final Pattern MINUTES_AGO = Pattern.compile("^([0-9]+)分钟前$");
    private static final Pattern HOURS_AGO = Pattern.compile("^([0-9]+)小时前$");
    private static final Pattern DY_DATE = Pattern.compile("^[0-9]+[.:-][0-9]+$");
    private static final String[] XHS_CHROME = {
            "搜索", "进店", "全部", "用户", "商品", "问一问", "直播中",
            "搜索范围", "位置距离", "筛选", "综合", "最新", "地点", "附近",
            "相关搜索", "猜你想搜", "历史记录", "大家都在搜", "返回", "取消", "确定", "清空",
            "发布时间", "最新发布", "综合排序", "最新笔记"
    };

    private SharedPreferences prefs;
    private NotificationManager notifications;
    private volatile boolean active = true;
    private volatile long blockedUntil = 0L;
    private volatile String blockReason = "";
    private volatile long roundDue = 0L;
    private volatile String immediateWord = "";
    private volatile boolean immediateRound = false;
    private volatile boolean roundActive = false;
    private Thread worker;
    private PowerManager.WakeLock cpuLock;
    private PowerManager.WakeLock screenLock;
    private KeyguardManager.KeyguardLock keyguardLock;
    private final Map<String, Long> nextDue = new LinkedHashMap<>();
    private final List<KeywordPlan> roundQueue = new ArrayList<>();

    private static class KeywordPlan {
        String text;
        int intervalMinutes;
        int lookbackHours;
        boolean enabled;
    }

    public static class Post {
        String platform, kind, keyword, author, title, body, url, publishedAt, clientKey;
        String sourceId;
        long followers, likes, comments, favorites, shares;

        JSONObject json() throws Exception {
            JSONObject item = new JSONObject();
            item.put("platform", platform);
            item.put("sourceId", sourceId);
            if (clientKey != null && !clientKey.isEmpty()) item.put("clientKey", clientKey);
            item.put("kind", kind);
            item.put("author", author);
            item.put("followers", followers);
            item.put("title", title);
            item.put("text", body == null || body.isEmpty() ? title : body);
            item.put("likes", likes);
            item.put("comments", comments);
            item.put("favorites", favorites);
            item.put("shares", shares);
            if (keyword != null && !keyword.isEmpty()) item.put("keyword", keyword);
            if (publishedAt != null && !publishedAt.isEmpty()) item.put("publishedAt", publishedAt);
            if (url != null && url.startsWith("https://")) item.put("url", url);
            return item;
        }
    }

    @Override public void onCreate() {
        super.onCreate();
        prefs = getSharedPreferences("stone_agent", MODE_PRIVATE);
        blockedUntil = prefs.getLong("blocked_until", 0L);
        blockReason = prefs.getString("block_reason", "");
        roundDue = prefs.getLong("round_due", 0L);
        if (roundDue <= 0L) {
            long lastStarted = prefs.getLong("round_started_at", 0L);
            long intervalSeconds = prefs.getLong("collect_interval_seconds", AgentConfig.DEFAULT_COLLECT_INTERVAL_SECONDS);
            if (lastStarted > 0L) roundDue = lastStarted + Math.max(300L, intervalSeconds) * 1000L;
        }
        scheduleRoundAlarm(roundDue);
        notifications = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        createChannel();
        startForeground(NOTIFICATION_ID, notification("正在启动采集服务"));
        acquirePower();
        worker = new Thread(this::runLoop, "StoneRadarWorker");
        worker.start();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_ROUND_DUE.equals(intent.getAction())) {
            long now = System.currentTimeMillis();
            roundDue = roundDue > 0L ? Math.min(roundDue, now) : now;
            wakeScreen();
            status("定时唤醒 · 准备开始采集", true);
        }
        startForeground(NOTIFICATION_ID, notification(prefs.getString("status", "自动采集运行中")));
        return START_STICKY;
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public void onDestroy() {
        active = false;
        if (worker != null) worker.interrupt();
        releasePower();
        super.onDestroy();
    }

    private void acquirePower() {
        PowerManager power = (PowerManager) getSystemService(POWER_SERVICE);
        cpuLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "StoneRadar:cpu");
        cpuLock.setReferenceCounted(false);
        screenLock = power.newWakeLock(
                PowerManager.SCREEN_BRIGHT_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP,
                "StoneRadar:screen");
        screenLock.setReferenceCounted(false);
        KeyguardManager keyguard = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || !keyguard.isDeviceSecure()) {
            keyguardLock = keyguard.newKeyguardLock("StoneRadar");
            keyguardLock.disableKeyguard();
        }
    }

    private void releasePower() {
        allowScreenSleep();
        if (keyguardLock != null) keyguardLock.reenableKeyguard();
        if (cpuLock != null && cpuLock.isHeld()) cpuLock.release();
    }

    private void wakeScreen() {
        if (screenLock != null && !screenLock.isHeld()) screenLock.acquire();
    }

    private void holdCpu() {
        if (cpuLock != null && !cpuLock.isHeld()) cpuLock.acquire();
    }

    private void releaseCpu() {
        if (cpuLock != null && cpuLock.isHeld()) cpuLock.release();
    }

    private void scheduleRoundAlarm(long dueAt) {
        if (dueAt <= 0L) return;
        AlarmManager alarms = (AlarmManager) getSystemService(ALARM_SERVICE);
        if (alarms == null) return;
        Intent intent = new Intent(this, AgentService.class).setAction(ACTION_ROUND_DUE);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pending = PendingIntent.getService(this, ROUND_ALARM_ID, intent, flags);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, dueAt, pending);
        } else {
            alarms.setExact(AlarmManager.RTC_WAKEUP, dueAt, pending);
        }
    }

    private void allowScreenSleep() {
        if (screenLock != null && screenLock.isHeld()) screenLock.release();
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, "舆镜自动采集", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("手机端舆情采集与上传服务");
            notifications.createNotificationChannel(channel);
        }
    }

    private Notification notification(String text) {
        Intent open = new Intent(this, MainActivity.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pending = PendingIntent.getActivity(this, 0, open, flags);
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL)
                : new Notification.Builder(this);
        return builder.setContentTitle("舆镜采集端")
                .setContentText(text)
                .setSmallIcon(android.R.drawable.stat_notify_sync)
                .setContentIntent(pending)
                .setOngoing(true)
                .build();
    }

    private void status(String value, boolean notify) {
        Log.i(TAG, value);
        prefs.edit().putString("status", value).apply();
        if (notify) notifications.notify(NOTIFICATION_ID, notification(value));
    }

    private void runLoop() {
        long nextHeartbeat = 0L;
        long nextCommandPoll = 0L;
        while (active) {
            long now = System.currentTimeMillis();
            try {
                if (blockedUntil > 0L && now >= blockedUntil) {
                    blockedUntil = 0L;
                    blockReason = "";
                    prefs.edit().remove("blocked_until").remove("block_reason").apply();
                    status("风控冷却结束，恢复自动采集", true);
                    reportProgress("风控冷却结束，恢复采集");
                }
                if (now >= nextHeartbeat) {
                    try {
                        JSONObject response = postItems(new JSONArray(), null);
                        applyConfig(response);
                        prefs.edit().putString("last_heartbeat", time()).apply();
                        status(blockedUntil > now ? "风控暂停至 " + timeAt(blockedUntil) + " · " + (blockReason.isEmpty() ? "等待人工验证" : blockReason) : !withinCollectionWindow(now) ? "非采集时段 · 心跳正常 · " + time() : "心跳正常 · " + time(), false);
                    } catch (Exception error) {
                        status("心跳失败：" + shortError(error), true);
                        Log.e(TAG, "heartbeat", error);
                    }
                    nextHeartbeat = now + AgentConfig.HEARTBEAT_MILLIS;
                }
                if (now >= nextCommandPoll) {
                    try {
                        JSONObject commandResponse = postItems(new JSONArray(), null);
                        applyConfig(commandResponse);
                    } catch (Exception error) {
                        Log.e(TAG, "command poll", error);
                    }
                    nextCommandPoll = now + 5000L;
                }

                if (immediateRound && !roundActive && now >= blockedUntil) {
                    wakeScreen();
                    if (StoneAccessibilityService.isConnected()) beginRound(now, "立即采集整轮");
                }
                if (!immediateWord.isEmpty() && now >= blockedUntil && StoneAccessibilityService.isConnected()) {
                    String word = immediateWord;
                    immediateWord = "";
                    KeywordPlan plan = findPlan(word);
                    boolean standalone = !roundActive;
                    if (standalone) {
                        wakeScreen();
                        holdCpu();
                    }
                    runCollection(word, plan == null ? 0 : plan.lookbackHours);
                    if (standalone) {
                        releaseCpu();
                        allowScreenSleep();
                    }
                }
                if (!roundActive && now >= roundDue && now >= blockedUntil && !withinCollectionWindow(now)) {
                    long next = nextCollectionStart(now);
                    roundDue = next;
                    prefs.edit().putLong("round_due", roundDue).apply();
                    scheduleRoundAlarm(roundDue);
                    status("非采集时段，等待 " + String.format(Locale.US, "%02d:00", prefs.getInt("active_start_hour", 8)), false);
                    reportProgress("非采集时段 · 等待 " + String.format(Locale.US, "%02d:00", prefs.getInt("active_start_hour", 8)));
                }
                if (!roundActive && now >= roundDue && now >= blockedUntil && withinCollectionWindow(now)) {
                    wakeScreen();
                    if (StoneAccessibilityService.isConnected()) beginRound(now, "开始新一轮采集");
                }
                if (roundActive && now >= blockedUntil) {
                    if (!withinCollectionWindow(now)) {
                        status("到达停止时段，剩余关键词将在下个采集时段继续", false);
                    } else if (!StoneAccessibilityService.isConnected()) {
                        status("等待开启无障碍权限", true);
                        reportProgress("等待开启无障碍权限");
                    } else if (!roundQueue.isEmpty()) {
                        KeywordPlan plan = roundQueue.remove(0);
                        runCollection(plan.text, plan.lookbackHours);
                        if (roundQueue.isEmpty()) {
                            roundActive = false;
                            releaseCpu();
                            allowScreenSleep();
                            status("整轮采集完成 · " + time(), true);
                            reportProgress("整轮采集完成 · " + loadPlans().stream().filter(p -> p.enabled).count() + "个关键词");
                        }
                    }
                }
                Thread.sleep(1000L);
            } catch (InterruptedException ignored) {
                break;
            } catch (Exception error) {
                status("服务异常：" + shortError(error), true);
                Log.e(TAG, "loop", error);
                try { Thread.sleep(5000L); } catch (InterruptedException ignored) { break; }
            }
        }
    }

    private void beginRound(long now, String label) {
        roundQueue.clear();
        for (KeywordPlan plan : loadPlans()) if (plan.enabled) roundQueue.add(plan);
        if (roundQueue.isEmpty()) {
            allowScreenSleep();
            return;
        }
        immediateRound = false;
        roundActive = true;
        wakeScreen();
        holdCpu();
        long intervalSeconds = prefs.getLong("collect_interval_seconds", AgentConfig.DEFAULT_COLLECT_INTERVAL_SECONDS);
        roundDue = now + Math.max(300L, intervalSeconds) * 1000L;
        prefs.edit().putLong("round_due", roundDue).putLong("round_started_at", now).apply();
        scheduleRoundAlarm(roundDue);
        status(label + " · " + roundQueue.size() + " 个关键词", true);
        reportProgress(label + " · " + roundQueue.size() + "个关键词");
    }

    private void applyConfig(JSONObject response) {
        long interval = response.optLong("collectIntervalSeconds", 0L);
        if (interval >= 300L && interval <= 86400L) {
            long previous = prefs.getLong("collect_interval_seconds", 0L);
            prefs.edit().putLong("collect_interval_seconds", interval).apply();
            if (previous > 0L && previous != interval && !roundActive) {
                roundDue = System.currentTimeMillis() + interval * 1000L;
                prefs.edit().putLong("round_due", roundDue).putLong("round_started_at", System.currentTimeMillis()).apply();
                scheduleRoundAlarm(roundDue);
            }
        }
        int startHour = response.optInt("activeStartHour", -1), endHour = response.optInt("activeEndHour", -1);
        if (startHour >= 0 && startHour <= 23 && endHour >= 1 && endHour <= 24 && startHour < endHour) {
            prefs.edit().putInt("active_start_hour", startHour).putInt("active_end_hour", endHour).apply();
        }
        JSONArray incoming = response.optJSONArray("keywordConfig");
        JSONArray stored = new JSONArray();
        try {
            if (incoming != null) {
                for (int i = 0; i < incoming.length() && stored.length() < 20; i++) {
                    JSONObject raw = incoming.optJSONObject(i);
                    if (raw == null) continue;
                    String word = raw.optString("text", "").trim();
                    if (word.isEmpty() || word.contains("\n") || word.contains("\r") || word.contains("|")) continue;
                    JSONObject item = new JSONObject();
                    item.put("text", word);
                    item.put("intervalMinutes", Math.max(5, Math.min(1440, raw.optInt("intervalMinutes", 15))));
                    item.put("lookbackHours", Math.max(0, Math.min(720, raw.optInt("lookbackHours", 0))));
                    item.put("enabled", raw.optBoolean("enabled", true));
                    stored.put(item);
                }
            } else {
                String list = response.optString("keywordList", "");
                for (String word : list.split("\\|")) {
                    if (word.trim().isEmpty()) continue;
                    JSONObject item = new JSONObject();
                    item.put("text", word.trim());
                    item.put("intervalMinutes", Math.max(5, Math.min(1440, Math.round(Math.max(300L, interval) / 60d))));
                    item.put("lookbackHours", 0);
                    item.put("enabled", true);
                    stored.put(item);
                    if (stored.length() >= 20) break;
                }
            }
        } catch (Exception ignored) {}
        if (stored.length() == 0) return;
        prefs.edit().putString("keyword_config", stored.toString()).apply();
        long now = System.currentTimeMillis();
        if (roundDue <= 0L) {
            roundDue = now;
            prefs.edit().putLong("round_due", roundDue).apply();
        }
        JSONObject command = response.optJSONObject("collectNow");
        if (command != null) {
            String id = command.optString("id", "");
            String word = command.optString("keyword", "").trim();
            String mode = command.optString("mode", "keyword");
            String handled = prefs.getString("handled_collect_command", "");
            boolean roundCommand = "round".equals(mode) || "__ROUND__".equals(word);
            boolean keywordCommand = !roundCommand && !word.isEmpty();
            if (!id.isEmpty() && (roundCommand || keywordCommand) && !id.equals(handled)) {
                prefs.edit().putString("handled_collect_command", id).apply();
                if (roundCommand) immediateRound = true;
                else immediateWord = word;
                try { postItems(new JSONArray(), roundCommand ? "立即采集整轮确认" : "立即采集确认", id); }
                catch (Exception error) { Log.e(TAG, "ack command", error); }
            }
        }
    }

    private List<KeywordPlan> loadPlans() {
        List<KeywordPlan> plans = new ArrayList<>();
        try {
            JSONArray array;
            String stored = prefs.getString("keyword_config", "");
            if (!stored.isEmpty()) {
                array = new JSONArray(stored);
            } else {
                array = new JSONArray();
                long interval = prefs.getLong("collect_interval_seconds", AgentConfig.DEFAULT_COLLECT_INTERVAL_SECONDS);
                for (String word : prefs.getString("keywords", "石头科技\n石头扫地机器人\n石头洗地机").split("\\n")) {
                    if (word.trim().isEmpty()) continue;
                    JSONObject item = new JSONObject();
                    item.put("text", word.trim());
                    item.put("intervalMinutes", Math.max(5, Math.round(interval / 60d)));
                    item.put("enabled", true);
                    array.put(item);
                }
            }
            for (int i = 0; i < array.length(); i++) {
                JSONObject raw = array.optJSONObject(i);
                if (raw == null) continue;
                KeywordPlan plan = new KeywordPlan();
                plan.text = raw.optString("text", "").trim();
                plan.intervalMinutes = Math.max(5, Math.min(1440, raw.optInt("intervalMinutes", 15)));
                plan.lookbackHours = Math.max(0, Math.min(720, raw.optInt("lookbackHours", 0)));
                plan.enabled = raw.optBoolean("enabled", true);
                if (!plan.text.isEmpty()) plans.add(plan);
            }
        } catch (Exception ignored) {}
        return plans;
    }

    private KeywordPlan findPlan(String word) {
        for (KeywordPlan plan : loadPlans()) {
            if (plan.text.equals(word)) return plan;
        }
        return null;
    }

    private KeywordPlan duePlan(long now) {
        if (now < blockedUntil) return null;
        KeywordPlan selected = null;
        long earliest = Long.MAX_VALUE;
        for (KeywordPlan plan : loadPlans()) {
            if (!plan.enabled) continue;
            Long due = nextDue.get(plan.text);
            if (due == null) { nextDue.put(plan.text, now + 30000L); continue; }
            if (due <= now && due < earliest) { selected = plan; earliest = due; }
        }
        return selected;
    }

    private void runCollection(String keyword, int lookbackHours) {
        try {
            JSONArray pending = loadPending();
            if (pending.length() == 0) {
                status("正在采集：" + keyword, true);
                reportProgress("正在采集：" + keyword);
                collectXhs(keyword, pending, lookbackHours);
                if (AgentConfig.ENABLE_DOUYIN) collectDouyin(keyword, pending, lookbackHours);
                prefs.edit().putString("last_collect", time() + " · " + keyword).apply();
            }

            if (pending.length() > 0) {
                savePending(pending);
                try {
                    JSONObject response = postItems(pending, "安卓前台服务 · " + time());
                    int inserted = response.optInt("inserted", 0);
                    int rejected = response.optInt("rejected", 0);
                    int duplicates = response.optInt("duplicates", 0);
                    rememberAcceptedKeys(response, pending);
                    prefs.edit().remove("pending").apply();
                    String result = "已上传 " + inserted + " 条" + (duplicates > 0 ? " · 已存在 " + duplicates + " 条" : "") + (rejected > 0 ? " · 日期不符跳过 " + rejected + " 条" : "") + " · " + time();
                    status(result, true);
                    reportProgress("采集完成：" + keyword + " · 新增" + inserted + (duplicates > 0 ? " · 重复" + duplicates : "") + (rejected > 0 ? " · 跳过旧帖" + rejected : ""));
                } catch (Exception error) {
                    String message = error.getMessage() == null ? "" : error.getMessage();
                    if (message.startsWith("HTTP 400") || message.startsWith("HTTP 413")) {
                        for (int i = 0; i < pending.length(); i++) {
                            String key = pending.optJSONObject(i) == null ? "" : pending.optJSONObject(i).optString("clientKey", "");
                            if (!key.isEmpty()) markAttempt(key, 12 * 60L * 60000L);
                        }
                        prefs.edit().remove("pending").apply();
                        status("服务端拒收无效内容，已清除待上传队列并恢复采集", true);
                        reportProgress("已清理无效上传队列，恢复自动采集");
                        Log.i(TAG, "dropped rejected pending queue: " + shortError(error));
                    } else {
                        status("上传失败，已保存待重试：" + shortError(error), true);
                        Log.e(TAG, "upload", error);
                    }
                }
            } else {
                status("本轮暂无当天新增 · " + time(), true);
                reportProgress("采集完成：" + keyword + " · 暂无新增");
            }
            StoneAccessibilityService service = StoneAccessibilityService.get();
            if (service != null) service.home();
        } catch (Exception error) {
            status("采集异常：" + shortError(error), true);
            Log.e(TAG, "collect", error);
        }
    }

    private JSONArray loadPending() {
        try { return new JSONArray(prefs.getString("pending", "[]")); }
        catch (Exception ignored) { return new JSONArray(); }
    }

    private void savePending(JSONArray items) {
        prefs.edit().putString("pending", items.toString()).apply();
    }

    private java.util.Set<String> loadSeenCards() {
        java.util.Set<String> stored = prefs.getStringSet("seen_cards", null);
        return stored == null ? new java.util.HashSet<String>() : new java.util.HashSet<>(stored);
    }

    private void rememberAcceptedKeys(JSONObject response, JSONArray pending) {
        java.util.Set<String> seen = loadSeenCards();
        JSONArray accepted = response.optJSONArray("acceptedClientKeys");
        if (accepted != null) {
            for (int i = 0; i < accepted.length(); i++) {
                String key = accepted.optString(i, "");
                if (!key.isEmpty()) rememberSeenCard(seen, key);
            }
        } else {
            for (int i = 0; i < pending.length(); i++) {
                String key = pending.optJSONObject(i) == null ? "" : pending.optJSONObject(i).optString("clientKey", "");
                if (!key.isEmpty()) rememberSeenCard(seen, key);
            }
        }
        JSONArray rejected = response.optJSONArray("rejectedClientKeys");
        if (rejected != null) {
            for (int i = 0; i < rejected.length(); i++) {
                String key = rejected.optString(i, "");
                if (!key.isEmpty()) markAttempt(key, 7 * 24L * 60L * 60000L);
            }
        }
    }

    private String cardKey(String platform, String text) {
        return platform + "|" + compact(text, 24).replaceAll("\\s+", "").toLowerCase(Locale.ROOT);
    }

    private void rememberSeenCard(java.util.Set<String> seen, String key) {
        seen.add(key);
        if (seen.size() > 800) {
            java.util.Iterator<String> iterator = seen.iterator();
            if (iterator.hasNext()) { iterator.next(); iterator.remove(); }
        }
        prefs.edit().putStringSet("seen_cards", new java.util.HashSet<>(seen)).apply();
    }

    private String attemptKey(String key) {
        return "check_v81_" + Integer.toHexString(key.hashCode());
    }

    private boolean recentlyAttempted(String key) {
        return prefs.getLong(attemptKey(key), 0L) > System.currentTimeMillis();
    }

    private void markAttempt(String key, long duration) {
        prefs.edit().putLong(attemptKey(key), System.currentTimeMillis() + duration).apply();
    }

    private JSONObject postItems(JSONArray items, String task) throws Exception {
        return postItems(items, task, "");
    }

    private JSONObject postItems(JSONArray items, String task, String ackCommand) throws Exception {
        JSONObject body = new JSONObject();
        body.put("deviceId", AgentConfig.DEVICE_ID);
        if (task != null && !task.isEmpty()) body.put("task", task);
        if (ackCommand != null && !ackCommand.isEmpty()) body.put("ackCommand", ackCommand);
        body.put("items", items);
        byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
        HttpURLConnection connection = (HttpURLConnection) new URL(AgentConfig.INGEST_URL).openConnection();
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(30000);
        connection.setRequestMethod("POST");
        connection.setDoOutput(true);
        connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
        connection.setRequestProperty("X-API-Key", AgentConfig.DEVICE_KEY);
        connection.setFixedLengthStreamingMode(bytes.length);
        try (OutputStream out = connection.getOutputStream()) { out.write(bytes); }
        int code = connection.getResponseCode();
        InputStream stream = code >= 400 ? connection.getErrorStream() : connection.getInputStream();
        String responseText = read(stream);
        connection.disconnect();
        if (code < 200 || code >= 300) throw new IllegalStateException("HTTP " + code + " " + responseText);
        return new JSONObject(responseText);
    }

    private void reportProgress(String message) {
        try { postItems(new JSONArray(), compact(message, 78)); }
        catch (Exception error) { Log.w(TAG, "progress report: " + shortError(error)); }
    }

    private void saveDue(String word, long due) {
        prefs.edit().putLong("due_" + word, due).apply();
    }

    private String timeAt(long epoch) {
        return new SimpleDateFormat("HH:mm", Locale.CHINA).format(new Date(epoch));
    }

    private boolean withinCollectionWindow(long now) {
        Calendar calendar = Calendar.getInstance();
        calendar.setTimeInMillis(now);
        int hour = calendar.get(Calendar.HOUR_OF_DAY);
        int start = prefs.getInt("active_start_hour", 8), end = prefs.getInt("active_end_hour", 24);
        if (start >= end) return true;
        return hour >= start && hour < end;
    }

    private long nextCollectionStart(long now) {
        Calendar calendar = Calendar.getInstance();
        calendar.setTimeInMillis(now);
        int start = prefs.getInt("active_start_hour", 8), end = prefs.getInt("active_end_hour", 24);
        int hour = calendar.get(Calendar.HOUR_OF_DAY);
        if (hour >= end) calendar.add(Calendar.DAY_OF_YEAR, 1);
        calendar.set(Calendar.HOUR_OF_DAY, start);
        calendar.set(Calendar.MINUTE, 0);
        calendar.set(Calendar.SECOND, 0);
        calendar.set(Calendar.MILLISECOND, 0);
        return calendar.getTimeInMillis();
    }

    private void tripCircuit(String reason, StoneAccessibilityService service) {
        blockedUntil = System.currentTimeMillis() + 2 * 60L * 60000L;
        blockReason = compact(reason, 24);
        prefs.edit().putLong("blocked_until", blockedUntil).putString("block_reason", blockReason).apply();
        status("风控暂停至 " + timeAt(blockedUntil) + "：" + blockReason, true);
        reportProgress("风控暂停至 " + timeAt(blockedUntil) + " · 请人工验证");
        allowScreenSleep();
        if (service != null) service.home();
    }

    private String read(InputStream stream) throws Exception {
        if (stream == null) return "";
        StringBuilder result = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) result.append(line);
        }
        return result.toString();
    }

    private void collectXhs(String keyword, JSONArray output, int lookbackHours) {
        StoneAccessibilityService service = StoneAccessibilityService.get();
        if (service == null) return;
        reportProgress("采集中：" + keyword + " · 小红书");
        launch("com.xingin.xhs", "xhsdiscover://search/result?keyword=" + Uri.encode(keyword));
        sleep(8000);
        List<StoneAccessibilityService.Node> initial = service.snapshot();
        if (blocked(initial)) {
            tripCircuit("小红书验证或登录失效", service);
            return;
        }
        int start = output.length();
        java.util.Set<String> handled = new java.util.HashSet<>();
        java.util.Set<String> seen = loadSeenCards();
        if (!collectXhsPostList(service, keyword, output, start, lookbackHours, handled, seen, 2, 6, false, false)) return;
        int preliminary = output.length() - start;
        if (preliminary >= 8) {
            Log.i(TAG, "XHS preliminary results collected=" + preliminary + "; reached per-keyword target");
            reportProgress("采集完成：" + keyword + " · 综合结果" + preliminary + "条");
            collectXhsVideoResults(service, keyword, output, start, lookbackHours, seen);
            return;
        }
        Log.i(TAG, "XHS preliminary results collected=" + preliminary + "; switching to latest to fill up to 5");
        launch("com.xingin.xhs", "xhsdiscover://search/result?keyword=" + Uri.encode(keyword));
        sleep(6500);
        boolean newestSelected = activateXhsLatest(service);
        Log.i(TAG, "XHS latest confirmed=" + newestSelected + " nodes=" + service.snapshot().size());
        if (!newestSelected) {
            Log.i(TAG, "XHS latest unavailable, reloading search once");
            launch("com.xingin.xhs", "xhsdiscover://search/result?keyword=" + Uri.encode(keyword));
            sleep(7500);
            newestSelected = activateXhsLatest(service);
            Log.i(TAG, "XHS latest retry confirmed=" + newestSelected +
                    " nodes=" + service.snapshot().size());
        }
        if (!newestSelected) {
            status("未确认小红书“最新”排序，已跳过本轮", true);
            reportProgress("小红书未确认“最新”排序，已跳过");
            collectXhsVideoResults(service, keyword, output, start, lookbackHours, seen);
            return;
        }
        sleep(5000);
        if (!collectXhsPostList(service, keyword, output, start, lookbackHours, handled, seen, 7, 8, false, false)) return;
        collectXhsVideoResults(service, keyword, output, start, lookbackHours, seen);
        Log.i(TAG, "XHS collected " + (output.length() - start));
    }

    private void collectXhsVideoResults(StoneAccessibilityService service, String keyword, JSONArray output,
                                       int start, int lookbackHours, java.util.Set<String> seen) {
        int current = output.length() - start;
        if (current >= 8 || output.length() >= AgentConfig.MAX_ITEMS) return;
        reportProgress("视频补采：" + keyword);
        launch("com.xingin.xhs", "xhsdiscover://search/result?keyword=" + Uri.encode(keyword));
        sleep(6500);
        boolean videoTab = clickXhsTopControl(service, "视频");
        if (videoTab) sleep(2800);
        else Log.i(TAG, "XHS video tab unavailable, scanning normal results for video cards: " + compact(keyword, 24));
        boolean latest = activateXhsLatest(service);
        sleep(2500);
        Log.i(TAG, "XHS video scan; tab=" + videoTab + " latest=" + latest);
        java.util.Set<String> handled = new java.util.HashSet<>();
        int goal = Math.min(8, current + 3);
        collectXhsPostList(service, keyword, output, start, lookbackHours, handled, seen, videoTab ? 3 : 7, goal, true, true);
        Log.i(TAG, "XHS video pass added=" + (output.length() - start - current));
    }

    private boolean collectXhsPostList(StoneAccessibilityService service, String keyword, JSONArray output,
                                       int start, int lookbackHours, java.util.Set<String> handled,
                                       java.util.Set<String> seen, int maxPages, int limit, boolean forceVideo, boolean requireVideo) {
        for (int page = 0; page < maxPages && output.length() < Math.min(AgentConfig.MAX_ITEMS, start + limit); page++) {
            int unknownTimeTried = 0;
            for (int cardTry = 0; cardTry < 12 && output.length() - start < limit; cardTry++) {
                List<StoneAccessibilityService.Node> nodes = service.snapshot();
                if (blocked(nodes)) {
                    tripCircuit("小红书验证或登录失效", service);
                    return false;
                }
                StoneAccessibilityService.Node card = nextXhsCard(nodes, handled, lookbackHours, false, requireVideo);
                if (card == null && unknownTimeTried < 2) {
                    card = nextXhsCard(nodes, handled, lookbackHours, true, requireVideo);
                    if (card != null) {
                        unknownTimeTried++;
                        Log.i(TAG, "XHS time unknown, verify from page: " + compact(card.text, 36));
                    }
                }
                if (card == null) break;
                handled.add(card.text);
                String seenKey = cardKey("xhs", card.text);
                if (seen.contains(seenKey)) {
                    Log.i(TAG, "XHS skip already collected: " + compact(card.text, 36));
                    continue;
                }
                if (recentlyAttempted(seenKey)) {
                    Log.i(TAG, "XHS skip recently checked: " + compact(card.text, 36));
                    continue;
                }
                int cardLeft = card.hasTapBounds ? card.tapLeft : card.left;
                int cardTop = card.hasTapBounds ? card.tapTop : card.top;
                int cardRight = card.hasTapBounds ? card.tapRight : card.right;
                int cardBottom = card.hasTapBounds ? card.tapBottom : card.bottom;
                int visibleTop = Math.max(cardTop, 260);
                int visibleBottom = Math.min(cardBottom, height() - 140);
                if (visibleBottom - visibleTop < 120) {
                    handled.add(card.text);
                    Log.i(TAG, "XHS card clipped, skip for next scroll: " + compact(card.text, 36));
                    continue;
                }
                int tapX = (cardLeft + cardRight) / 2;
                int tapY = (visibleTop + visibleBottom) / 2;
                boolean nativeClicked = service.clickBounds(cardLeft, cardTop, cardRight, cardBottom);
                boolean nativeOpened = false;
                if (nativeClicked) {
                    sleep(1200);
                    nativeOpened = isXhsDetail(service.snapshot());
                }
                Log.i(TAG, "XHS open card: " + compact(card.text, 36) + " native=" + nativeClicked +
                        " opened=" + nativeOpened + " @" + tapX + "," + tapY);
                if (!nativeOpened) service.tap(tapX, tapY);
                sleep(nativeOpened ? 1400 : 3500);
                int beforeAdd = output.length();
                List<StoneAccessibilityService.Node> detail = service.snapshot();
                boolean opened = parseDetail(detail, "xhs", keyword, output, start, lookbackHours, forceVideo || card.videoHint, seenKey);
                for (int retry = 0; !opened && retry < 2; retry++) {
                    int retryY = retry == 0
                            ? tapY
                            : (retry == 1 ? Math.max(900, tapY - 180) : Math.min(height() - 140, tapY + 120));
                    Log.i(TAG, "XHS retry open card: " + compact(card.text, 36) + " @" +
                            tapX + "," + retryY);
                    service.tap(tapX, retryY);
                    sleep(retry == 0 ? 2200 : 2400);
                    detail = service.snapshot();
                    opened = parseDetail(detail, "xhs", keyword, output, start, lookbackHours, forceVideo || card.videoHint, seenKey);
                }
                if (opened) {
                    if (output.length() == beforeAdd) markAttempt(seenKey, 15 * 60L * 60000L);
                    service.back();
                    sleep(2500);
                } else {
                    Log.i(TAG, "XHS card did not open: " + compact(card.text, 40));
                }
                if (!ensureXhsSearchPage(service, keyword)) return false;
                if (!"com.xingin.xhs".equals(service.currentPackage())) return true;
            }
            if (output.length() - start >= limit) break;
            if (!"com.xingin.xhs".equals(service.currentPackage())) break;
            service.swipeUp(width(), height());
            sleep(3500);
        }
        return true;
    }

    private boolean ensureXhsSearchPage(StoneAccessibilityService service, String keyword) {
        for (int attempt = 0; attempt < 3; attempt++) {
            if (isXhsSearchPage(service.snapshot())) return true;
            service.back();
            sleep(1600);
        }
        Log.i(TAG, "XHS left search results, reopening: " + compact(keyword, 30));
        launch("com.xingin.xhs", "xhsdiscover://search/result?keyword=" + Uri.encode(keyword));
        sleep(6500);
        if (!activateXhsLatest(service)) {
            status("返回小红书搜索结果失败，已跳过本轮", true);
            reportProgress("小红书页面偏离，已安全跳过");
            return false;
        }
        return true;
    }

    private boolean isXhsSearchPage(List<StoneAccessibilityService.Node> nodes) {
        boolean search = false;
        for (StoneAccessibilityService.Node node : nodes) {
            String value = node.text + " " + node.desc;
            if (node.desc.contains("评论框") || node.text.equals("说点什么...")) return false;
            if (value.contains("搜索") || value.contains("综合") || value.contains("最新") || value.contains("筛选")) search = true;
        }
        return search;
    }

    private boolean activateXhsLatest(StoneAccessibilityService service) {
        if (service.hasSelectedText("最新")) return true;
        for (int attempt = 0; attempt < 3; attempt++) {
            service.clickText("最新");
            sleep(1300);
            if (service.hasSelectedText("最新")) {
                Log.i(TAG, "XHS latest via direct chip");
                return true;
            }
        }
        StoneAccessibilityService.Node all = findXhsAllFilter(service.snapshot());
        if (all != null) {
            service.tap((all.left + all.right) / 2, (all.top + all.bottom) / 2);
            Log.i(TAG, "XHS tapped 全部 filter @" + all.left + "," + all.top + "," + all.right + "," + all.bottom);
            sleep(1600);
            for (int attempt = 0; attempt < 3; attempt++) {
                service.clickText("最新");
                sleep(1300);
                if (service.hasSelectedText("最新")) {
                    Log.i(TAG, "XHS latest via 全部 menu");
                    return true;
                }
            }
            service.back();
            sleep(800);
        }
        return false;
    }

    private StoneAccessibilityService.Node findXhsAllFilter(List<StoneAccessibilityService.Node> nodes) {
        StoneAccessibilityService.Node best = null;
        for (StoneAccessibilityService.Node node : nodes) {
            String value = node.text + " " + node.desc;
            if (!value.contains("全部") || node.right <= node.left || node.bottom <= node.top ||
                    node.left < 0 || node.right > width() || node.top < 140 || node.top > 1900) continue;
            if (best == null || node.top > best.top || (node.top == best.top && node.left > best.left)) best = node;
        }
        return best;
    }

    private void collectDouyin(String keyword, JSONArray output, int lookbackHours) {
        StoneAccessibilityService service = StoneAccessibilityService.get();
        if (service == null || output.length() >= AgentConfig.MAX_ITEMS) return;
        reportProgress("采集中：" + keyword + " · 抖音");
        launch("com.ss.android.ugc.aweme", "snssdk1128://search?keyword=" + Uri.encode(keyword));
        List<StoneAccessibilityService.Node> initial = new ArrayList<>();
        for (int wait = 0; wait < 30; wait++) {
            sleep(1000);
            initial = service.snapshot();
            if (guestLoginWall(initial) && dismissGuestLogin(service)) {
                Log.i(TAG, "DY guest login prompt dismissed");
                sleep(1800);
                initial = service.snapshot();
            }
            if (hasDouyinSearchTabs(initial)) break;
        }
        if (blocked(initial)) {
            status("抖音出现验证或登录页，已暂停", true);
            return;
        }
        int[] candidates = {285, 720, 570, 410};
        boolean selected = false;
        for (int rawX : candidates) {
            service.tap(Math.round(width() * rawX / 1080f), Math.round(height() * 270 / 2340f));
            sleep(2000);
            List<StoneAccessibilityService.Node> probe = service.snapshot();
            Log.i(TAG, "DY probe x=" + rawX + " nodes=" + probe.size());
            for (StoneAccessibilityService.Node node : probe) {
                if (node.top > 1000 && !node.text.isEmpty() && isTime(node.text)) { selected = true; break; }
            }
            if (selected) { Log.i(TAG, "DY video tab x=" + rawX + " nodes=" + probe.size()); break; }
        }
        if (!selected) { status("抖音未找到视频结果页", true); return; }
        sleep(3000);
        logTopControls(service);
        boolean newest = selectNewestChip(service);
        int start = output.length();
        java.util.Set<String> handled = new java.util.HashSet<>();
        java.util.Set<String> seen = loadSeenCards();
        int cardLimit = newest ? 6 : 3;
        int attempted = 0;
        for (int page = 0; page < 3 && output.length() < AgentConfig.MAX_ITEMS &&
                output.length() < start + AgentConfig.PER_PLATFORM; page++) {
            List<StoneAccessibilityService.Node> nodes = service.snapshot();
            if (blocked(nodes)) { status("抖音出现验证或登录页，已暂停", true); break; }
            for (StoneAccessibilityService.Node card : douyinCards(nodes, lookbackHours)) {
                if (output.length() >= AgentConfig.MAX_ITEMS || output.length() - start >= AgentConfig.PER_PLATFORM) break;
                if (handled.contains(card.text)) continue;
                handled.add(card.text);
                String seenKey = cardKey("dy", card.text);
                if (seen.contains(seenKey)) {
                    Log.i(TAG, "DY skip already collected: " + compact(card.text, 36));
                    continue;
                }
                if (attempted++ >= cardLimit) break;
                Log.i(TAG, "DY try " + compact(card.text, 36) + " @" + card.left + "," + card.top + "," + card.right + "," + card.bottom);
                service.tap((card.left + card.right) / 2, (card.top + card.bottom) / 2);
                sleep(4000);
                int beforeAdd = output.length();
                List<StoneAccessibilityService.Node> detail = service.snapshot();
                boolean opened = parseDetail(detail, "dy", keyword, output, start, lookbackHours, true, seenKey);
                for (int retry = 0; !opened && retry < 2; retry++) {
                    sleep(1500);
                    detail = service.snapshot();
                    opened = parseDetail(detail, "dy", keyword, output, start, lookbackHours, true, seenKey);
                }
                if (opened) {
                    if (output.length() == beforeAdd) markAttempt(seenKey, 6 * 60L * 60000L);
                    service.back();
                    sleep(2500);
                } else {
                    Log.i(TAG, "DY card did not open: " + compact(card.text, 40));
                }
                if (!"com.ss.android.ugc.aweme".equals(service.currentPackage())) break;
            }
            if (output.length() - start >= AgentConfig.PER_PLATFORM) break;
            if (!"com.ss.android.ugc.aweme".equals(service.currentPackage())) break;
            service.swipeUp(width(), height());
            sleep(3000);
        }
        Log.i(TAG, "DY collected " + (output.length() - start));
    }

    private boolean blocked(List<StoneAccessibilityService.Node> nodes) {
        for (StoneAccessibilityService.Node node : nodes) {
            String value = node.text + " " + node.desc;
            if (value.contains("请完成下列验证") || value.contains("拖动完成上方拼图") || value.contains("验证码") ||
                    value.contains("登录后，体验完整功能") || value.contains("请输入手机号") || value.contains("验证并登录") ||
                    value.contains("扫码登录") || value.contains("密码登录")) return true;
        }
        return false;
    }

    private boolean guestLoginWall(List<StoneAccessibilityService.Node> nodes) {
        for (StoneAccessibilityService.Node node : nodes) {
            String value = node.text + " " + node.desc;
            if (value.contains("登录后，体验完整功能") || value.contains("验证并登录") ||
                    value.contains("密码登录")) return true;
        }
        return false;
    }

    private boolean hasDouyinSearchTabs(List<StoneAccessibilityService.Node> nodes) {
        boolean general = false, video = false;
        for (StoneAccessibilityService.Node node : nodes) {
            if (!node.text.isEmpty() && node.top >= 180 && node.top <= 340) {
                if ("综合".equals(node.text)) general = true;
                if ("视频".equals(node.text)) video = true;
            }
        }
        return general && video;
    }

    private boolean dismissGuestLogin(StoneAccessibilityService service) {
        for (StoneAccessibilityService.Node node : service.snapshot()) {
            String value = node.text + " " + node.desc;
            if ((value.equals("关闭") || value.startsWith("关闭，") || value.startsWith("关闭按钮")) &&
                    node.left > width() * 0.55f && node.top > height() * 0.25f && node.top < height() * 0.75f) {
                return service.tap((node.left + node.right) / 2, (node.top + node.bottom) / 2);
            }
        }
        return false;
    }

    private String extractWhen(String value) {
        if (value == null) return "";
        Matcher matcher = Pattern.compile("刚刚|[0-9]+分钟前|[0-9]+小时前|[0-9]+天前|今天|昨天|[0-9]{1,2}月[0-9]{1,2}日|[0-9]{1,2}[-.][0-9]{1,2}").matcher(value);
        return matcher.find() ? matcher.group() : "";
    }

    private boolean parseDetail(List<StoneAccessibilityService.Node> all, String platform, String keyword,
                                JSONArray output, int platformStart, int lookbackHours, boolean videoHint, String clientKey) {
        boolean detail = false;
        for (StoneAccessibilityService.Node node : all) {
            if ("xhs".equals(platform) && (node.desc.contains("评论框") || node.desc.matches("^点赞\\s+.*"))) detail = true;
            if ("dy".equals(platform) && node.desc.contains("喜欢") && (node.text.startsWith("@") || node.desc.contains("发布时间") || node.desc.contains("评论"))) detail = true;
            if ("dy".equals(platform) && node.text.startsWith("@") && node.text.length() > 2) detail = true;
        }
        if (!detail) return false;

        String author = "", when = "", title = "", body = "";
        long likes = 0L, comments = 0L, favorites = 0L, shares = 0L;
        int bodyLength = 0;
        for (StoneAccessibilityService.Node node : all) {
            String desc = node.desc;
            String text = node.text;
            String fromDesc = extractWhen(desc);
            if (!fromDesc.isEmpty() && (desc.contains("发布") || fromDesc.startsWith("今天") || fromDesc.startsWith("昨天") ||
                    fromDesc.startsWith("刚刚") || fromDesc.contains("前"))) when = fromDesc;
            if ("xhs".equals(platform) && text.equals("关注") && desc.isEmpty()) continue;
            if ("dy".equals(platform) && text.startsWith("@") && text.length() > 2 && author.isEmpty()) author = text.substring(1).trim();
            if ("xhs".equals(platform) && author.isEmpty() && !text.isEmpty() && node.top < 500 &&
                    !xhsChrome(text) && !text.equals("关注") && text.length() <= 50) author = text.trim();
            Matcher likeMatcher = Pattern.compile("(?:点赞|喜欢)\\s*([0-9.,]+万?)").matcher(desc);
            if (likeMatcher.find()) likes = Math.max(likes, count(likeMatcher.group(1)));
            Matcher commentMatcher = Pattern.compile("评论\\s*([0-9.,]+万?)").matcher(desc);
            if (commentMatcher.find()) comments = Math.max(comments, count(commentMatcher.group(1)));
            Matcher favoriteMatcher = Pattern.compile("收藏\\s*([0-9.,]+万?)").matcher(desc);
            if (favoriteMatcher.find()) favorites = Math.max(favorites, count(favoriteMatcher.group(1)));
            Matcher shareMatcher = Pattern.compile("分享\\s*([0-9.,]+万?)").matcher(desc);
            if (shareMatcher.find()) shares = Math.max(shares, count(shareMatcher.group(1)));
            if (!text.isEmpty() && node.top >= 1200 && !text.matches("^[0-9.万]+$") &&
                    !text.equals("关注") && !text.equals("说点什么...") && !text.equals("全屏观看") &&
                    !text.equals("个人观点，仅供参考") && !text.equals("相关搜索") && !text.startsWith("爱评论") &&
                    !text.startsWith("点击查看更多") && !text.startsWith("搜你想看的") && !text.equals("搜索") &&
                    !text.equals("展开") && !looksLikeUiText(text) && text.length() >= 2) {
                if (title.isEmpty()) title = text;
                if (text.length() > bodyLength) { body = text; bodyLength = text.length(); }
            }
        }
        if (!when.isEmpty() && title.isEmpty() && !body.isEmpty()) title = compact(body, 60);
        boolean timeAllowed = when.isEmpty() ? "xhs".equals(platform) : isWithinWindow(when, lookbackHours);
        if (!author.isEmpty() && !title.isEmpty() && !title.equals(author) &&
                !isCommercialAuthor(author) && !isPromotionalContent(title, body, author) &&
                matchesMonitoredBrand(keyword, author + " " + title + " " + body) &&
                timeAllowed) {
            String kind = "dy".equals(platform) || videoHint ? "短视频" : "图文笔记";
            if (title.length() > 68) title = compact(title.split("[。！？!?]")[0], 60);
            String directUrl = extractShareUrl(platform);
            if (!directUrl.isEmpty()) {
                addDetailedPost(output, platform, kind, keyword, author, title, body.isEmpty() ? title : body,
                        likes, comments, favorites, shares, when, when.isEmpty() ? "" : publishedAtIso(when), directUrl, platformStart, lookbackHours, clientKey);
            } else {
                Log.i(TAG, platform.toUpperCase(Locale.US) + " skipped without direct url: " + compact(title, 40));
            }
        }
        return true;
    }

    private boolean isXhsDetail(List<StoneAccessibilityService.Node> all) {
        for (StoneAccessibilityService.Node node : all) {
            if (node.desc.contains("评论框") || node.desc.matches("^点赞\\s+.*")) return true;
        }
        return false;
    }

    private boolean looksLikeUiText(String value) {
        return value.matches("^共\\s*[0-9]+\\s*条评论$") || value.equals("广告") || value.equals("立即查看") ||
                value.equals("了解详情") || value.equals("相关推荐") || value.equals("猜你喜欢");
    }

    private boolean isCommercialAuthor(String author) {
        return author.matches("(?s).*(旗舰店|专营店|专卖店|好物社|好物家电|家电优选|家电团|家电王|家电.*(批发|团购|渠道|工厂|源头|老板)|补贴官|推荐官|代理商|经销商|门店|京东|天猫|拼多多|攻略团|团购|折扣|优惠|捡漏|内购|团购官|买手|渠道|福利官|家电电器).*");
    }

    private boolean isPromotionalContent(String title, String body, String author) {
        String value = java.text.Normalizer.normalize(title + " " + body + " " + author, java.text.Normalizer.Form.NFKC);
        if (Pattern.compile("员工内购|内购指标|限时捡漏|捡漏场|开团|参团|团购价|#?家电团购|代购|返现|领券|到手[💰¥￥]|末班车|最后一波|好价|内购价|折扣还可以叠加|有要的姐妹|还有要的吗|还有需要的嘛|双十二价格|水箱版[：:]?\\s*[0-9]{3,}|上下水[：:]?\\s*[0-9]{3,}|(?:^|\\s)出石头|只用了[0-9]{1,4}多小时|在保.{0,12}功能全正常|大额优惠券|主会场新出|大鹅卷|优惠券|活动价多拍|多拍了几台|有没有想要的|有没有一起拼|一起拼|找人拼单|拼单").matcher(value).find()) return true;
        Matcher matcher = Pattern.compile("到手|补贴|折扣|优惠|国补|便宜|比价|自提|转让|转卖|求带走|出售|闲置|出掉").matcher(value);
        int hits = 0;
        while (matcher.find() && hits < 2) hits++;
        return hits >= 2;
    }

    private boolean matchesMonitoredBrand(String keyword, String value) {
        if (keyword == null || !keyword.contains("石头")) return true;
        if (Pattern.compile("石羊|石雕|石材|玉石|翡翠|原石|奇石|石头摆件|石头装饰|石狮子").matcher(value).find()) return false;
        if (Pattern.compile("扫地机|扫地机器人|扫拖|洗地机|P20|P30|G10|G20|G30|P10|A20|A30", Pattern.CASE_INSENSITIVE).matcher(value).find()) {
            return Pattern.compile("石头|P20|P30|G10|G20|G30|P10|A20|A30", Pattern.CASE_INSENSITIVE).matcher(value).find();
        }
        return (keyword.contains("客服") || keyword.contains("售后")) && value.contains("石头");
    }

    private String publishedAtIso(String when) {
        Calendar calendar = Calendar.getInstance();
        long now = calendar.getTimeInMillis();
        try {
            Matcher minutes = Pattern.compile("^([0-9]+)分钟前$").matcher(when);
            Matcher hours = Pattern.compile("^([0-9]+)小时前$").matcher(when);
            Matcher days = Pattern.compile("^([0-9]+)天前$").matcher(when);
            Matcher date = Pattern.compile("^([0-9]{1,2})(?:月|[-.])([0-9]{1,2})日?").matcher(when);
            if (minutes.find()) calendar.setTimeInMillis(now - Long.parseLong(minutes.group(1)) * 60000L);
            else if (hours.find()) calendar.setTimeInMillis(now - Long.parseLong(hours.group(1)) * 3600000L);
            else if (days.find()) calendar.setTimeInMillis(now - Long.parseLong(days.group(1)) * 86400000L);
            else if ("昨天".equals(when)) calendar.setTimeInMillis(now - 86400000L);
            else if (date.find()) {
                int month = Integer.parseInt(date.group(1)) - 1, day = Integer.parseInt(date.group(2));
                calendar.set(Calendar.MONTH, month);
                calendar.set(Calendar.DAY_OF_MONTH, day);
                calendar.set(Calendar.HOUR_OF_DAY, 12);
                calendar.set(Calendar.MINUTE, 0);
                calendar.set(Calendar.SECOND, 0);
                calendar.set(Calendar.MILLISECOND, 0);
                if (calendar.getTimeInMillis() > now) calendar.add(Calendar.YEAR, -1);
            }
            return new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", Locale.US).format(new Date(calendar.getTimeInMillis()));
        } catch (Exception ignored) {
            return new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", Locale.US).format(new Date(now));
        }
    }

    private void addDetailedPost(JSONArray output, String platform, String kind, String keyword, String author, String title,
                                 String body, long likes, long comments, long favorites, long shares,
                                 String when, String publishedAt, String url, int platformStart, int lookbackHours, String clientKey) {
        if ((!when.isEmpty() && !isWithinWindow(when, lookbackHours)) || author.isEmpty() || title.isEmpty()) return;
        if (output.length() >= AgentConfig.MAX_ITEMS || output.length() - platformStart >= AgentConfig.PER_PLATFORM) return;
        String dedupe = platform + "|" + title + "|" + author;
        Post post = new Post();
        post.platform = platform;
        post.kind = kind;
        post.keyword = compact(keyword, 40);
        post.author = compact(author, 80);
        post.title = compact(title, 240);
        post.body = compact(body, 5000);
        post.likes = Math.max(0L, likes);
        post.comments = Math.max(0L, comments);
        post.favorites = Math.max(0L, favorites);
        post.shares = Math.max(0L, shares);
        post.publishedAt = publishedAt;
        post.url = url;
        post.clientKey = clientKey;
        try { post.sourceId = platform + "-ui-" + hash(dedupe).substring(0, 24); }
        catch (Exception error) { return; }
        try { output.put(post.json()); } catch (Exception ignored) {}
    }

    private String extractShareUrl(String platform) {
        StoneAccessibilityService service = StoneAccessibilityService.get();
        if (service == null) return "";
        List<StoneAccessibilityService.Node> before = service.snapshot();
        boolean tapped = false;
        for (StoneAccessibilityService.Node node : before) {
            if (node.desc.contains("分享") || node.text.contains("分享")) {
                service.tap((node.left + node.right) / 2, (node.top + node.bottom) / 2);
                tapped = true;
                break;
            }
        }
        if (!tapped && "xhs".equals(platform)) {
            service.tap(Math.round(width() * 0.93f), Math.round(height() * 0.065f));
            tapped = true;
        }
        if (!tapped) return "";
        sleep(1800);
        boolean copied = service.clickText("复制链接");
        if (!copied) {
            List<StoneAccessibilityService.Node> sheet = service.snapshot();
            for (StoneAccessibilityService.Node node : sheet) {
                if (node.desc.contains("复制链接") || node.text.contains("复制链接")) {
                    service.tap((node.left + node.right) / 2, (node.top + node.bottom) / 2);
                    copied = true;
                    break;
                }
            }
        }
        if (!copied) {
            service.back();
            sleep(1000);
            return "";
        }
        sleep(1200);
        String clipboard = ClipboardBus.read(this);
        Matcher matcher = Pattern.compile("https://[^\\s，。]+").matcher(clipboard);
        while (matcher.find()) {
            String value = matcher.group();
            if (("xhs".equals(platform) && (value.contains("xhslink.com") || value.contains("xiaohongshu.com"))) ||
                    ("dy".equals(platform) && (value.contains("douyin.com") || value.contains("iesdouyin.com")))) {
                Log.i(TAG, "DIRECT_URL " + value);
                return value;
            }
        }
        Log.i(TAG, "direct url unavailable: " + compact(clipboard, 80));
        return "";
    }

    private boolean clickXhsTopControl(StoneAccessibilityService service, String label) {
        for (StoneAccessibilityService.Node node : service.snapshot()) {
            String value = !node.text.isEmpty() ? node.text : node.desc;
            if (!label.equals(value) || node.right <= node.left || node.bottom <= node.top ||
                    node.left < 0 || node.right > width() || node.top < 180 || node.top > 850) continue;
            Log.i(TAG, "XHS top control " + label + " @" + node.left + "," + node.top + "," +
                    node.right + "," + node.bottom);
            return service.tap((node.left + node.right) / 2, (node.top + node.bottom) / 2);
        }
        return false;
    }

    private StoneAccessibilityService.Node nextXhsCard(List<StoneAccessibilityService.Node> all,
                                                        java.util.Set<String> handled, int lookbackHours,
                                                        boolean allowUnknownTime, boolean requireVideo) {
        StoneAccessibilityService.Node unknownTime = null;
        for (StoneAccessibilityService.Node titleNode : all) {
            titleNode.videoHint = false;
            if (titleNode.text.isEmpty() || titleNode.clickable || titleNode.top < 700 ||
                    titleNode.right + titleNode.bottom == 0 || handled.contains(titleNode.text)) continue;
            if (titleNode.bottom < 270 || titleNode.top > height() - 140 ||
                    titleNode.bottom - titleNode.top < 20) continue;
            String title = titleNode.text;
            if (xhsChrome(title) || isTime(title) || NUMERIC.matcher(title).matches() || title.length() < 4) continue;
            boolean inSuggestionSection = false;
            for (StoneAccessibilityService.Node marker : all) {
                String markerText = marker.text;
                if ((markerText.contains("大家都在搜") || markerText.contains("猜你想搜") ||
                        markerText.contains("搜索发现")) &&
                        marker.top <= titleNode.top && titleNode.top - marker.bottom <= 1400) {
                    inSuggestionSection = true;
                    break;
                }
            }
            if (inSuggestionSection) continue;
            int column = (titleNode.left + titleNode.right) / 2 < width() / 2 ? 0 : 1;
            boolean live = false;
            for (StoneAccessibilityService.Node node : all) {
                int otherColumn = (node.left + node.right) / 2 < width() / 2 ? 0 : 1;
                boolean sameCard = sharesCardBounds(node, titleNode);
                if (otherColumn == column && node.text.equals("直播中") &&
                        (sameCard || (node.top >= titleNode.top - 800 && node.top <= titleNode.top + 40))) {
                    live = true;
                    break;
                }
            }
            boolean hasFooterTime = false, hasOldTime = false, isAd = false, isVideo = false;
            for (StoneAccessibilityService.Node node : all) {
                int otherColumn = (node.left + node.right) / 2 < width() / 2 ? 0 : 1;
                boolean nearCard = sharesCardBounds(node, titleNode) ||
                        (node.top >= titleNode.top - 320 && node.top <= titleNode.bottom + 360);
                if (otherColumn == column && nearCard && isCardDate(node.text)) {
                    if (isWithinWindow(node.text, lookbackHours)) hasFooterTime = true;
                    else hasOldTime = true;
                }
                if (otherColumn == column && nearCard) {
                    String value = node.text + " " + node.desc;
                    if (value.contains("广告") || value.contains("立即查看") || value.startsWith("了解") || value.contains("进店")) isAd = true;
                    if (value.contains("视频") || node.text.matches("^[0-9]{1,2}:[0-9]{2}$") || node.cls.toLowerCase(Locale.ROOT).contains("video")) isVideo = true;
                }
            }
            if (requireVideo && !isVideo) continue;
            if (!live && !isAd && hasFooterTime) {
                titleNode.videoHint = isVideo;
                return titleNode;
            }
            if (!live && !isAd && !hasOldTime && unknownTime == null) unknownTime = titleNode;
            if (unknownTime == titleNode) titleNode.videoHint = isVideo;
        }
        return allowUnknownTime ? unknownTime : null;
    }

    private List<StoneAccessibilityService.Node> douyinCards(List<StoneAccessibilityService.Node> all, int lookbackHours) {
        List<StoneAccessibilityService.Node> cards = new ArrayList<>();
        for (StoneAccessibilityService.Node dateNode : all) {
            if (dateNode.top < 300 || dateNode.text.isEmpty() || !isCardDate(dateNode.text)) continue;
            int column = (dateNode.left + dateNode.right) / 2 < width() / 2 ? 0 : 1;
            StoneAccessibilityService.Node title = null;
            int titleBottom = -1;
            int inheritedTitleLength = -1;
            for (StoneAccessibilityService.Node node : all) {
                int otherColumn = (node.left + node.right) / 2 < width() / 2 ? 0 : 1;
                if (otherColumn != column || node.text.length() < 4 || isTime(node.text)) continue;
                boolean sameCard = sharesCardBounds(node, dateNode);
                boolean visibleCard = node.right - node.left >= 100 && node.bottom - node.top >= 70 &&
                        node.left >= -5 && node.right <= width() + 5 && node.top >= 300 && node.bottom <= height() + 5;
                if (visibleCard && sameCard && node.text.length() >= 8 && !node.text.startsWith("@") && !node.desc.contains("点赞") &&
                        !looksLikeUiText(node.text) && node.text.length() > inheritedTitleLength) {
                    title = node;
                    inheritedTitleLength = node.text.length();
                } else if (visibleCard && node.text.length() >= 8 &&
                        node.bottom <= dateNode.top - 45 && dateNode.top - node.bottom <= 230 &&
                        node.bottom > titleBottom) {
                    title = node;
                    titleBottom = node.bottom;
                }
            }
            if (title != null && !title.text.contains("小红书号") && !title.text.contains("抖音号") &&
                    !title.text.contains("获赞") && !title.text.contains("粉丝")) cards.add(title);
        }
        return cards;
    }

    private boolean isCardDate(String value) {
        if (value == null || value.matches("^[0-9]{1,2}:[0-9]{2}$")) return false;
        return isTime(value);
    }

    private void logTopControls(StoneAccessibilityService service) {
        for (StoneAccessibilityService.Node node : service.snapshot()) {
            if (node.top < 200 || node.top > 900 || node.text.length() > 24 || node.desc.length() > 24) continue;
            String value = !node.text.isEmpty() ? node.text : node.desc;
            if (value.isEmpty() || value.matches("^[0-9.万+]+$") || node.cls.endsWith("EditText")) continue;
            Log.i(TAG, "DY control " + compact(value, 24) + " @" + node.left + "," + node.top + "," + node.right + "," + node.bottom);
        }
    }

    private boolean selectNewestChip(StoneAccessibilityService service) {
        service.swipeChipRowRight(width(), height());
        sleep(2000);
        boolean picked = service.clickText("最新");
        Log.i(TAG, "DY newest chip selected=" + picked);
        if (picked) sleep(3500);
        return picked;
    }

    private void selectDouyinNewest(StoneAccessibilityService service) {
        boolean opened = false;
        for (int attempt = 0; attempt < 6 && !opened; attempt++) {
            for (StoneAccessibilityService.Node node : service.snapshot()) {
                String value = node.text + " " + node.desc;
                if (node.right > node.left && node.bottom > node.top && node.left >= 0 && node.right <= width() &&
                        node.top < 500 && value.contains("筛选")) {
                    opened = service.tap((node.left + node.right) / 2, (node.top + node.bottom) / 2);
                    break;
                }
            }
            if (!opened) sleep(1500);
        }
        if (!opened) {
            Log.i(TAG, "DY filter button unavailable");
            return;
        }
        sleep(2500);
        logFilterOptions(service);
        boolean picked = clickVisibleContaining(service, "最新发布") || clickVisibleContaining(service, "最新") ||
                clickVisibleContaining(service, "一天内");
        Log.i(TAG, "DY newest filter selected=" + picked);
        if (picked) {
            sleep(3500);
        } else {
            service.back();
            sleep(1500);
        }
    }

    private boolean clickVisibleContaining(StoneAccessibilityService service, String needle) {
        for (StoneAccessibilityService.Node node : service.snapshot()) {
            String value = node.text + " " + node.desc;
            if (node.right > node.left && node.bottom > node.top && node.left >= 0 && node.right <= width() &&
                    node.top >= 250 && value.contains(needle)) {
                return service.tap((node.left + node.right) / 2, (node.top + node.bottom) / 2);
            }
        }
        return false;
    }

    private void logFilterOptions(StoneAccessibilityService service) {
        for (StoneAccessibilityService.Node node : service.snapshot()) {
            if (node.right <= node.left || node.bottom <= node.top || node.left < 0 || node.right > width() || node.top < 250) continue;
            String value = !node.text.isEmpty() ? node.text : node.desc;
            if (value.isEmpty() || value.length() > 28 || value.matches("^[0-9.万+]+$")) continue;
            Log.i(TAG, "DY option " + compact(value, 28) + " @" + node.left + "," + node.top + "," + node.right + "," + node.bottom);
        }
    }

    private boolean sharesCardBounds(StoneAccessibilityService.Node a, StoneAccessibilityService.Node b) {
        return Math.abs(a.left - b.left) <= 8 && Math.abs(a.right - b.right) <= 8 &&
                Math.abs(a.top - b.top) <= 8 && Math.abs(a.bottom - b.bottom) <= 8;
    }

    private void parseXhs(List<StoneAccessibilityService.Node> all, JSONArray output, int platformStart, int lookbackHours) {
        List<StoneAccessibilityService.Node> nodes = new ArrayList<>();
        List<StoneAccessibilityService.Node> nonText = new ArrayList<>();
        for (StoneAccessibilityService.Node node : all) {
            if (node.right + node.bottom == 0) continue;
            nonText.add(node);
            if (!node.text.isEmpty()) nodes.add(node);
        }
        int pageStart = output.length();
        for (StoneAccessibilityService.Node titleNode : nodes) {
            if (output.length() >= AgentConfig.MAX_ITEMS || output.length() - platformStart >= AgentConfig.PER_PLATFORM) break;
            String title = titleNode.text;
            if (titleNode.clickable || titleNode.top < 1000 || xhsChrome(title) || isTime(title) || NUMERIC.matcher(title).matches() || title.length() < 4) continue;
            int column = (titleNode.left + titleNode.right) / 2 < width() / 2 ? 0 : 1;
            boolean live = false;
            for (StoneAccessibilityService.Node node : nonText) {
                int otherColumn = (node.left + node.right) / 2 < width() / 2 ? 0 : 1;
                if (otherColumn == column && node.text.equals("直播中") && node.top >= titleNode.top - 800 && node.top <= titleNode.top + 40) live = true;
            }
            if (live) continue;
            String author = "";
            int authorY = Integer.MAX_VALUE;
            String when = "";
            long likes = 0L;
            int bestDistance = Integer.MAX_VALUE;
            int minLikeX = column == 0 ? 350 : 900;
            for (StoneAccessibilityService.Node node : nodes) {
                if (node == titleNode) continue;
                int otherColumn = (node.left + node.right) / 2 < width() / 2 ? 0 : 1;
                if (otherColumn != column) continue;
                String text = node.text;
                if (node.clickable && node.top >= titleNode.bottom - 8 && node.top <= titleNode.bottom + 180 &&
                        !xhsChrome(text) && !isTime(text) && !NUMERIC.matcher(text).matches() && !text.isEmpty() && node.top < authorY) {
                    author = text; authorY = node.top;
                }
                if (isTime(text) && node.top >= titleNode.bottom - 25 && node.top <= titleNode.bottom + 210) when = text;
                if (NUMERIC.matcher(text).matches() && node.left >= Math.round(minLikeX * width() / 1080f) &&
                        node.top >= titleNode.top - 10 && node.bottom <= titleNode.bottom + 260) {
                    int distance = Math.abs((node.top + node.bottom) - (titleNode.bottom + 35));
                    if (distance < bestDistance) { likes = count(text); bestDistance = distance; }
                }
            }
            boolean fallbackAuthor = author.isEmpty();
            if (fallbackAuthor) author = "公开用户";
            if (fallbackAuthor && title.length() < 10) continue;
            if (!fallbackAuthor && when.isEmpty() && likes == 0L) continue;
            addPost(output, seenOnPage(output, pageStart), "xhs", "图文笔记", author, title, likes, when, platformStart, lookbackHours);
        }
        markPageSeen(output, pageStart);
    }

    private void parseDouyin(List<StoneAccessibilityService.Node> all, JSONArray output, int platformStart, int lookbackHours) {
        List<StoneAccessibilityService.Node> texts = new ArrayList<>();
        for (StoneAccessibilityService.Node node : all) {
            if (node.right + node.bottom == 0 || node.text.isEmpty()) continue;
            if (node.text.matches("^[0-9]+$")) continue;
            texts.add(node);
        }
        int pageStart = output.length();
        for (StoneAccessibilityService.Node likeNode : all) {
            if (!likeNode.desc.contains("喜欢") || likeNode.right + likeNode.bottom == 0 || likeNode.top < 1000) continue;
            if (output.length() >= AgentConfig.MAX_ITEMS || output.length() - platformStart >= AgentConfig.PER_PLATFORM) break;
            int column = (likeNode.left + likeNode.right) / 2 < width() / 2 ? 0 : 1;
            String title = "", author = "", when = "";
            int titleBottom = -1, authorY = Integer.MAX_VALUE;
            for (StoneAccessibilityService.Node node : texts) {
                int otherColumn = (node.left + node.right) / 2 < width() / 2 ? 0 : 1;
                if (otherColumn != column) continue;
                if (node.text.length() >= 4 && !isTime(node.text) && node.bottom <= likeNode.top + 4 &&
                        likeNode.top - node.bottom <= 220 && node.bottom > titleBottom) {
                    title = node.text; titleBottom = node.bottom;
                }
                if (node.top >= likeNode.top - 8 && node.bottom <= likeNode.bottom + 8) {
                    if (isTime(node.text)) when = node.text;
                    else if (node.text.length() <= 50 && node.top < authorY) { author = node.text; authorY = node.top; }
                }
            }
            if (title.isEmpty() || author.isEmpty()) continue;
            long likes = count(likeNode.desc.replaceAll("(?s).*?喜欢", "").replaceAll("[，,].*$", ""));
            addPost(output, null, "dy", "短视频", author, title, likes, when, platformStart, lookbackHours);
        }
        if (output.length() == pageStart) {
            for (StoneAccessibilityService.Node dateNode : texts) {
                if (dateNode.top < 1000 || !isTime(dateNode.text) || !isWithinWindow(dateNode.text, lookbackHours)) continue;
                if (output.length() >= AgentConfig.MAX_ITEMS || output.length() - platformStart >= AgentConfig.PER_PLATFORM) break;
                int column = (dateNode.left + dateNode.right) / 2 < width() / 2 ? 0 : 1;
                String title = "", author = "";
                int titleBottom = -1, authorTop = -1;
                for (StoneAccessibilityService.Node node : texts) {
                    int otherColumn = (node.left + node.right) / 2 < width() / 2 ? 0 : 1;
                    if (otherColumn != column || isTime(node.text)) continue;
                    if (node.text.length() >= 4 && node.bottom <= dateNode.top + 8 &&
                            dateNode.top - node.bottom <= 230 && node.bottom > titleBottom) {
                        title = node.text; titleBottom = node.bottom;
                    }
                    if (titleBottom >= 0 && node.top >= titleBottom - 6 && node.bottom <= dateNode.bottom + 6 &&
                            node.text.length() <= 50 && node.top > authorTop) {
                        author = node.text; authorTop = node.top;
                    }
                }
                if (title.isEmpty() || author.isEmpty()) continue;
                long likes = 0L;
                int best = Integer.MAX_VALUE;
                int dateCenter = (dateNode.top + dateNode.bottom) / 2;
                int minLikeX = column == 0 ? 350 : 900;
                for (StoneAccessibilityService.Node node : all) {
                    if (!node.text.matches("^[0-9]+$") || node.right + node.bottom == 0) continue;
                    int otherColumn = (node.left + node.right) / 2 < width() / 2 ? 0 : 1;
                    if (otherColumn != column || node.left < Math.round(minLikeX * width() / 1080f)) continue;
                    int distance = Math.abs((node.top + node.bottom) / 2 - dateCenter);
                    if (distance < best && distance <= 70) { best = distance; likes = count(node.text); }
                }
                addPost(output, null, "dy", "短视频", author, title, likes, dateNode.text, platformStart, lookbackHours);
            }
        }
        markPageSeen(output, pageStart);
    }

    private java.util.Set<String> seenOnPage(JSONArray output, int start) {
        java.util.Set<String> keys = new java.util.HashSet<>();
        for (int i = start; i < output.length(); i++) {
            JSONObject item = output.optJSONObject(i);
            if (item != null) keys.add(item.optString("platform") + "|" + item.optString("title") + "|" + item.optString("author"));
        }
        return keys;
    }

    private void markPageSeen(JSONArray output, int start) {}

    private void addPost(JSONArray output, java.util.Set<String> seen, String platform, String kind,
                         String author, String title, long likes, String when, int platformStart, int lookbackHours) {
        if (!isWithinWindow(when, lookbackHours) || author.isEmpty() || title.isEmpty()) return;
        if (output.length() >= AgentConfig.MAX_ITEMS || output.length() - platformStart >= AgentConfig.PER_PLATFORM) return;
        String dedupe = platform + "|" + title + "|" + author;
        for (int i = 0; i < output.length(); i++) {
            JSONObject item = output.optJSONObject(i);
            if (item != null && dedupe.equals(item.optString("platform") + "|" + item.optString("title") + "|" + item.optString("author"))) return;
        }
        Post post = new Post();
        post.platform = platform;
        post.kind = kind;
        post.author = compact(author, 80);
        post.title = compact(title, 240);
        post.likes = Math.max(0L, likes);
        try {
            post.sourceId = platform + "-ui-" + hash(dedupe).substring(0, 24);
        } catch (Exception error) {
            return;
        }
        try { output.put(post.json()); } catch (Exception ignored) {}
    }

    private boolean xhsChrome(String value) {
        for (String item : XHS_CHROME) if (item.equals(value)) return true;
        return false;
    }

    private boolean isTime(String value) {
        if (value.isEmpty()) return false;
        if (value.startsWith("刚刚") || value.startsWith("今天") || value.startsWith("昨天") ||
                MINUTES_AGO.matcher(value).matches() || HOURS_AGO.matcher(value).matches() ||
                value.matches("^[0-9]+(秒|分钟|小时|天)前$") || value.matches("^[0-9]{1,2}月[0-9]{1,2}日$") ||
                value.matches("^20[0-9]{2}[-/.][0-9]{1,2}[-/.][0-9]{1,2}$")) return true;
        return DY_DATE.matcher(value).matches();
    }

    private boolean isToday(String value) {
        if (value == null || value.isEmpty()) return false;
        Calendar now = Calendar.getInstance();
        String monthDay = String.format(Locale.US, "%02d-%02d", now.get(Calendar.MONTH) + 1, now.get(Calendar.DAY_OF_MONTH));
        String monthDot = monthDay.replace('-', '.');
        if (value.startsWith("刚刚") || value.startsWith("今天") ||
                value.equals(monthDay) || value.startsWith(monthDay + " ") ||
                value.equals(monthDot) || value.startsWith(monthDot + " ")) return true;
        Matcher minutes = MINUTES_AGO.matcher(value);
        if (minutes.matches()) return true;
        Matcher hours = HOURS_AGO.matcher(value);
        if (hours.matches()) {
            int nowMinutes = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);
            return Integer.parseInt(hours.group(1)) * 60 <= nowMinutes;
        }
        return false;
    }

    private boolean isWithinWindow(String value, int hours) {
        if (hours <= 0) return isToday(value);
        if (value == null || value.isEmpty()) return false;
        if (value.startsWith("刚刚") || value.startsWith("今天")) return true;
        Matcher minutes = MINUTES_AGO.matcher(value);
        if (minutes.matches()) return true;
        Matcher ago = HOURS_AGO.matcher(value);
        if (ago.matches()) return Long.parseLong(ago.group(1)) <= hours;
        if (value.matches("^[0-9]+天前$")) {
            int days = Integer.parseInt(value.replace("天前", ""));
            return days * 24L <= hours;
        }
        if (value.startsWith("昨天")) return hours >= 48;
        Matcher date = Pattern.compile("^([0-9]{1,2})(?:[.-]|月)([0-9]{1,2})(?:日)?(?:\\s.*)?$").matcher(value);
        if (date.matches()) {
            Calendar now = Calendar.getInstance();
            Calendar posted = Calendar.getInstance();
            int month = Integer.parseInt(date.group(1)) - 1;
            int day = Integer.parseInt(date.group(2));
            posted.set(Calendar.MONTH, month);
            posted.set(Calendar.DAY_OF_MONTH, day);
            if (posted.after(now)) posted.add(Calendar.YEAR, -1);
            long days = Math.max(0L, (now.getTimeInMillis() - posted.getTimeInMillis()) / 86400000L);
            return days * 24L <= hours;
        }
        return false;
    }

    private long count(String raw) {
        String value = raw.replace(",", "").trim();
        try {
            if (value.endsWith("万")) return Math.round(Double.parseDouble(value.substring(0, value.length() - 1)) * 10000d);
            return Math.round(Double.parseDouble(value));
        } catch (Exception ignored) { return 0L; }
    }

    private String compact(String value, int max) {
        String clean = value.replace('\n', ' ').replace('\r', ' ').trim();
        return clean.length() <= max ? clean : clean.substring(0, max);
    }

    private String hash(String value) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        byte[] bytes = digest.digest(value.getBytes(StandardCharsets.UTF_8));
        StringBuilder out = new StringBuilder();
        for (byte b : bytes) out.append(String.format(Locale.US, "%02x", b));
        return out.toString();
    }

    private void launch(String pkg, String uri) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(uri));
            intent.setPackage(pkg);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            startActivity(intent);
        } catch (Exception error) {
            Log.e(TAG, "launch " + pkg, error);
        }
    }

    private int width() { return getResources().getDisplayMetrics().widthPixels; }
    private int height() { return getResources().getDisplayMetrics().heightPixels; }
    private String time() { return new SimpleDateFormat("HH:mm:ss", Locale.CHINA).format(new Date()); }
    private String shortError(Exception error) {
        String value = error.getMessage();
        return value == null ? error.getClass().getSimpleName() : compact(value, 80);
    }
    private void sleep(long millis) {
        try { Thread.sleep(millis); } catch (InterruptedException ignored) { Thread.currentThread().interrupt(); }
    }
}

package com.stoneradar.agent;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

public class MainActivity extends Activity {
    private TextView status;
    private TextView detail;
    private final Handler handler = new Handler();
    private final Runnable refresher = new Runnable() {
        @Override public void run() {
            refresh();
            handler.postDelayed(this, 2000);
        }
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        buildUi();
        startAgent();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void buildUi() {
        ScrollView scroll = new ScrollView(this);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(24), dp(34), dp(24), dp(28));
        root.setBackgroundColor(Color.rgb(245, 247, 252));
        scroll.addView(root);

        TextView brand = new TextView(this);
        brand.setText("舆镜采集端");
        brand.setTextColor(Color.rgb(24, 37, 66));
        brand.setTextSize(29);
        brand.setGravity(Gravity.CENTER_HORIZONTAL);
        brand.setTypeface(null, 1);
        root.addView(brand, matchWrap());

        TextView intro = new TextView(this);
        intro.setText("石头科技 · 手机自动采集服务");
        intro.setTextColor(Color.rgb(110, 123, 148));
        intro.setTextSize(14);
        intro.setGravity(Gravity.CENTER_HORIZONTAL);
        intro.setPadding(0, dp(6), 0, dp(26));
        root.addView(intro, matchWrap());

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(19), dp(18), dp(19), dp(18));
        card.setBackgroundColor(Color.WHITE);
        root.addView(card, matchWrap());

        TextView title = new TextView(this);
        title.setText("运行状态");
        title.setTextColor(Color.rgb(36, 49, 76));
        title.setTextSize(17);
        title.setTypeface(null, 1);
        card.addView(title);

        status = new TextView(this);
        status.setTextColor(Color.rgb(22, 150, 106));
        status.setTextSize(16);
        status.setPadding(0, dp(14), 0, dp(6));
        card.addView(status);

        detail = new TextView(this);
        detail.setTextColor(Color.rgb(92, 107, 132));
        detail.setTextSize(13);
        detail.setLineSpacing(0, 1.25f);
        card.addView(detail);

        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        actions.setPadding(0, dp(24), 0, 0);
        root.addView(actions, matchWrap());

        Button start = new Button(this);
        start.setText("启动 / 重启采集");
        start.setAllCaps(false);
        start.setOnClickListener(v -> startAgent());
        actions.addView(start, weightWrap());

        Button access = new Button(this);
        access.setText("开启无障碍权限");
        access.setAllCaps(false);
        access.setOnClickListener(v -> startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)));
        actions.addView(access, weightWrap());

        TextView help = new TextView(this);
        help.setText("使用说明\n\n1. 点击“开启无障碍权限”，在系统页面启用“舆镜采集端”。\n2. 返回本页，服务会自动开始。\n3. 手机只需连接 Wi-Fi 或移动网络即可向腾讯云同步。\n4. 采集关键词、整轮间隔和帖子时间范围均由云端配置。\n5. 待机时可正常关屏；轮次开始时自动亮屏，整轮完成后释放屏幕。\n6. 遇到登录页、验证码或安全密码锁时，采集会暂停并等待人工处理。\n7. 请保持采集账号为已授权账号，只读取公开搜索结果。");
        help.setTextColor(Color.rgb(86, 101, 127));
        help.setTextSize(14);
        help.setLineSpacing(dp(3), 1.22f);
        help.setPadding(dp(2), dp(27), dp(2), dp(10));
        root.addView(help, matchWrap());

        TextView footer = new TextView(this);
        footer.setText("腾讯云直连 · 正式数据");
        footer.setTextColor(Color.rgb(143, 154, 174));
        footer.setTextSize(12);
        footer.setGravity(Gravity.CENTER_HORIZONTAL);
        footer.setPadding(0, dp(22), 0, 0);
        root.addView(footer, matchWrap());
        setContentView(scroll);
    }

    private LinearLayout.LayoutParams matchWrap() {
        return new LinearLayout.LayoutParams(-1, -2);
    }

    private LinearLayout.LayoutParams weightWrap() {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(0, dp(48), 1);
        params.setMargins(dp(4), 0, dp(4), 0);
        return params;
    }

    private void startAgent() {
        Intent service = new Intent(this, AgentService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(service);
        } else {
            startService(service);
        }
    }

    private void refresh() {
        SharedPreferences prefs = getSharedPreferences("stone_agent", MODE_PRIVATE);
        boolean access = StoneAccessibilityService.isConnected();
        String current = prefs.getString("status", "正在启动");
        status.setText(current);
        status.setTextColor(access ? Color.rgb(22, 150, 106) : Color.rgb(211, 86, 73));
        String keywords = prefs.getString("keywords", "石头科技\n石头扫地机器人\n石头洗地机");
        long interval = prefs.getLong("collect_interval_seconds", 900L);
        String heartbeat = prefs.getString("last_heartbeat", "尚未同步");
        String lastCollect = prefs.getString("last_collect", "尚未开始");
        detail.setText("无障碍：" + (access ? "已启用" : "未启用") +
                "\n采集间隔：" + (interval / 60L) + " 分钟" +
                "\n关键词：" + keywords.replace("\n", "、") +
                "\n最近心跳：" + heartbeat +
                "\n最近采集：" + lastCollect);
    }

    @Override protected void onResume() {
        super.onResume();
        handler.post(refresher);
    }

    @Override protected void onPause() {
        handler.removeCallbacks(refresher);
        super.onPause();
    }
}

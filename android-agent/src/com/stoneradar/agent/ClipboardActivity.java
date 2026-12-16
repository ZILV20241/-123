package com.stoneradar.agent;

import android.app.Activity;
import android.content.ClipboardManager;
import android.content.Context;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

public class ClipboardActivity extends Activity {
    private boolean delivered;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
    }

    @Override protected void onResume() {
        super.onResume();
        if (delivered) return;
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            String text = "";
            ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (clipboard != null && clipboard.hasPrimaryClip() && clipboard.getPrimaryClip() != null &&
                    clipboard.getPrimaryClip().getItemCount() > 0) {
                CharSequence value = clipboard.getPrimaryClip().getItemAt(0).coerceToText(this);
                text = value == null ? "" : value.toString();
            }
            delivered = true;
            ClipboardBus.deliver(text);
            finish();
            overridePendingTransition(0, 0);
        }, 250);
    }
}

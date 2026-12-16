package com.stoneradar.agent;

import android.content.Context;
import android.content.Intent;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

final class ClipboardBus {
    private static final AtomicReference<String> value = new AtomicReference<>("");
    private static volatile CountDownLatch latch = new CountDownLatch(0);

    private ClipboardBus() {}

    static String read(Context context) {
        value.set("");
        CountDownLatch wait = new CountDownLatch(1);
        latch = wait;
        Intent intent = new Intent(context, ClipboardActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION |
                Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS);
        context.startActivity(intent);
        try { wait.await(5, TimeUnit.SECONDS); }
        catch (InterruptedException ignored) { Thread.currentThread().interrupt(); }
        return value.get();
    }

    static void deliver(String text) {
        value.set(text == null ? "" : text);
        latch.countDown();
    }
}

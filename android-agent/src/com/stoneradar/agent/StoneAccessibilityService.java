package com.stoneradar.agent;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.graphics.Path;
import android.graphics.Rect;
import android.os.Handler;
import android.os.Looper;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;

public class StoneAccessibilityService extends AccessibilityService {
    private static volatile StoneAccessibilityService instance;
    private final Handler main = new Handler(Looper.getMainLooper());

    public static class Node {
        public String text = "";
        public String desc = "";
        public String cls = "";
        public String viewId = "", targetId = "", noteDate = "";
        public boolean visible;
        private AccessibilityNodeInfo target;
        public boolean clickable, selected, videoHint;
        public boolean ownBounds;
        public boolean hasTapBounds;
        public int left, top, right, bottom;
        public int tapLeft, tapTop, tapRight, tapBottom;

        public boolean contains(String needle) {
            return text.contains(needle) || desc.contains(needle);
        }
    }

    public static boolean isConnected() {
        return instance != null;
    }

    public static StoneAccessibilityService get() {
        return instance;
    }

    @Override protected void onServiceConnected() {
        super.onServiceConnected();
        instance = this;
    }

    @Override public void onDestroy() {
        if (instance == this) instance = null;
        super.onDestroy();
    }

    @Override public void onAccessibilityEvent(AccessibilityEvent event) {}
    @Override public void onInterrupt() {}

    private <T> T onMain(FutureTask<T> task, T fallback) {
        main.post(task);
        try {
            return task.get(6, TimeUnit.SECONDS);
        } catch (Exception ignored) {
            task.cancel(false);
            main.removeCallbacks(task);
            return fallback;
        }
    }

    public List<Node> snapshot() {
        FutureTask<List<Node>> task = new FutureTask<>(() -> {
            List<Node> result = new ArrayList<>();
            AccessibilityNodeInfo root = getRootInActiveWindow();
            if (root != null) collect(root, result, 0, null, false, null, null, false);
            return result;
        });
        List<Node> value = onMain(task, new ArrayList<Node>());
        return value == null ? new ArrayList<Node>() : value;
    }

    public String currentPackage() {
        FutureTask<String> task = new FutureTask<>(() -> {
            AccessibilityNodeInfo root = getRootInActiveWindow();
            return root == null || root.getPackageName() == null ? "" : root.getPackageName().toString();
        });
        String value = onMain(task, "");
        return value == null ? "" : value;
    }

    public String clipboardText() {
        FutureTask<String> task = new FutureTask<>(() -> {
            ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (clipboard == null || !clipboard.hasPrimaryClip()) return "";
            ClipData clip = clipboard.getPrimaryClip();
            if (clip == null || clip.getItemCount() == 0) return "";
            CharSequence text = clip.getItemAt(0).coerceToText(this);
            return text == null ? "" : text.toString();
        });
        String value = onMain(task, "");
        return value == null ? "" : value;
    }

    private void collect(AccessibilityNodeInfo node, List<Node> out, int depth, Rect inherited,
                         boolean inheritedSelected, Rect clickableBounds, AccessibilityNodeInfo parent, boolean acting) {
        if (node == null || depth > 55 || out.size() >= 2500) return;
        Rect bounds = new Rect();
        node.getBoundsInScreen(bounds);
        boolean ownBounds = bounds.right + bounds.bottom > 0;
        Rect effective = ownBounds ? bounds : inherited;
        if (effective == null) effective = bounds;
        Node copy = new Node();
        copy.text = node.getText() == null ? "" : node.getText().toString();
        copy.desc = node.getContentDescription() == null ? "" : node.getContentDescription().toString();
        copy.cls = node.getClassName() == null ? "" : node.getClassName().toString();
        copy.viewId = node.getViewIdResourceName()==null ? "" : node.getViewIdResourceName();
        copy.visible = node.isVisibleToUser() && node.isEnabled();
        copy.clickable = node.isClickable();
        copy.selected = node.isSelected() || inheritedSelected;
        copy.ownBounds = ownBounds;
        copy.left = effective.left;
        copy.top = effective.top;
        copy.right = effective.right;
        copy.bottom = effective.bottom;
        Rect nextClickable = clickableBounds;
        if (node.isClickable()) {
            nextClickable = ownBounds && copy.visible ? effective : null;
            parent = node;
        }
        if(parent!=null && parent.getViewIdResourceName()!=null)copy.targetId=parent.getViewIdResourceName();
        if(acting)copy.target=parent;
        if (nextClickable != null) {
            copy.hasTapBounds = true;
            copy.tapLeft = nextClickable.left;
            copy.tapTop = nextClickable.top;
            copy.tapRight = nextClickable.right;
            copy.tapBottom = nextClickable.bottom;
        }
        if (!copy.text.isEmpty() || !copy.desc.isEmpty() || !copy.viewId.isEmpty() && copy.visible) out.add(copy);
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) collect(child, out, depth + 1, effective, copy.selected, nextClickable, parent, acting);
        }
    }

    public boolean hasSelectedText(String value) {
        for (Node node : snapshot()) {
            if (node.selected && (value.equals(node.text) || value.equals(node.desc))) return true;
        }
        return false;
    }

    public boolean clickText(String value) {
        List<Node> nodes = snapshot();
        for (Node node : nodes) {
            if (value.equals(node.text) || value.equals(node.desc)) {
                if (node.right <= node.left || node.bottom <= node.top || node.right > 0 && node.left < 0 && node.bottom > 0) {
                    continue;
                }
                return tap((node.left + node.right) / 2, (node.top + node.bottom) / 2);
            }
        }
        return false;
    }

    public boolean tap(int x, int y) {
        // Legacy coordinates are exclusively for the other platform.
        if (!"com.ss.android.ugc.aweme".equals(currentPackage())) return false;
        int safeX = Math.max(0, Math.min(getResources().getDisplayMetrics().widthPixels - 1, x));
        int safeY = Math.max(0, Math.min(getResources().getDisplayMetrics().heightPixels - 1, y));
        Path path = new Path();
        path.moveTo(safeX, safeY);
        GestureDescription.StrokeDescription stroke =
                new GestureDescription.StrokeDescription(path, 0, 90);
        return gesture(new GestureDescription.Builder().addStroke(stroke).build());
    }

    // Resolve and perform a single semantic action in the same main-thread turn.
    boolean xhsAction(String action, Node expected) {
        final long deadline=android.os.SystemClock.uptimeMillis()+2000;
        return onMain(new FutureTask<>(() -> {
            AccessibilityNodeInfo root=getRootInActiveWindow();
            if(root==null || !XhsGuard.PACKAGE.contentEquals(String.valueOf(root.getPackageName()))) return false;
            List<Node> nodes=new ArrayList<>();
            collect(root,nodes,0,null,false,null,null,true);
            if(nodes.size()>=2500 || AgentService.blocked(nodes))return false;
            int w=getResources().getDisplayMetrics().widthPixels;
            int h=getResources().getDisplayMetrics().heightPixels;
            Node match=XhsGuard.resolve(nodes,expected,action,w,h);
            if(match==null || match.target==null || !match.target.refresh() ||
                    !match.target.isEnabled() || !match.target.isVisibleToUser() ||
                    !match.target.isClickable() || !XhsGuard.PACKAGE.equals(String.valueOf(match.target.getPackageName())))return false;
            Rect r=new Rect();
            match.target.getBoundsInScreen(r);
            return r.left==match.tapLeft && r.top==match.tapTop && r.right==match.tapRight && r.bottom==match.tapBottom
                    && android.os.SystemClock.uptimeMillis()<deadline
                    && match.target.performAction(AccessibilityNodeInfo.ACTION_CLICK);
        }),false);
    }

    public boolean swipeUp(int width, int height) {
        Path path = new Path();
        int x = Math.round(width * 0.5f);
        path.moveTo(x, Math.round(height * 0.81f));
        path.lineTo(x, Math.round(height * 0.30f));
        GestureDescription.StrokeDescription stroke =
                new GestureDescription.StrokeDescription(path, 0, 650);
        return gesture(new GestureDescription.Builder().addStroke(stroke).build());
    }

    public boolean swipeChipRowRight(int width, int height) {
        Path path = new Path();
        int y = Math.round(height * 0.17f);
        path.moveTo(Math.round(width * 0.28f), y);
        path.lineTo(Math.round(width * 0.90f), y);
        GestureDescription.StrokeDescription stroke =
                new GestureDescription.StrokeDescription(path, 0, 550);
        return gesture(new GestureDescription.Builder().addStroke(stroke).build());
    }

    private boolean gesture(GestureDescription description) {
        CountDownLatch latch = new CountDownLatch(1);
        final boolean[] completed = {false};
        main.post(() -> {
            try {
                completed[0] = dispatchGesture(description,
                        new GestureResultCallback() {
                            @Override public void onCompleted(GestureDescription d) { latch.countDown(); }
                            @Override public void onCancelled(GestureDescription d) { latch.countDown(); }
                        }, null);
            } finally {
                if (!completed[0]) latch.countDown();
            }
        });
        try {
            latch.await(3, TimeUnit.SECONDS);
        } catch (InterruptedException ignored) {
            Thread.currentThread().interrupt();
        }
        return completed[0];
    }

    public void home() {
        main.post(() -> performGlobalAction(GLOBAL_ACTION_HOME));
    }

    public void back() {
        main.post(() -> performGlobalAction(GLOBAL_ACTION_BACK));
    }
}

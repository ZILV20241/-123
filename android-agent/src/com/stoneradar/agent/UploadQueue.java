package com.stoneradar.agent;

import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

// One durable FIFO per installation. The old "pending" array is already in this format.
final class UploadQueue {
    private final SharedPreferences prefs;
    UploadQueue(SharedPreferences prefs) { this.prefs = prefs; }

    private JSONArray read() throws Exception {
        return new JSONArray(prefs.getString("pending", "[]"));
    }

    synchronized void enqueue(JSONObject row) throws Exception {
        JSONArray all = read();
        for (int i = 0; i < all.length(); i++) {
            JSONObject saved = all.optJSONObject(i);
            if (saved != null && saved.optString("sourceId").equals(row.getString("sourceId"))
                    && saved.optString("platform").equals(row.getString("platform"))) return;
        }
        all.put(row);
        if (!prefs.edit().putString("pending", all.toString()).putInt("queued", all.length()).commit())
            throw new IllegalStateException("无法持久化采集结果");
    }

    synchronized JSONArray batch(long now) throws Exception {
        JSONArray result = new JSONArray();
        if (now < prefs.getLong("retry_at", 0)) return result;
        JSONArray all = read();
        int limit = Math.min(10, Math.max(1, prefs.getInt("upload_limit", 10)));
        for (int i = 0; i < Math.min(limit, all.length()); i++) result.put(all.get(i));
        return result;
    }

    synchronized void failed(JSONArray batch, String error, long now) throws Exception {
        if (error.startsWith("HTTP 400 ") || error.startsWith("HTTP 413 ")) {
            if (batch.length() > 1) {
                prefs.edit().putInt("upload_limit", Math.max(1, batch.length()/2)).commit();
                return;
            }
            JSONArray result = new JSONArray();
            result.put(new JSONObject().put("index", 0).put("status", "invalid").put("reason", error));
            acknowledge(batch, result);
            return;
        }
        int attempts = Math.min(8, prefs.getInt("retry_count", 0)+1);
        prefs.edit().putInt("retry_count", attempts).putLong("retry_at", now + (5000L << attempts)).commit();
    }

    synchronized void acknowledge(JSONArray sent, JSONArray results) throws Exception {
        if (results == null || results.length() != sent.length()) throw new IllegalStateException("回执不完整");
        JSONArray all = read(), remaining = new JSONArray();
        SharedPreferences.Editor edit = prefs.edit();
        int invalid = prefs.getInt("invalid_count", 0);
        for (int i = 0; i < sent.length(); i++) {
            JSONObject receipt = results.getJSONObject(i);
            if (receipt.getInt("index") != i || !all.get(i).toString().equals(sent.get(i).toString()))
                throw new IllegalStateException("回执与本地队列不一致");
            if (receipt.has("clientKey") && !receipt.getString("clientKey").equals(sent.getJSONObject(i).optString("clientKey")))
                throw new IllegalStateException("回执标识错误");
            switch (receipt.getString("status")) {
                case "invalid":
                    edit.putString("invalid_" + (++invalid), new JSONObject()
                            .put("row", sent.get(i)).put("reason", receipt.optString("reason")).toString());
                    break;
                case "inserted": case "duplicate": case "rejected": case "review": break;
                default: throw new IllegalStateException("未知回执");
            }
        }
        for (int i = sent.length(); i < all.length(); i++) remaining.put(all.get(i));
        if (!edit.putString("pending", remaining.toString()).putInt("queued", remaining.length())
                .putInt("invalid_count", invalid).remove("retry_at").remove("retry_count").remove("upload_limit").commit())
            throw new IllegalStateException("无法保存上传进度");
    }
}

package com.stoneradar.agent;

import android.content.SharedPreferences;
import java.lang.reflect.Proxy;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

public class IntakeTest {
    // Android-free in-memory preferences, with real JSON serialization across restarts.
    private static SharedPreferences preferences() {
        Map<String,Object> values = new HashMap<>();
        ClassLoader loader = IntakeTest.class.getClassLoader();
        SharedPreferences.Editor editor = (SharedPreferences.Editor)Proxy.newProxyInstance(loader,
            new Class[]{SharedPreferences.Editor.class},(proxy,m,a)->{
                if (m.getName().startsWith("put")) values.put((String)a[0],a[1]);
                if (m.getName().equals("remove")) values.remove(a[0]);
                if (m.getName().equals("commit")) return true;
                return proxy;
            });
        return (SharedPreferences)Proxy.newProxyInstance(loader,new Class[]{SharedPreferences.class},
            (proxy,m,a)->m.getName().equals("edit") ? editor : values.getOrDefault(a[0],a[1]));
    }

    static JSONObject post(String id) throws Exception {
        return new JSONObject().put("sourceId",id).put("platform","xhs");
    }
    public static void main(String[] args) throws Exception {
        long now=java.time.Instant.parse("2026-01-01T01:00:00Z").toEpochMilli();
        assert PostTime.parse("01-01",now).iso().startsWith("2026-01-01");
        assert PostTime.parse("12-31",now).iso().startsWith("2025-12-31");
        assert PostTime.parse("2024-02-29",now).iso().startsWith("2024-02-29");
        assert PostTime.parse("2025-02-29",now)==null;
        assert PostTime.parse("未知",now)==null;
        PostTime yesterday=PostTime.parse("昨天",now);
        assert yesterday.min<PostTime.earliest(now,24) && yesterday.max>PostTime.earliest(now,24);
        assert yesterday.max<PostTime.earliest(now,0);
        assert PostTime.parse("61分钟前",now).max<PostTime.earliest(now,1);

        SharedPreferences prefs=preferences();
        prefs.edit().putString("pending",new JSONArray().put(post("old")).toString()).commit();
        UploadQueue queue=new UploadQueue(prefs);
        queue.enqueue(post("second"));
        queue.enqueue(post("second"));
        JSONArray batch=queue.batch(now);
        assert batch.length()==2;
        queue.failed(batch,"HTTP 503 unavailable",now);
        queue=new UploadQueue(prefs);
        assert queue.batch(now).length()==0;
        now+=20000;
        assert queue.batch(now).length()==2;
        queue.failed(batch,"HTTP 413 too large",now);
        assert queue.batch(now).length()==1;
        queue.failed(queue.batch(now),"HTTP 400 bad row",now);
        assert prefs.getInt("invalid_count",0)==1;
        batch=queue.batch(now);
        assert batch.getJSONObject(0).getString("sourceId").equals("second");
        queue.enqueue(post("third"));
        try { queue.acknowledge(batch,new JSONArray()); throw new AssertionError(); }
        catch(IllegalStateException expected) {}
        queue.acknowledge(batch,new JSONArray("[{\"status\":\"inserted\",\"index\":0}]"));
        assert queue.batch(now).getJSONObject(0).getString("sourceId").equals("third");
        assert prefs.getInt("queued",0)==1;
        System.out.println("PASS restart, retry, partial ACK, split, quarantine, concurrent append and Beijing time");
    }
}

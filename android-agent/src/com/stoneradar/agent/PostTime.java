package com.stoneradar.agent;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

// A date without a clock is an interval. A boundary overlap needs human review.
final class PostTime {
    private static final TimeZone ZONE = TimeZone.getTimeZone("Asia/Shanghai");
    private static final Pattern AGO = Pattern.compile("^(\\d{1,5})(秒|分钟|小时|天)前$");
    private static final Pattern DATE = Pattern.compile("^(?:(20\\d{2})[-./年])?(\\d{1,2})[-./月](\\d{1,2})日?$");
    final long min, max;
    private PostTime(long min, long max) { this.min=min; this.max=max; }

    static long earliest(long now, int hours) {
        return hours == 0 ? (now+28800000L)/86400000L*86400000L-28800000L : now-hours*3600000L;
    }
    static PostTime parse(String label, long now) {
        if (label == null || label.isEmpty()) return null;
        if (label.equals("刚刚")) return new PostTime(now, now);
        Matcher ago=AGO.matcher(label);
        if (ago.matches()) {
            String unit=ago.group(2);
            long ms=unit.equals("天")?86400000L:unit.equals("小时")?3600000L:unit.equals("分钟")?60000L:1000L;
            long at=now-Long.parseLong(ago.group(1))*ms;
            return new PostTime(at-ms+1,at);
        }
        long start=earliest(now,0);
        if (label.startsWith("昨天")) start-=86400000L;
        else if (!label.startsWith("今天")) {
            Matcher date=DATE.matcher(label.trim());
            if (!date.matches()) return null;
            Calendar cal=Calendar.getInstance(ZONE);
            cal.setTimeInMillis(start);
            cal.setLenient(false);
            int month=Integer.parseInt(date.group(2))-1, day=Integer.parseInt(date.group(3));
            int year=cal.get(Calendar.YEAR);
            if(date.group(1)!=null) year=Integer.parseInt(date.group(1));
            else if(month>cal.get(Calendar.MONTH)||month==cal.get(Calendar.MONTH)&&day>cal.get(Calendar.DAY_OF_MONTH)) year--;
            cal.set(year,month,day);
            try { start=cal.getTimeInMillis(); } catch(IllegalArgumentException invalid) { return null; }
        }
        if (start>now) return null;
        return new PostTime(start,Math.min(now,start+86400000L-1));
    }
    String iso() {
        SimpleDateFormat f=new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", Locale.US);
        f.setTimeZone(ZONE);
        return f.format(new Date(max));
    }
}

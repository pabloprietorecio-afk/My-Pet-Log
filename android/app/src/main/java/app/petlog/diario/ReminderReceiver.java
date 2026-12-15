package app.petlog.diario;
import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

/** Una sola alarma inexacta para el próximo aviso. Estilo Mimuko: M verde, acento de marca. */
public class ReminderReceiver extends BroadcastReceiver {
    private static final String FIRE="app.petlog.diario.REMINDER";
    private static final String PREF="mimuko-reminders";
    private static final String CHANNEL="mimuko-care";
    private static final int ID=7821;
    private static final int BRAND=0xFF005254;
    private static SharedPreferences prefs(Context c){return c.getSharedPreferences(PREF,Context.MODE_PRIVATE);}
    private static PendingIntent alarm(Context c){
        return PendingIntent.getBroadcast(c,ID,new Intent(c,ReminderReceiver.class).setAction(FIRE),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }
    static synchronized void replace(Context c,JSONArray times,JSONArray alerts,String title,String body,String channel,String tz,String actionLabel){
        prefs(c).edit().putString("times",times.toString()).putString("alerts",alerts.toString())
            .putString("title",title).putString("body",body).putString("channel",channel)
            .putString("tz",tz).putString("actionLabel",actionLabel).commit();
        schedule(c);
    }
    private static JSONArray read(Context c,String key){
        try{return new JSONArray(prefs(c).getString(key,"[]"));}catch(Exception e){return new JSONArray();}
    }
    private static synchronized void schedule(Context c){
        AlarmManager a=(AlarmManager)c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent p=alarm(c);a.cancel(p);
        long now=System.currentTimeMillis(),next=Long.MAX_VALUE;
        JSONArray list=read(c,"times");
        for(int i=0;i<list.length();i++){long t=list.optLong(i,0);if(t>now&&t<next)next=t;}
        JSONArray alerts=read(c,"alerts");
        for(int i=0;i<alerts.length();i++){long t=alerts.optJSONObject(i)==null?0:alerts.optJSONObject(i).optLong("at",0);if(t>now&&t<next)next=t;}
        if(next!=Long.MAX_VALUE)a.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,next,p);
    }
    /** Logo Mimuko: la M blanca del icono sobre círculo verde de marca. */
    private static Bitmap brandIcon(Context c){
        try{
            Bitmap fg=BitmapFactory.decodeResource(c.getResources(),R.mipmap.ic_launcher_foreground);
            int size=192;Bitmap out=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);
            Canvas canvas=new Canvas(out);Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
            paint.setColor(BRAND);canvas.drawCircle(size/2f,size/2f,size/2f,paint);
            if(fg!=null){int inset=size/5;canvas.drawBitmap(fg,null,new android.graphics.Rect(inset,inset,size-inset,size-inset),paint);}
            return out;
        }catch(Exception e){return null;}
    }
    private static void notifyUser(Context c,int id,String title,String body,boolean withAction){
        if(Build.VERSION.SDK_INT>=33&&c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return;
        NotificationManager n=(NotificationManager)c.getSystemService(Context.NOTIFICATION_SERVICE);
        if(!n.areNotificationsEnabled())return;
        SharedPreferences p=prefs(c);
        if(Build.VERSION.SDK_INT>=26)n.createNotificationChannel(new NotificationChannel(CHANNEL,p.getString("channel","Mimuko"),NotificationManager.IMPORTANCE_DEFAULT));
        Intent launch=new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent open=PendingIntent.getActivity(c,id,launch,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(c,CHANNEL):new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_stat_mimuko).setContentTitle(title).setContentText(body)
            .setSubText("Mimuko").setColor(BRAND).setCategory(Notification.CATEGORY_REMINDER)
            .setStyle(new Notification.BigTextStyle().bigText(body)).setVisibility(Notification.VISIBILITY_PRIVATE)
            .setAutoCancel(true).setContentIntent(open);
        Bitmap logo=brandIcon(c);if(logo!=null)b.setLargeIcon(logo);
        if(withAction)b.addAction(R.drawable.ic_stat_mimuko,p.getString("actionLabel","Mimuko"),open);
        n.notify(id,b.build());
    }
    @Override public void onReceive(Context c,Intent intent){
        synchronized(ReminderReceiver.class){
            String action=intent.getAction();long now=System.currentTimeMillis();
            if(Intent.ACTION_TIMEZONE_CHANGED.equals(action)||Intent.ACTION_TIME_CHANGED.equals(action)){
                if(read(c,"times").length()>0||read(c,"alerts").length()>0)
                    notifyUser(c,ID,prefs(c).getString("title","Mimuko"),prefs(c).getString("tz","Mimuko"),false);
                prefs(c).edit().putString("times","[]").putString("alerts","[]").commit();schedule(c);return;
            }
            JSONArray list=read(c,"times"),next=new JSONArray();boolean due=false;
            for(int i=0;i<list.length();i++){
                long t=list.optLong(i,0);if(t>now)next.put(t);else if(t>0&&now-t<24*3600000L)due=true;
            }
            JSONArray alerts=read(c,"alerts"),nextAlerts=new JSONArray();
            for(int i=0;i<alerts.length();i++){
                JSONObject o=alerts.optJSONObject(i);if(o==null)continue;
                long t=o.optLong("at",0);
                if(t>now)nextAlerts.put(o);
                else if(t>0&&now-t<24*3600000L)
                    notifyUser(c,ID+1+Math.abs(o.optString("key","").hashCode()%100000),
                        o.optString("title","Mimuko"),o.optString("body","Mimuko"),true);
            }
            prefs(c).edit().putString("times",next.toString()).putString("alerts",nextAlerts.toString()).commit();
            if(due)notifyUser(c,ID,prefs(c).getString("title","Mimuko"),prefs(c).getString("body","Mimuko"),false);
            schedule(c);
        }
    }
}

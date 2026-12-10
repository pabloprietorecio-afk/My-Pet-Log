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
import android.os.Build;
import org.json.JSONArray;

/** Una sola alarma inexacta. Los avisos son privados y nunca administran ni marcan una dosis. */
public class ReminderReceiver extends BroadcastReceiver {
    private static final String FIRE="app.petlog.diario.REMINDER";
    private static final String PREF="mimuko-reminders";
    private static final String CHANNEL="mimuko-care";
    private static final int ID=7821;
    private static SharedPreferences prefs(Context c){return c.getSharedPreferences(PREF,Context.MODE_PRIVATE);}
    private static PendingIntent alarm(Context c){
        return PendingIntent.getBroadcast(c,ID,new Intent(c,ReminderReceiver.class).setAction(FIRE),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }
    static synchronized void replace(Context c,JSONArray times,String title,String body,String channel,String tz){
        prefs(c).edit().putString("times",times.toString()).putString("title",title).putString("body",body).putString("channel",channel).putString("tz",tz).commit();
        schedule(c);
    }
    private static JSONArray read(Context c){
        try{return new JSONArray(prefs(c).getString("times","[]"));}catch(Exception e){return new JSONArray();}
    }
    private static synchronized void schedule(Context c){
        AlarmManager a=(AlarmManager)c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent p=alarm(c);a.cancel(p);
        long now=System.currentTimeMillis(),next=Long.MAX_VALUE;
        JSONArray list=read(c);
        for(int i=0;i<list.length();i++){long t=list.optLong(i,0);if(t>now&&t<next)next=t;}
        if(next!=Long.MAX_VALUE)a.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,next,p);
    }
    private static void notifyUser(Context c,String body){
        if(Build.VERSION.SDK_INT>=33&&c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return;
        NotificationManager n=(NotificationManager)c.getSystemService(Context.NOTIFICATION_SERVICE);
        if(!n.areNotificationsEnabled())return;
        SharedPreferences p=prefs(c);
        if(Build.VERSION.SDK_INT>=26)n.createNotificationChannel(new NotificationChannel(CHANNEL,p.getString("channel","Mimuko"),NotificationManager.IMPORTANCE_DEFAULT));
        Intent launch=new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent open=PendingIntent.getActivity(c,ID,launch,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(c,CHANNEL):new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_widget_mic).setContentTitle(p.getString("title","Mimuko")).setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body)).setVisibility(Notification.VISIBILITY_PRIVATE)
            .setAutoCancel(true).setContentIntent(open);
        n.notify(ID,b.build());
    }
    @Override public void onReceive(Context c,Intent intent){
        synchronized(ReminderReceiver.class){
            String action=intent.getAction();JSONArray list=read(c);long now=System.currentTimeMillis();
            if(Intent.ACTION_TIMEZONE_CHANGED.equals(action)||Intent.ACTION_TIME_CHANGED.equals(action)){
                if(list.length()>0)notifyUser(c,prefs(c).getString("tz","Mimuko"));
                prefs(c).edit().putString("times","[]").commit();schedule(c);return;
            }
            JSONArray next=new JSONArray();boolean due=false;
            for(int i=0;i<list.length();i++){
                long t=list.optLong(i,0);if(t>now)next.put(t);else if(t>0&&now-t<24*3600000L)due=true;
            }
            prefs(c).edit().putString("times",next.toString()).commit();
            if(due)notifyUser(c,prefs(c).getString("body","Mimuko"));
            schedule(c);
        }
    }
}

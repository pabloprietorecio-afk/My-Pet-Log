package app.petlog.diario;

import static org.junit.Assert.*;
import android.Manifest;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.service.notification.StatusBarNotification;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONArray;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class NativeCareTest {
    @Test public void reminderReceiverUsesPrivateNotificationAndClearsScheduleOnTimezoneChange() throws Exception {
        Context c=InstrumentationRegistry.getInstrumentation().getTargetContext();
        if(Build.VERSION.SDK_INT>=33) InstrumentationRegistry.getInstrumentation().getUiAutomation()
            .grantRuntimePermission(c.getPackageName(),Manifest.permission.POST_NOTIFICATIONS);
        NotificationManager manager=c.getSystemService(NotificationManager.class);
        manager.cancelAll();
        try {
            long now=System.currentTimeMillis();
            JSONArray times=new JSONArray().put(now-1000).put(now+3600000);
            ReminderReceiver.replace(c,times,new JSONArray(),"Mimuko test","Review pending care","Care test","Refresh schedules","View schedule");
            // Invocar el receptor con un aviso vencido: no se altera el reloj ni se espera una alarma inexacta.
            new ReminderReceiver().onReceive(c,new Intent("app.petlog.diario.REMINDER"));
            JSONArray pending=new JSONArray(c.getSharedPreferences("mimuko-reminders",Context.MODE_PRIVATE).getString("times","[]"));
            assertEquals(1,pending.length());
            assertEquals(now+3600000,pending.getLong(0));
            boolean posted=false;
            for(int i=0;i<50&&!posted;i++){
                for(StatusBarNotification n:manager.getActiveNotifications()){
                    if(n.getId()==7821){
                        assertEquals(Notification.VISIBILITY_PRIVATE,n.getNotification().visibility);
                        assertEquals("Review pending care",n.getNotification().extras.getCharSequence(Notification.EXTRA_TEXT).toString());
                        posted=true;
                    }
                }
                if(!posted)Thread.sleep(100);
            }
            assertTrue("The reminder must be posted by Android",posted);
            new ReminderReceiver().onReceive(c,new Intent(Intent.ACTION_TIMEZONE_CHANGED));
            assertEquals("[]",c.getSharedPreferences("mimuko-reminders",Context.MODE_PRIVATE).getString("times","[]"));
        } finally {
            ReminderReceiver.replace(c,new JSONArray(),new JSONArray(),"Mimuko","Care","Care","Refresh","View");
            manager.cancelAll();
        }
    }
}

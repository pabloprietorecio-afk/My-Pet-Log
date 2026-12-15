package app.petlog.diario;
import android.Manifest;
import android.app.NotificationManager;
import android.content.Context;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.PermissionState;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import org.json.JSONArray;

@CapacitorPlugin(name="MimukoReminders",permissions={@Permission(strings={Manifest.permission.POST_NOTIFICATIONS},alias="notifications")})
public class RemindersPlugin extends Plugin {
    private boolean allowed(){
        NotificationManager n=(NotificationManager)getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        return (Build.VERSION.SDK_INT<33 || getPermissionState("notifications")==PermissionState.GRANTED) && n.areNotificationsEnabled();
    }
    private void answer(PluginCall c){JSObject r=new JSObject();r.put("granted",allowed());c.resolve(r);}
    @PluginMethod public void status(PluginCall c){answer(c);}
    @PluginMethod public void enable(PluginCall c){
        if(Build.VERSION.SDK_INT>=33&&getPermissionState("notifications")!=PermissionState.GRANTED)
            requestPermissionForAlias("notifications",c,"permissionDone");
        else answer(c);
    }
    @PermissionCallback private void permissionDone(PluginCall c){answer(c);}
    @PluginMethod public void replace(PluginCall c){
        try {
            JSArray a=c.getArray("times",new JSArray());JSONArray times=new JSONArray();
            for(int i=0;i<Math.min(512,a.length());i++){long t=a.getLong(i);if(t>System.currentTimeMillis())times.put(t);}
            JSArray al=c.getArray("alerts",new JSArray());JSONArray alerts=new JSONArray();
            for(int i=0;i<Math.min(256,al.length());i++){org.json.JSONObject o=al.getJSONObject(i);if(o.optLong("at",0)>System.currentTimeMillis())alerts.put(o);}
            ReminderReceiver.replace(getContext(),times,alerts,c.getString("title","Mimuko"),c.getString("body","Mimuko"),c.getString("channel","Mimuko"),c.getString("timezoneBody","Mimuko"),c.getString("actionLabel","Mimuko"));
            c.resolve();
        }catch(Exception e){c.reject("Reminder scheduling failed",e);}
    }
}

package app.petlog.diario;

import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

/**
 * Facturas compartidas desde otras apps (WhatsApp, Gmail, Archivos…): «Compartir → Mimuko».
 * Android abre MainActivity con ACTION_SEND; aquí se lee el archivo y se guarda hasta que la web lo pide.
 */
@CapacitorPlugin(name = "ShareIn")
public class ShareInPlugin extends Plugin {
    private static final int MAX_BYTES = 20 * 1024 * 1024;
    private JSObject pending;
    private String error;

    @Override
    public void load() {
        Intent i = getActivity().getIntent();
        if (accept(i)) i.setAction(Intent.ACTION_MAIN); // que un giro de pantalla no lo vuelva a procesar
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (accept(intent)) notifyListeners("received", new JSObject());
    }

    private boolean accept(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return false;
        Uri uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        if (uri == null) return false;
        pending = null;
        error = null;
        try {
            String mime = intent.getType();
            String type = getContext().getContentResolver().getType(uri);
            if (type != null) mime = type;
            String name = "factura";
            try (Cursor c = getContext().getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
                if (c != null && c.moveToFirst() && !c.isNull(0)) name = c.getString(0);
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (InputStream in = getContext().getContentResolver().openInputStream(uri)) {
                if (in == null) throw new IllegalStateException("Sin datos");
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n);
                    if (out.size() > MAX_BYTES) throw new IllegalStateException("Archivo demasiado grande");
                }
            }
            JSObject f = new JSObject();
            f.put("name", name);
            f.put("mime", mime != null ? mime : "application/octet-stream");
            f.put("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
            pending = f;
        } catch (Exception e) {
            error = e.getMessage() != null ? e.getMessage() : "error";
        }
        return true;
    }

    @PluginMethod
    public void take(PluginCall call) {
        JSObject r = new JSObject();
        if (pending != null) r.put("file", pending);
        if (error != null) r.put("error", error);
        pending = null;
        error = null;
        call.resolve(r);
    }
}

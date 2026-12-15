package app.petlog.diario;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.os.ParcelFileDescriptor;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Facturas: lee el texto de una foto o de un PDF con ML Kit (en el propio teléfono, sin enviar nada fuera)
 * y dibuja la primera página de un PDF para la vista previa.
 */
@CapacitorPlugin(name = "Invoice")
public class InvoicePlugin extends Plugin {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private TextRecognizer recognizer;

    private TextRecognizer recognizer() {
        if (recognizer == null) recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        return recognizer;
    }

    private static byte[] decode(String dataUrl) {
        int comma = dataUrl.indexOf(',');
        return Base64.decode(comma >= 0 ? dataUrl.substring(comma + 1) : dataUrl, Base64.DEFAULT);
    }

    /** Páginas de un PDF dibujadas como imágenes. */
    private static final class Pages {
        final Bitmap[] images;
        final int total;

        Pages(Bitmap[] images, int total) {
            this.images = images;
            this.total = total;
        }
    }

    /** Páginas de un PDF como imágenes (hasta `max`), con fondo blanco. */
    private Pages renderPages(byte[] pdf, int width, int max, boolean includeLast) throws Exception {
        File tmp = File.createTempFile("factura", ".pdf", getContext().getCacheDir());
        try {
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                out.write(pdf);
            }
            try (ParcelFileDescriptor fd = ParcelFileDescriptor.open(tmp, ParcelFileDescriptor.MODE_READ_ONLY);
                 PdfRenderer renderer = new PdfRenderer(fd)) {
                int n = Math.min(max, renderer.getPageCount());
                Bitmap[] pages = new Bitmap[n];
                for (int i = 0; i < n; i++) {
                    try (PdfRenderer.Page page = renderer.openPage(includeLast && i == n - 1 ? renderer.getPageCount() - 1 : i)) {
                        int w = width;
                        int h = Math.max(1, Math.round((float) page.getHeight() * w / page.getWidth()));
                        Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
                        new Canvas(bmp).drawColor(Color.WHITE);
                        page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                        pages[i] = bmp;
                    }
                }
                return new Pages(pages, renderer.getPageCount());
            }
        } finally {
            //noinspection ResultOfMethodCallIgnored
            tmp.delete();
        }
    }

    /** ML Kit entrega bloques por columnas. Para una factura queremos reunir las celdas de cada fila. */
    private static String invoiceRows(Text page) {
        List<Text.Line> lines = new ArrayList<>();
        for (Text.TextBlock block : page.getTextBlocks()) {
            for (Text.Line line : block.getLines()) {
                if (line.getBoundingBox() != null) lines.add(line);
            }
        }
        lines.sort(Comparator.comparingInt(line -> line.getBoundingBox().centerY()));
        StringBuilder text = new StringBuilder();
        for (int first = 0; first < lines.size();) {
            android.graphics.Rect anchor = lines.get(first).getBoundingBox();
            int end = first + 1;
            while (end < lines.size()) {
                android.graphics.Rect next = lines.get(end).getBoundingBox();
                if (next.centerY() - anchor.centerY() > Math.min(anchor.height(), next.height()) * 0.45f) break;
                end++;
            }
            List<Text.Line> row = lines.subList(first, end);
            row.sort(Comparator.comparingInt(line -> line.getBoundingBox().left));
            for (Text.Line cell : row) text.append(cell.getText()).append("  ");
            text.append('\n');
            first = end;
        }
        return text.length() == 0 ? page.getText() : text.toString();
    }

    @PluginMethod
    public void recognize(PluginCall call) {
        String data = call.getString("data");
        String mime = call.getString("mime", "image/jpeg");
        boolean rows = Boolean.TRUE.equals(call.getBoolean("invoiceRows", false));
        if (data == null) {
            call.reject("Sin datos");
            return;
        }
        worker.execute(() -> {
            try {
                byte[] bytes = decode(data);
                StringBuilder text = new StringBuilder();
                if ("application/pdf".equals(mime)) {
                    for (Bitmap page : renderPages(bytes, 1600, 2, rows).images) {
                        Text t = Tasks.await(recognizer().process(InputImage.fromBitmap(page, 0)));
                        text.append(rows ? invoiceRows(t) : t.getText()).append('\n');
                    }
                } else {
                    Bitmap bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
                    if (bmp == null) throw new IllegalArgumentException("Imagen no válida");
                    Text t = Tasks.await(recognizer().process(InputImage.fromBitmap(bmp, 0)));
                    text.append(rows ? invoiceRows(t) : t.getText());
                }
                JSObject r = new JSObject();
                r.put("text", text.toString());
                call.resolve(r);
            } catch (Exception e) {
                call.reject("No se pudo leer la factura", e);
            }
        });
    }

    @PluginMethod
    public void renderPdf(PluginCall call) {
        String data = call.getString("data");
        int width = call.getInt("width", 900);
        if (data == null) {
            call.reject("Sin datos");
            return;
        }
        worker.execute(() -> {
            try {
                Pages pages = renderPages(decode(data), width, 1, false);
                if (pages.images.length == 0) throw new IllegalArgumentException("PDF sin páginas");
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                pages.images[0].compress(Bitmap.CompressFormat.JPEG, 82, out);
                JSObject r = new JSObject();
                r.put("image", "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
                r.put("pages", pages.total);
                call.resolve(r);
            } catch (Exception e) {
                call.reject("No se pudo abrir el PDF", e);
            }
        });
    }
}

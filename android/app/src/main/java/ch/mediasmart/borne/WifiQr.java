package ch.mediasmart.borne;

import android.graphics.Bitmap;
import android.graphics.Color;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;

/** Builds the standard WIFI: QR payload and renders it to a bitmap. */
final class WifiQr {

    private WifiQr() {}

    /** ZXing WIFI: format, understood natively by iOS and Android cameras. */
    static String payload(String ssid, String passphrase) {
        return "WIFI:T:WPA;S:" + escape(ssid) + ";P:" + escape(passphrase) + ";;";
    }

    /** Backslash-escape the characters reserved by the WIFI: format. */
    private static String escape(String value) {
        StringBuilder out = new StringBuilder(value.length());
        for (char c : value.toCharArray()) {
            if (c == '\\' || c == ';' || c == ',' || c == '"' || c == ':') {
                out.append('\\');
            }
            out.append(c);
        }
        return out.toString();
    }

    static Bitmap render(String content, int sizePx) throws Exception {
        BitMatrix matrix = new QRCodeWriter().encode(content, BarcodeFormat.QR_CODE, sizePx, sizePx);
        Bitmap bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.RGB_565);
        for (int y = 0; y < sizePx; y++) {
            for (int x = 0; x < sizePx; x++) {
                bitmap.setPixel(x, y, matrix.get(x, y) ? Color.BLACK : Color.WHITE);
            }
        }
        return bitmap;
    }
}

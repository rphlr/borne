package ch.mediasmart.borne;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.location.LocationManager;
import android.net.wifi.SoftApConfiguration;
import android.net.wifi.WifiConfiguration;
import android.net.wifi.WifiManager;
import android.net.wifi.WifiSsid;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.TextView;

/**
 * Borne companion: turns the phone into the local network "beacon" using
 * LocalOnlyHotspot — works without a SIM card and without any Internet.
 * The desktop Borne app then serves the transfer page on this network.
 */
public class MainActivity extends Activity {

    private static final int REQ_PERMISSION = 1;

    private WifiManager.LocalOnlyHotspotReservation reservation;
    private TextView statusView;
    private TextView ssidView;
    private TextView passView;
    private ImageView qrView;
    private Button toggleButton;
    private View credsCard;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);
        // The hotspot lives only while the app is in the foreground.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        statusView = findViewById(R.id.status);
        ssidView = findViewById(R.id.ssid);
        passView = findViewById(R.id.password);
        qrView = findViewById(R.id.qr);
        toggleButton = findViewById(R.id.toggle);
        credsCard = findViewById(R.id.creds_card);

        toggleButton.setOnClickListener(v -> {
            if (reservation == null) {
                startHotspot();
            } else {
                stopHotspot();
            }
        });
    }

    private String requiredPermission() {
        return Build.VERSION.SDK_INT >= 33
                ? Manifest.permission.NEARBY_WIFI_DEVICES
                : Manifest.permission.ACCESS_FINE_LOCATION;
    }

    /** isLocationEnabled() only exists since API 28; fall back to providers. */
    private boolean isLocationEnabled() {
        LocationManager lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) {
            return false;
        }
        if (Build.VERSION.SDK_INT >= 28) {
            return lm.isLocationEnabled();
        }
        return lm.isProviderEnabled(LocationManager.GPS_PROVIDER)
                || lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
    }

    private void startHotspot() {
        if (checkSelfPermission(requiredPermission()) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { requiredPermission() }, REQ_PERMISSION);
            return;
        }
        // Below Android 13 the system additionally requires location services on.
        if (Build.VERSION.SDK_INT < 33 && !isLocationEnabled()) {
            statusView.setText(R.string.enable_location);
            startActivity(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));
            return;
        }

        statusView.setText(R.string.starting);
        toggleButton.setEnabled(false);
        WifiManager wifi = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        try {
            wifi.startLocalOnlyHotspot(new WifiManager.LocalOnlyHotspotCallback() {
                @Override
                public void onStarted(WifiManager.LocalOnlyHotspotReservation r) {
                    // The activity may have been destroyed while the system
                    // was starting the hotspot: close immediately, otherwise
                    // the reservation leaks and the hotspot can't be stopped.
                    if (isDestroyed() || isFinishing()) {
                        r.close();
                        return;
                    }
                    reservation = r;
                    showCredentials(r);
                }

                @Override
                public void onFailed(int reason) {
                    toggleButton.setEnabled(true);
                    statusView.setText(getString(R.string.failed, failureLabel(reason)));
                }

                @Override
                public void onStopped() {
                    reservation = null;
                    resetUi();
                }
            }, new Handler(Looper.getMainLooper()));
        } catch (Exception e) {
            toggleButton.setEnabled(true);
            statusView.setText(getString(R.string.failed, String.valueOf(e.getMessage())));
        }
    }

    private void showCredentials(WifiManager.LocalOnlyHotspotReservation r) {
        String ssid = null;
        String pass = null;
        if (Build.VERSION.SDK_INT >= 30) {
            SoftApConfiguration config = r.getSoftApConfiguration();
            if (Build.VERSION.SDK_INT >= 33) {
                WifiSsid wifiSsid = config.getWifiSsid();
                if (wifiSsid != null) {
                    ssid = stripQuotes(wifiSsid.toString());
                }
            }
            if (ssid == null) {
                ssid = stripQuotes(String.valueOf(config.getSsid()));
            }
            pass = config.getPassphrase();
        } else {
            WifiConfiguration config = r.getWifiConfiguration();
            if (config != null) {
                ssid = stripQuotes(config.SSID);
                pass = config.preSharedKey;
            }
        }

        if (ssid == null || pass == null) {
            statusView.setText(getString(R.string.failed, "configuration illisible"));
            toggleButton.setEnabled(true);
            return;
        }

        ssidView.setText(ssid);
        passView.setText(pass);
        try {
            Bitmap qr = WifiQr.render(WifiQr.payload(ssid, pass), 720);
            qrView.setImageBitmap(qr);
        } catch (Exception ignored) {
            // Credentials stay readable as text even without the QR.
        }
        credsCard.setVisibility(View.VISIBLE);
        statusView.setText(R.string.running);
        toggleButton.setText(R.string.stop);
        toggleButton.setEnabled(true);
    }

    private void stopHotspot() {
        if (reservation != null) {
            reservation.close();
            reservation = null;
        }
        resetUi();
    }

    private void resetUi() {
        credsCard.setVisibility(View.GONE);
        statusView.setText(R.string.idle);
        toggleButton.setText(R.string.start);
        toggleButton.setEnabled(true);
    }

    private static String stripQuotes(String value) {
        if (value != null && value.length() >= 2 && value.startsWith("\"") && value.endsWith("\"")) {
            return value.substring(1, value.length() - 1);
        }
        return value;
    }

    private String failureLabel(int reason) {
        switch (reason) {
            case WifiManager.LocalOnlyHotspotCallback.ERROR_NO_CHANNEL:
                return getString(R.string.err_no_channel);
            case WifiManager.LocalOnlyHotspotCallback.ERROR_GENERIC:
                return getString(R.string.err_generic);
            case WifiManager.LocalOnlyHotspotCallback.ERROR_INCOMPATIBLE_MODE:
                return getString(R.string.err_incompatible);
            case WifiManager.LocalOnlyHotspotCallback.ERROR_TETHERING_DISALLOWED:
                return getString(R.string.err_disallowed);
            default:
                return "code " + reason;
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == REQ_PERMISSION
                && results.length > 0
                && results[0] == PackageManager.PERMISSION_GRANTED) {
            startHotspot();
        } else {
            statusView.setText(R.string.permission_denied);
        }
    }

    @Override
    protected void onDestroy() {
        stopHotspot();
        super.onDestroy();
    }
}

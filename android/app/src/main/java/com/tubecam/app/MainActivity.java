package com.tubecam.app;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.OpenableColumns;
import android.view.Gravity;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** One screen: the TubeCAM web app served from local assets, with device access through TubeHost. */
public class MainActivity extends Activity {
    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private static final String APP_ORIGIN = "https://" + ASSET_HOST + "/";
    private static final String APP = APP_ORIGIN + "index.html";
    private static final String PICKED_PREFIX = "/__picked/";
    private static final int FILE_PICKER_REQ = 4107;
    private static final int NATIVE_PICK_REQ = 4108;
    private static final int MAX_PICK_BYTES = 25 * 1024 * 1024;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService pickPool = Executors.newSingleThreadExecutor();
    private final Map<String, byte[]> pickedFiles = new ConcurrentHashMap<>();

    private FrameLayout root;
    private WebView web;
    private TubeHost host;
    private ValueCallback<Uri[]> pendingFileCallback;
    private int pendingNativePickId = -1;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);

        root = new FrameLayout(this);
        setContentView(root);
        keepClearOfSystemBars(root);
        mountWebView(state);
    }

    private void mountWebView(Bundle state) {
        if (host != null) {
            host.shutdown();
            host = null;
        }
        if (web != null) {
            root.removeView(web);
            web.destroy();
            web = null;
        }
        root.removeAllViews();

        WebView next = new WebView(this);
        web = next;
        root.addView(next, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        WebSettings settings = next.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(true);

        host = new TubeHost(this, next);
        next.addJavascriptInterface(host, "TubeHost");
        next.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pendingFileCallback != null) {
                    pendingFileCallback.onReceiveValue(null);
                    pendingFileCallback = null;
                }
                pendingFileCallback = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                // Use */* so Android does not grey out .step/.stp/.igs/.stl files with unknown MIME types.
                intent.setType("*/*");
                if (params != null && params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                }
                try {
                    startActivityForResult(Intent.createChooser(intent, "Select CAD / STL file"), FILE_PICKER_REQ);
                    return true;
                } catch (Exception e) {
                    if (pendingFileCallback != null) {
                        pendingFileCallback.onReceiveValue(null);
                        pendingFileCallback = null;
                    }
                    return false;
                }
            }
        });
        next.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!"https".equalsIgnoreCase(url.getScheme()) || !ASSET_HOST.equalsIgnoreCase(url.getHost())) {
                    return null;
                }
                String path = url.getPath();
                if (path == null || path.isEmpty() || "/".equals(path)) path = "/index.html";
                if (path.startsWith(PICKED_PREFIX)) {
                    String token = path.substring(PICKED_PREFIX.length());
                    byte[] data = pickedFiles.remove(token);
                    if (data == null) {
                        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, null);
                    }
                    return new WebResourceResponse("application/octet-stream", null, new ByteArrayInputStream(data));
                }
                if (path.contains("..") || path.contains("\\")) {
                    return new WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden", null, null);
                }
                String assetPath = path.startsWith("/") ? path.substring(1) : path;
                try {
                    InputStream stream = getAssets().open(assetPath);
                    return new WebResourceResponse(mimeFor(assetPath), "UTF-8", stream);
                } catch (IOException e) {
                    return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, null);
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (url.toString().startsWith(APP_ORIGIN)) return false;
                // Links leave the app for the browser.
                if ("https".equals(url.getScheme()) || "http".equals(url.getScheme())) {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));
                }
                return true;
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                // Prevent whole-app crash when Android kills the WebView renderer (OOM or GPU reset).
                if (host != null) {
                    host.shutdown();
                    host = null;
                }
                if (view != null) {
                    root.removeView(view);
                    view.destroy();
                }
                if (web == view) web = null;
                showRendererRecovery(detail != null && detail.didCrash());
                return true;
            }
        });
        if (state == null || next.restoreState(state) == null) next.loadUrl(APP);
    }

    private void showRendererRecovery(boolean didCrash) {
        if (isFinishing() || isDestroyed()) return;
        root.removeAllViews();
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER);
        card.setBackgroundColor(Color.parseColor("#F1F4F8"));
        int pad = (int) (24 * getResources().getDisplayMetrics().density);
        card.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText(didCrash ? "3D view restarted" : "Display paused by Android");
        title.setTextColor(Color.parseColor("#0B1929"));
        title.setTextSize(18f);
        title.setGravity(Gravity.CENTER);
        card.addView(title);

        TextView msg = new TextView(this);
        msg.setText("Your saved parts and machine settings are safe. Tap below to reload TubeCAM.");
        msg.setTextColor(Color.parseColor("#475569"));
        msg.setTextSize(14f);
        msg.setGravity(Gravity.CENTER);
        msg.setPadding(0, pad / 2, 0, pad);
        card.addView(msg);

        Button retry = new Button(this);
        retry.setText("Reload TubeCAM");
        retry.setTextColor(Color.WHITE);
        retry.setBackgroundColor(Color.parseColor("#E03110"));
        retry.setOnClickListener(v -> mountWebView(null));
        card.addView(retry);

        root.addView(card, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
    }

    private static String mimeFor(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".wasm")) return "application/wasm";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }

    /** Android 15 draws apps under the status and navigation bars; the page stays clear of them and the keyboard. */
    private void keepClearOfSystemBars(FrameLayout root) {
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            } else {
                view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            getWindow().getDecorView().post(() -> {
                WindowInsetsController bars = getWindow().getInsetsController();
                if (bars != null) bars.setSystemBarsAppearance(light, light);
            });
        }
    }

    /** Back closes an open dialog first, then leaves the app. */
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (web == null) {
            super.onBackPressed();
            return;
        }
        web.evaluateJavascript("globalThis.tubecamBack ? String(globalThis.tubecamBack()) : 'false'", handled -> {
            if (!"\"true\"".equals(handled)) super.onBackPressed();
        });
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (web != null) web.saveState(state);
    }

    void openNativeFilePicker(int id) {
        if (pendingNativePickId >= 0) {
            replyNativePick(pendingNativePickId, "", "", 0, "cancelled");
        }
        pendingNativePickId = id;
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        // Use */* so Android file managers (Samsung My Files, Google Files, USB OTG) never grey out .step/.stp/.igs/.stl/.solidprt.
        intent.setType("*/*");
        try {
            startActivityForResult(Intent.createChooser(intent, "Select CAD or STL file"), NATIVE_PICK_REQ);
        } catch (Exception e) {
            pendingNativePickId = -1;
            replyNativePick(id, "", "", 0, e.getMessage() != null ? e.getMessage() : "Could not open file picker");
        }
    }

    private void replyNativePick(int id, String token, String name, int size, String error) {
        final WebView target = web;
        if (target == null) return;
        final String js = "globalThis.TubeHostFilePicked && globalThis.TubeHostFilePicked("
            + id + "," + JSONObject.quote(token) + "," + JSONObject.quote(name) + "," + size + "," + JSONObject.quote(error) + ")";
        main.post(() -> target.evaluateJavascript(js, null));
    }

    private String queryDisplayName(Uri uri) {
        try (Cursor cursor = getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String name = cursor.getString(idx);
                    if (name != null && !name.trim().isEmpty()) return name.trim();
                }
            }
        } catch (Exception ignored) {
            // Fall back to URI last segment below.
        }
        String seg = uri.getLastPathSegment();
        if (seg != null && !seg.trim().isEmpty()) {
            int slash = Math.max(seg.lastIndexOf('/'), seg.lastIndexOf(':'));
            return slash >= 0 ? seg.substring(slash + 1) : seg;
        }
        return "imported.step";
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == NATIVE_PICK_REQ) {
            final int id = pendingNativePickId;
            pendingNativePickId = -1;
            if (id < 0) return;
            if (resultCode != RESULT_OK || data == null || data.getData() == null) {
                replyNativePick(id, "", "", 0, "cancelled");
                return;
            }
            final Uri uri = data.getData();
            pickPool.submit(() -> {
                try {
                    String displayName = queryDisplayName(uri);
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    try (InputStream in = getContentResolver().openInputStream(uri)) {
                        if (in == null) throw new IOException("Cannot open selected file stream.");
                        byte[] buf = new byte[32 * 1024];
                        int n;
                        while ((n = in.read(buf)) > 0) {
                            if (out.size() + n > MAX_PICK_BYTES) {
                                throw new IOException("File exceeds 25 MB limit.");
                            }
                            out.write(buf, 0, n);
                        }
                    }
                    byte[] bytes = out.toByteArray();
                    if (bytes.length == 0) throw new IOException("Selected file is empty.");
                    String token = UUID.randomUUID().toString();
                    pickedFiles.put(token, bytes);
                    replyNativePick(id, token, displayName, bytes.length, "");
                } catch (Exception e) {
                    replyNativePick(id, "", "", 0, e.getMessage() != null ? e.getMessage() : "Could not read selected file.");
                }
            });
            return;
        }
        if (requestCode == FILE_PICKER_REQ) {
            ValueCallback<Uri[]> cb = pendingFileCallback;
            pendingFileCallback = null;
            if (cb != null) {
                Uri[] results = null;
                if (resultCode == RESULT_OK && data != null) {
                    if (data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                        int count = data.getClipData().getItemCount();
                        results = new Uri[count];
                        for (int i = 0; i < count; i++) {
                            results[i] = data.getClipData().getItemAt(i).getUri();
                        }
                    } else if (data.getData() != null) {
                        results = new Uri[] { data.getData() };
                    }
                }
                cb.onReceiveValue(results);
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    protected void onDestroy() {
        pickedFiles.clear();
        pickPool.shutdownNow();
        if (pendingNativePickId >= 0) {
            pendingNativePickId = -1;
        }
        if (pendingFileCallback != null) {
            pendingFileCallback.onReceiveValue(null);
            pendingFileCallback = null;
        }
        if (host != null) {
            host.shutdown();
            host = null;
        }
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}

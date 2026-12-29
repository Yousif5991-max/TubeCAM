package com.tubecam.app;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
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

import java.io.IOException;
import java.io.InputStream;
import java.util.Locale;

/** One screen: the TubeCAM web app served from local assets, with device access through TubeHost. */
public class MainActivity extends Activity {
    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private static final String APP_ORIGIN = "https://" + ASSET_HOST + "/";
    private static final String APP = APP_ORIGIN + "index.html";
    private static final int FILE_PICKER_REQ = 4107;

    private FrameLayout root;
    private WebView web;
    private TubeHost host;
    private ValueCallback<Uri[]> pendingFileCallback;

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

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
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
